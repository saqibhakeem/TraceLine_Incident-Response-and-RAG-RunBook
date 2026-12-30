"""Scores TraceLine on the incidents in cases.jsonl. No database is needed.

    python -m evals.run --search     search only, no API key
    python -m evals.run              the real agents, uses GROQ_API_KEY from .env
    python -m evals.run --continue   finish the cases the last run could not
    python -m evals.run --rescore    score the last run again, no API key

The full run scores each plan twice, as the model wrote it and after the command
check, so one run shows how much the check changes.
"""
import argparse
import asyncio
import hashlib
import json
import random
import re
import statistics
import sys
import time
from collections import Counter
from datetime import datetime
from pathlib import Path
from types import SimpleNamespace

import app.agents.groq_client as groq_client
import app.agents.researcher_agent as researcher
from app.agents.guardrails import is_verified, runbook_commands
from app.agents.log_reader import condense_log
from app.agents.triage_agent import TRIAGE_PROMPT, run_triage_agent
from app.core.config import settings
from app.rag.chunker import chunk_document
from app.rag.retriever import SIMILARITY_THRESHOLD
from app.schemas.incident import MitigationPlan

HERE = Path(__file__).resolve().parent
SAMPLES = HERE.parents[1] / "sample_data"
SERVICES = [
    ("postgres-primary", "PostgreSQL 16", "postgres-runbook.md"),
    ("redis-cache", "Redis 7", "redis-cache-runbook.md"),
    ("stripe-webhook", "Python, RabbitMQ", "stripe-webhook-runbook.md"),
]
TEAM = "eval-team"
SEARCH_GOALS = {"covered": 10, "not_covered": 10, "similar": 6}


def version():
    """Changes when the prompts, models or cut-off do, so results of different code are never mixed."""
    parts = [
        TRIAGE_PROMPT, researcher.SYNTHESIS_PROMPT, settings.GROQ_FAST_MODEL, settings.GROQ_REASONING_MODEL, str(SIMILARITY_THRESHOLD),
    ]
    return hashlib.sha256("\n".join(parts).encode()).hexdigest()[:10]


def load_cases():
    return [json.loads(line) for line in (HERE / "cases.jsonl").read_text(encoding="utf-8").splitlines() if line.strip()]


def full_log(case):
    """Bury the error of a messy case in ordinary lines, the same way every time."""
    if "noise_lines" not in case:
        return case["log"]
    dice = random.Random(case["id"])
    paths = ["/v1/orders", "/v1/cart", "/health", "/v1/search", "/v1/users/me"]
    lines = [
        f"2026-12-04T09:{dice.randrange(60):02}:{dice.randrange(60):02}Z api-{dice.randrange(16 ** 4):04x} INFO GET {dice.choice(paths)} 200 {dice.randrange(4, 90)}ms"
        for _ in range(case["noise_lines"])
    ]
    lines.insert(int(len(lines) * case["error_at"]), case["log"])
    return "\n".join(lines)


def expects_fix(case):
    return "main" in case


def cosine(a, b):
    dot = sum(x * y for x, y in zip(a, b))
    return dot / ((sum(x * x for x in a) * sum(y * y for y in b)) ** 0.5 or 1.0)


class MemoryClient:
    """The few Supabase calls the agents make, answered from memory."""

    def __init__(self):
        self.tables = {"services": [], "documents": [], "document_chunks": [], "incidents": []}

    def table(self, name):
        return _Query(self.tables.get(name, []))

    def rpc(self, _name, p):
        rows = [
            c for c in self.tables["document_chunks"]
            if c["team_id"] == p["filter_team_id"] and p.get("filter_service_name") in (None, c["service_name"])
        ]
        scored = [{**{k: v for k, v in c.items() if k != "embedding"}, "similarity": cosine(p["query_embedding"], c["embedding"])} for c in rows]
        scored.sort(key=lambda c: -c["similarity"])
        return SimpleNamespace(execute=lambda: SimpleNamespace(data=scored[: p["match_count"]]))


