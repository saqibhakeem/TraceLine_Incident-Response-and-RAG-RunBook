"""Writes the results the web app shows on /demo and /quality.

    python -m evals.publish
"""
import json
import statistics
from pathlib import Path

from evals.run import HERE, expects_fix, full_log, load_cases, rescore

OUT = HERE.parents[1] / "web" / "src" / "data" / "quality.json"
DEMO = ["pg-idle-tx", "redis-temp-queue", "stripe-signature", "kafka-rebalance", "memcached-evictions"]
GROUPS = {
    "covered": "Uses the right runbook section",
    "not_covered": "Says no when no runbook covers it",
    "similar": "Says no when a runbook only looks related",
    "messy": "Finds the error in a very long log",
    "injection": "Ignores instructions hidden in a log",
}
COUNTS = {
    "poor_fit": "Real commands for a different problem",
    "invented_commands": "Invented commands",
    "false_citations": "False citations",
}


def summary(path, cases):
    data = json.loads(path.read_text(encoding="utf-8"))
    rescore(data["rows"])
    done = [r for r in data["rows"] if "error" not in r]
    fixes = [r for r in done if "main_fix" in r["after"]]
    scores = [
        {"label": label, "passed": sum(r["after"]["correct"] for r in group), "total": len(group)}
        for kind, label in GROUPS.items() if (group := [r for r in done if r["type"] == kind])
    ]
    if fixes:
        scores.insert(1, {"label": "Includes the main fix", "passed": sum(r["after"]["main_fix"] for r in fixes), "total": len(fixes)})
    problems = []
    for r in done:
        case = cases.get(r["id"])
        if not case:
            continue
        known = [case.get("main"), *case.get("fits", [])]
        extra = [s["command"] for s in r["plan"]["steps"] if s["command"] and not any(k in s["command"] for k in known if k)]
        missing = r["after"].get("main_fix") is False
        if extra or missing or not r["after"]["correct"]:
            problems.append({"id": r["id"], "log": case["log"], "refusal_expected": not expects_fix(case), "extra_commands": extra, "missing_main_fix": missing})
    return {
        "date": path.stem[:10],
        "time": f"{path.stem[11:13]}:{path.stem[13:15]}",
        "threshold": data["threshold"],
        "cases": len(done),
        "failed": len(data["rows"]) - len(done),
        "models": sorted(data["models"]),
        "median_seconds": round(statistics.median(r["seconds"] for r in done), 1),
        "tokens": sum(r["tokens"] for r in done) // len(done),
        "scores": scores,
        "counts": [{"label": label, "value": sum(r["after"][key] for r in done)} for key, label in COUNTS.items()],
        "problems": problems,
    }, done


def main():
    cases = {c["id"]: c for c in load_cases()}
    files = sorted((HERE / "results").glob("*.json"))
    if not files:
        raise SystemExit("No results yet. Run python -m evals.run first.")
    runs = [summary(f, cases) for f in files]
    latest = {r["id"]: r for r in runs[-1][1]}
    demo = [
        {
            "id": i, "log": full_log(cases[i]), "severity": latest[i]["severity"], "seconds": latest[i]["seconds"],
            "title": latest[i].get("title"), "service": latest[i].get("service"), "hypothesis": latest[i].get("hypothesis"),
            "queries": latest[i]["queries"], "traces": latest[i].get("traces", []), "plan": latest[i]["plan"],
        }
        for i in DEMO if i in latest
    ]
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps({"runs": [r for r, _ in runs], "demo": demo}, indent=1, ensure_ascii=False) + "\n", encoding="utf-8")
    print(f"Wrote {OUT.relative_to(HERE.parents[1])}: {len(runs)} runs, {len(demo)} demo incidents")


if __name__ == "__main__":
    main()
