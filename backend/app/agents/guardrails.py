"""Checks a mitigation plan against the runbook text it came from.

The prompt asks the model not to invent commands. This file enforces it: a command
is kept only when the runbook contains it in full, and a citation only when the
section exists. Anything else is removed before an engineer sees it.
"""
import re
from typing import Any, Dict, List, Set, Tuple

from app.schemas.incident import MitigationPlan, MitigationStep

FENCE = re.compile(r"^[ \t]*```([\w+-]*)[^\n]*\n(.*?)^[ \t]*```", re.MULTILINE | re.DOTALL)
SQL_START = re.compile(r"^\s*(select|with|show|insert|update|delete|alter|create|drop|vacuum|reindex|explain|set)\b", re.IGNORECASE)
INLINE_CODE = re.compile(r"`([^`\n]+)`")

CLI_CALL = re.compile(
    r"(?<![\w/-])(?:sudo\s+)?(redis-cli|psql|pg_ctl|pgbouncer|kubectl|docker|systemctl|service|rabbitmqctl|journalctl|kill|killall|rm|dd|mkfs|chmod|chown|curl|wget|aws|gcloud|az|terraform|helm|mysql|mongosh?|npm|pip|python3?|bash|sh|git|iptables|reboot|shutdown|touch|export)"
    r"\s+([^\s,.;)]+)"
)
# Tool names that are also everyday words, so only a flag, number, path or assignment after them counts
EVERYDAY = {"service", "kill", "touch", "export", "sh", "bash", "git", "python", "python3"}
PLAIN_WORDS = {
    "a", "after", "again", "all", "an", "and", "any", "are", "as", "at", "before", "by", "can", "cannot", "client", "cluster", "command",
    "commands", "config", "configuration", "connection", "connections", "container", "containers", "daemon", "deployment", "deployments",
    "does", "fails", "failed", "for", "from", "has", "health", "host", "if", "image", "images", "in", "instance", "into", "is", "it",
    "log", "logs", "node", "nodes", "not", "on", "once", "or", "output", "pod", "pods", "pool", "pooler", "process", "queue", "reports",
    "returns", "saturation", "says", "server", "servers", "session", "sessions", "shell", "should", "shows", "so", "state", "status", "that",
    "the", "then", "this", "to", "tool", "unit", "units", "until", "using", "version", "was", "when", "where", "which", "while", "will", "with",
}
SQL_CALL = re.compile(r"\b(drop\s+(?:table|database|index)|truncate\s+table|delete\s+from|alter\s+system|pg_terminate_backend\s*\(|flushall|flushdb)", re.IGNORECASE)

WITHHELD_SUMMARY = (
    "A runbook section looked related, but the suggested commands could not be verified against it, "
    "so they were withheld. Open the runbook itself before acting."
)
PARTIAL_SUMMARY = "Only the steps that could be verified against your runbooks are shown."


def _strip_comments(text: str) -> str:
    return "\n".join(line for line in text.splitlines() if not re.match(r"^\s*(--\s|#)", line))


def _clean(text: str) -> str:
    text = re.sub(r"\s+", " ", text).strip()
    return re.sub(r"^\$ ", "", text).rstrip("; ")


def _statements(text: str) -> List[str]:
    return [s for s in (_clean(p) for p in _strip_comments(text).split(";")) if s]


def _lines(text: str) -> List[str]:
    joined = re.sub(r"\\\s*\n", " ", _strip_comments(text))
    return [s for s in (_clean(p) for p in joined.splitlines()) if s]


def _is_sql(text: str, language: str = "") -> bool:
    return "sql" in language.lower() or bool(SQL_START.match(_strip_comments(text).strip()))


def runbook_commands(content: str) -> Set[str]:
    """Every complete command in a runbook chunk.

    SQL is read by statement and never by line. One line of a DELETE or a
    pg_terminate_backend query, without its WHERE, is a different and worse command.
    """
    blocks = FENCE.findall(content) or [("", content)]
    allowed: Set[str] = set()
    for language, body in blocks:
        allowed.add(_clean(_strip_comments(body)))
        allowed.update(_statements(body) if _is_sql(body, language) else _lines(body))
    allowed.discard("")
    return allowed


def is_verified(command: str, allowed: Set[str]) -> bool:
    fenced = FENCE.findall(command)
    body = "\n".join(b for _, b in fenced) if fenced else command
    if _clean(_strip_comments(body)) in allowed:
        return True
    parts = _statements(body) if _is_sql(body) else _lines(body)
    return bool(parts) and all(part in allowed for part in parts)


def unverified_mentions(text: str, allowed: Set[str]) -> List[str]:
    """Commands written inside a sentence, in backticks or as plain words, that no runbook contains."""
    known = " \n ".join(allowed).lower()
    found = [code for code in INLINE_CODE.findall(text) if " " in code.strip() and not is_verified(code, allowed)]
    plain = INLINE_CODE.sub(" ", text)
    for tool, argument in CLI_CALL.findall(plain):
        prose = argument.lower() in PLAIN_WORDS or (tool in EVERYDAY and not re.match(r"[-/~.\d]|\w+=", argument))
        if not prose and f"{tool} {argument}".lower() not in known:
            found.append(f"{tool} {argument}")
    found += [m for m in SQL_CALL.findall(plain) if _clean(m).lower() not in known]
    return found


def verify_plan(plan: MitigationPlan, chunks: List[Dict[str, Any]]) -> Tuple[MitigationPlan, List[str]]:
    """Return a plan holding only verified steps, and a reason for each step removed."""
    if not plan.runbook_found:
        summary = WITHHELD_SUMMARY if unverified_mentions(plan.summary, set()) else plan.summary
        return plan.model_copy(update={"steps": [], "summary": summary}), []

    # Post-mortems are written by a model, so a command in one is not proof that a runbook has it
    trusted = [c for c in chunks if c.get("doc_type") != "post_mortem"]
    commands = [(chunk, runbook_commands(chunk["content"])) for chunk in trusted]
    everything: Set[str] = set().union(*(allowed for _, allowed in commands)) if commands else set()
    kept: List[MitigationStep] = []
    removed: List[str] = []

    for step in plan.steps:
        command = step.command.strip()
        if command and not is_verified(command, everything):
            removed.append(f"command not in a runbook: {command[:120]}")
            continue

        hidden = unverified_mentions(step.action, everything)
        if hidden:
            removed.append(f"command not in a runbook: {hidden[0][:120]}")
            continue

        cited = step.citation and next(
            (c for c in chunks if c["source_file"] == step.citation.source_file and c["section_title"] == step.citation.section_title),
            None,
        )
        # The command is real but its citation is wrong or missing: point it at the section that has it
        if command and not (cited in trusted and is_verified(command, runbook_commands(cited["content"]))):
            cited = next((c for c, allowed in commands if is_verified(command, allowed)), cited)
        if not cited:
            removed.append(f"citation not found: {step.action[:120]}")
            continue

        citation = {
            "source_file": cited["source_file"],
            "section_title": cited["section_title"],
            "similarity": float(cited["similarity"]),
        }
        kept.append(MitigationStep(step_number=len(kept) + 1, action=step.action, command=step.command, citation=citation))

    # The model's own summary may describe a step that was just removed, so it is replaced too
    updates: Dict[str, Any] = {"steps": kept, "runbook_found": bool(kept)}
    if not kept:
        updates["summary"] = WITHHELD_SUMMARY
    elif removed or unverified_mentions(plan.summary, everything):
        updates["summary"] = PARTIAL_SUMMARY
    return plan.model_copy(update=updates), removed