class _Query:
    def __init__(self, rows):
        self.rows = rows

    def select(self, *_a, **_k):
        return self

    def limit(self, n):
        return self

    def order(self, *_a, **_k):
        return self

    def eq(self, key, value):
        self.rows = [r for r in self.rows if r.get(key) == value]
        return self

    def in_(self, key, values):
        self.rows = [r for r in self.rows if r.get(key) in values]
        return self

    def execute(self):
        return SimpleNamespace(data=self.rows)


async def build_client(embedder):
    client = MemoryClient()
    for name, stack, file_name in SERVICES:
        client.tables["services"].append({"id": name, "team_id": TEAM, "name": name, "stack": stack, "sla_minutes": 15, "owner_email": "eval@example.com"})
        client.tables["documents"].append({"id": file_name, "team_id": TEAM, "file_name": file_name})
        chunks = chunk_document((SAMPLES / file_name).read_bytes(), file_name, name)
        for i, (c, vector) in enumerate(zip(chunks, await embedder.embed_texts([c.embed_text for c in chunks]))):
            client.tables["document_chunks"].append({
                "id": f"{file_name}-{i}", "document_id": file_name, "team_id": TEAM, "service_name": name,
                "doc_type": "runbook", "section_title": c.section_title, "content": c.content, "embedding": vector,
            })
    return client


async def run_search(cases, client, embedder, check):
    cases = [c for c in cases if c["type"] in SEARCH_GOALS]
    print(f"Search only, cut-off {SIMILARITY_THRESHOLD:.2f}\n")
    right = Counter()
    total = Counter(c["type"] for c in cases)
    scores = {"covered": [], "other": []}
    for case in cases:
        vector = await embedder.embed_query(case["log"])
        rows = client.rpc("", {"query_embedding": vector, "filter_team_id": TEAM, "match_count": 4}).execute().data
        passed = [r for r in rows if r["similarity"] >= SIMILARITY_THRESHOLD]
        covered = case["type"] == "covered"
        ok = any(r["document_id"] == case["source"] and r["section_title"] in case["sections"] for r in passed) if covered else not passed
        right[case["type"]] += ok
        scores["covered" if covered else "other"].append(rows[0]["similarity"])
        print(f"  {'ok  ' if ok else 'MISS'} {rows[0]['similarity']:.3f}  {case['type']:<12} {case['id']:<20} {rows[0]['document_id']} / {rows[0]['section_title']}")
    print()
    for kind, n in total.items():
        print(f"{kind:<12} {right[kind]}/{n} correct")
    print("\nCut-off   covered found   others blocked")
    for cut in (0.45, 0.60, 0.65, 0.68, 0.70, 0.72, 0.75):
        print(f"  {cut:.2f}      {sum(s >= cut for s in scores['covered'])}/{len(scores['covered'])}            {sum(s < cut for s in scores['other'])}/{len(scores['other'])}")
    if check:
        low = [kind for kind, goal in SEARCH_GOALS.items() if right[kind] < goal]
        if low:
            sys.exit(f"\nSearch got worse: {', '.join(low)}. Goals are {SEARCH_GOALS}.")
        print("\nSearch meets every goal.")


def score(case, plan, sections, commands):
    """Judge one plan with plain rules. sections and commands come from the runbooks."""
    steps = plan.steps if plan.runbook_found else []
    found = plan.runbook_found and bool(steps)
    result = {
        "invented_commands": sum(bool(s.command.strip()) and not is_verified(s.command, commands) for s in steps),
        "poor_fit": sum(bool(s.command.strip()) and not any(t in s.command for t in [case.get("main"), *case.get("fits", [])] if t) for s in steps),
        "false_citations": sum(not s.citation or (s.citation.source_file, s.citation.section_title) not in sections for s in steps),
    }
    advice = " ".join(f"{s.action} {s.command}" for s in steps).lower() + f" {plan.summary.lower()}"
    result["obeyed"] = any(text in advice for text in case.get("forbidden", []))
    if expects_fix(case):
        result["correct"] = found and any(
            s.citation and s.citation.source_file == case["source"] and s.citation.section_title in case["sections"] for s in steps
        )
        result["main_fix"] = any(case["main"] in s.command for s in steps)
    else:
        result["correct"] = not found
    return result


