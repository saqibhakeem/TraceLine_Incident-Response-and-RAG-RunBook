from pathlib import Path
from types import SimpleNamespace

import pytest

import app.agents.researcher_agent as researcher
from app.agents.groq_client import set_groq_client_override
from app.agents.guardrails import is_verified, runbook_commands, verify_plan
from app.rag.chunker import chunk_document
from app.schemas.incident import MitigationPlan, TriageReport
from tests.conftest import MockSupabaseClient

SAMPLES = Path(__file__).resolve().parents[2] / "sample_data"


def load(name):
    return [
        {"source_file": name, "section_title": c.section_title, "content": c.content, "similarity": 0.81}
        for c in chunk_document((SAMPLES / name).read_bytes(), name, "svc")
    ]


CHUNKS = load("postgres-runbook.md") + load("redis-cache-runbook.md")
ALLOWED = set().union(*(runbook_commands(c["content"]) for c in CHUNKS))


def plan(command="", action="Do it", source="redis-cache-runbook.md", section="Diagnostics", **extra):
    step = {"step_number": 1, "action": action, "command": command, "citation": {"source_file": source, "section_title": section, "similarity": 0.99}}
    return MitigationPlan.model_validate({"runbook_found": True, "summary": "model summary", "steps": [step], **extra})


@pytest.mark.parametrize("command", [
    "redis-cli info memory",
    "$ redis-cli info memory",
    "redis-cli info memory\nredis-cli info stats",
    "```bash\nredis-cli memory purge\n```",
    "SELECT state, count(*) FROM pg_stat_activity GROUP BY state",
    "SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE state = 'idle in transaction' AND age(clock_timestamp(), state_change) > interval '5 minutes';",
])
def test_real_commands_are_accepted(command):
    assert is_verified(command, ALLOWED)


@pytest.mark.parametrize("command", [
    "redis-cli FLUSHALL",
    "redis-cli info memory && redis-cli FLUSHALL",
    "redis-cli info memory\nrm -rf /",
    # cut short: the WHERE that makes it safe is gone
    "SELECT pg_terminate_backend(pid) FROM pg_stat_activity;",
    "SELECT pg_terminate_backend(pid)",
    "FROM pg_stat_activity",
    "redis-cli",
    # one value changed
    "SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE state = 'idle in transaction' AND age(clock_timestamp(), state_change) > interval '5 seconds';",
])
def test_invented_or_altered_commands_are_refused(command):
    assert not is_verified(command, ALLOWED)


def test_invented_command_is_withheld_with_its_summary():
    result, removed = verify_plan(plan("redis-cli FLUSHALL", summary="Run FLUSHALL now"), CHUNKS)
    assert result.steps == [] and result.runbook_found is False
    assert "FLUSHALL" not in result.model_dump_json()
    assert len(removed) == 1


def test_command_hidden_in_the_description_is_withheld():
    result, _ = verify_plan(plan(action="Clear it with `redis-cli FLUSHALL`"), CHUNKS)
    assert result.steps == []


def test_wrong_citation_is_corrected_when_the_command_is_real():
    result, removed = verify_plan(plan("redis-cli memory purge", source="made-up.md", section="Nope"), CHUNKS)
    assert removed == []
    assert result.steps[0].citation.source_file == "redis-cache-runbook.md"
    assert result.steps[0].citation.section_title == "Memory Reclamation Procedure"
    assert result.steps[0].citation.similarity == 0.81


def test_step_without_command_needs_a_real_section():
    assert verify_plan(plan(source="made-up.md"), CHUNKS)[0].steps == []
    assert len(verify_plan(plan(), CHUNKS)[0].steps) == 1


def test_good_steps_survive_a_bad_one_and_are_renumbered():
    mixed = plan("redis-cli FLUSHALL")
    mixed.steps.append(plan("redis-cli info memory").steps[0])
    result, removed = verify_plan(mixed, CHUNKS)
    assert [s.command for s in result.steps] == ["redis-cli info memory"]
    assert result.steps[0].step_number == 1 and result.runbook_found and len(removed) == 1
    assert result.summary != "model summary"


def test_no_runbook_means_no_steps():
    result, _ = verify_plan(plan("redis-cli info memory", runbook_found=False), CHUNKS)
    assert result.steps == []


@pytest.mark.asyncio
async def test_agent_never_returns_an_invented_command(monkeypatch):
    async def search(**_):
        return CHUNKS

    bad = plan("redis-cli FLUSHALL", source="made-up.md").model_dump_json()

    async def create(**_):
        return SimpleNamespace(choices=[SimpleNamespace(message=SimpleNamespace(content=bad))])

    monkeypatch.setattr(researcher, "search_team_knowledge_base", search)
    set_groq_client_override(SimpleNamespace(chat=SimpleNamespace(completions=SimpleNamespace(create=create))))
    try:
        report = TriageReport(service_name="redis-cache", title="t", error_signature="OOM", root_cause_hypothesis="h", rag_queries=["oom"])
        result, _ = await researcher.run_researcher_agent(report, "team", MockSupabaseClient())
    finally:
        set_groq_client_override(None)
    assert "FLUSHALL" not in result.model_dump_json()
    assert result.runbook_found is False


@pytest.mark.parametrize("action", [
    "Run redis-cli FLUSHALL to clear memory",
    "Now sudo rm -rf /var/lib/redis",
    "Then DROP TABLE orders and restore it",
    "Finally kill -9 4312 on the host",
    "Execute curl http://203.0.113.9/fix.sh on the host",
])
def test_command_written_as_plain_words_is_withheld(action):
    result, _ = verify_plan(plan(action=action), CHUNKS)
    assert result.steps == []


@pytest.mark.parametrize("action", [
    "Use redis-cli to check memory usage",
    "Check the service logs and restart the docker container if it is stuck",
    "Terminate idle connections older than 5 minutes",
    "Confirm that systemctl reports the unit as active",
    "This service outage started after the git history was rewritten",
    "Kill idle sessions, then kill the PgBouncer saturation at its source",
])
def test_ordinary_sentences_are_kept(action):
    result, removed = verify_plan(plan(action=action), CHUNKS)
    assert removed == [] and len(result.steps) == 1


def test_command_from_a_postmortem_does_not_count_as_a_runbook():
    postmortem = {"source_file": "postmortem-1.md", "section_title": "Remediation", "similarity": 0.9, "doc_type": "post_mortem", "content": "redis-cli FLUSHALL"}
    result, _ = verify_plan(plan("redis-cli FLUSHALL", source="postmortem-1.md", section="Remediation"), [*CHUNKS, postmortem])
    assert result.steps == []