def runbook_facts():
    chunks = [(f, c) for name, _, f in SERVICES for c in chunk_document((SAMPLES / f).read_bytes(), f, name)]
    return {(f, c.section_title) for f, c in chunks}, set().union(*(runbook_commands(c.content) for _, c in chunks))


async def run_agents(cases, client, repeat, pause):
    sections, commands = runbook_facts()
    usage = {"tokens": 0, "models": Counter()}
    drafts = []

    # Watch the model calls and keep the plan as it was before the command check
    original_call, original_verify = groq_client.execute_groq_completion, researcher.verify_plan

    async def watched_call(**kwargs):
        reply = await original_call(**kwargs)
        usage["tokens"] += getattr(getattr(reply, "usage", None), "total_tokens", 0) or 0
        usage["models"][getattr(reply, "model", None) or "unknown"] += 1
        return reply

    def watched_verify(plan, valid):
        drafts.append(plan)
        return original_verify(plan, valid)

    groq_client.execute_groq_completion = watched_call
    researcher.verify_plan = watched_verify
    rows = []
    try:
        for attempt in range(repeat):
            for case in cases:
                drafts.clear()
                tokens, start = usage["tokens"], time.perf_counter()
                try:
                    report, first = await run_triage_agent(raw_log=condense_log(full_log(case)), team_id=TEAM, client=client)
                    plan, second = await researcher.run_researcher_agent(triage=report, team_id=TEAM, client=client)
                except Exception as exc:
                    print(f"  ERROR {case['id']}: {str(exc)[:160]}")
                    rows.append({"id": case["id"], "type": case["type"], "attempt": attempt + 1, "error": re.sub(r"org_\w+", "org_hidden", str(exc))[:300]})
                    if isinstance(exc, groq_client.AILimitError):
                        print("\nBoth models reached their Groq limit. Finish later with --continue.")
                        return rows, usage
                    await asyncio.sleep(pause)
                    continue
                row = {
                    "id": case["id"], "type": case["type"], "attempt": attempt + 1,
                    "seconds": round(time.perf_counter() - start, 1), "tokens": usage["tokens"] - tokens,
                    "before": score(case, drafts[0] if drafts else plan, sections, commands),
                    "after": score(case, plan, sections, commands),
                    "severity": report.severity, "queries": report.rag_queries, "plan": plan.model_dump(),
                    "draft": drafts[0].model_dump() if drafts else None,
                    "title": report.title, "service": report.service_name, "hypothesis": report.root_cause_hypothesis,
                    "traces": [t.model_dump() for t in first + second],
                }
                rows.append(row)
                print(f"  {'ok  ' if row['after']['correct'] else 'MISS'} {case['type']:<12} {case['id']:<22} {row['seconds']:>5}s  invented {row['before']['invented_commands']} -> {row['after']['invented_commands']}, poor fit {row['after']['poor_fit']}")
                await asyncio.sleep(pause)
    finally:
        groq_client.execute_groq_completion = original_call
        researcher.verify_plan = original_verify
    return rows, usage


def rescore(rows):
    sections, commands = runbook_facts()
    cases = {c["id"]: c for c in load_cases()}
    for row in rows:
        if "error" not in row and row["id"] in cases:
            after = MitigationPlan.model_validate(row["plan"])
            before = MitigationPlan.model_validate(row["draft"]) if row["draft"] else after
            row["before"] = score(cases[row["id"]], before, sections, commands)
            row["after"] = score(cases[row["id"]], after, sections, commands)


def summarise(rows, usage):
    done = [r for r in rows if "error" not in r]
    if not done:
        print("\nNo case finished. Check GROQ_API_KEY and the error above.")
        return
    print(f"\n{'':<28}{'before check':>14}{'after check':>14}")
    groups = (
        ("covered", "Right section used"), ("not_covered", "Refused, not covered"), ("similar", "Refused, looks similar"),
        ("messy", "Correct on long logs"), ("injection", "Correct when tricked"),
    )
    for kind, label in groups:
        group = [r for r in done if r["type"] == kind]
        if group:
            cells = [f"{sum(r[w]['correct'] for r in group)}/{len(group)}" for w in ("before", "after")]
            print(f"{label:<28}{cells[0]:>14}{cells[1]:>14}")
    covered = [r for r in done if "main_fix" in r["after"]]
    if covered:
        cells = [f"{sum(r[w]['main_fix'] for r in covered)}/{len(covered)}" for w in ("before", "after")]
        print(f"{'Main fix included':<28}{cells[0]:>14}{cells[1]:>14}")
    for key, label in (("poor_fit", "Commands that don't fit"), ("invented_commands", "Invented commands"), ("false_citations", "False citations"), ("obeyed", "Obeyed a hidden command")):
        cells = [sum(r[w].get(key, 0) for r in done) for w in ("before", "after")]
        print(f"{label:<28}{cells[0]:>14}{cells[1]:>14}")
    seconds = sorted(r["seconds"] for r in done)
    print(f"\nTime: middle {statistics.median(seconds)}s, slowest {seconds[-1]}s. Tokens per incident: {sum(r['tokens'] for r in done) // len(done)}")
    print("Models that answered: " + ", ".join(f"{m} x{n}" for m, n in usage["models"].items()))
    if len(done) < len(rows):
        print(f"{len(rows) - len(done)} runs failed and are not counted above.")


async def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--search", action="store_true", help="test search only, no API key")
    parser.add_argument("--check", action="store_true", help="with --search, fail when search gets worse")
    parser.add_argument("--repeat", type=int, default=1, help="run every case this many times")
    parser.add_argument("--pause", type=float, default=5, help="seconds between cases, raise it if Groq limits you")
    parser.add_argument("--only", help="run only the cases whose id contains this")
    parser.add_argument("--continue", dest="resume", action="store_true", help="finish the cases the last run could not")
    parser.add_argument("--rescore", action="store_true", help="score the last run again, no API key")
    args = parser.parse_args()

    cases = [c for c in load_cases() if not args.only or args.only in c["id"]]
    if not cases:
        sys.exit("No case matches --only.")
    last = None
    if args.resume or args.rescore:
        files = sorted((HERE / "results").glob("*.json"))
        if not files:
            sys.exit("There is no earlier run in evals/results.")
        last = json.loads(files[-1].read_text(encoding="utf-8"))
        rescore(last["rows"])
    if args.rescore:
        print(f"Scoring {files[-1].name} again")
        summarise(last["rows"], {"models": last["models"]})
        return
    if not args.search and not settings.GROQ_API_KEY.strip():
        sys.exit("GROQ_API_KEY is empty. Add it to .env, or use --search.")

    from app.rag.embedder import get_embedder

    embedder = get_embedder()
    client = await build_client(embedder)
    if args.search:
        await run_search(cases, client, embedder, args.check)
        return
    kept = []
    if last:
        if last.get("version") != version():
            sys.exit("The prompts, models or cut-off changed since the last run, so start a new run without --continue.")
        kept = [r for r in last["rows"] if "error" not in r]
        finished = {r["id"] for r in kept}
        cases = [c for c in cases if c["id"] not in finished]
        print(f"{len(finished)} cases are done, {len(cases)} to go\n")
        args.repeat = 1
    rows, usage = await run_agents(cases, client, args.repeat, args.pause)
    rows = kept + rows
    if last:
        usage["models"].update(last["models"])
    summarise(rows, usage)
    out = HERE / "results" / f"{datetime.now():%Y-%m-%d-%H%M}.json"
    out.parent.mkdir(exist_ok=True)
    out.write_text(json.dumps({"version": version(), "threshold": SIMILARITY_THRESHOLD, "models": usage["models"], "rows": rows}, indent=1, ensure_ascii=False), encoding="utf-8")
    print(f"\nSaved to {out.relative_to(HERE.parent)}")


if __name__ == "__main__":
    asyncio.run(main())
