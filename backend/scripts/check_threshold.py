"""Does the similarity rule stop unrelated incidents?

Uses TraceLine's own chunker and embedding model on the runbooks in sample_data.
Needs no API keys and no database. Run it from the backend folder:

    python scripts/check_threshold.py
"""
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "backend"))

from app.rag.chunker import chunk_document  # noqa: E402
from app.rag.retriever import SIMILARITY_THRESHOLD  # noqa: E402

THRESHOLD = SIMILARITY_THRESHOLD

RUNBOOKS = {
    "postgres-runbook.md": "postgres-primary",
    "redis-cache-runbook.md": "redis-cache",
    "stripe-webhook-runbook.md": "stripe-webhook",
}

# (query, runbook that should be found)
COVERED = [
    ("remaining connection slots are reserved for non-replication superuser connections", "postgres-runbook.md"),
    ("too many idle in transaction sessions holding the connection pool", "postgres-runbook.md"),
    ("pgbouncer pool saturated, clients waiting for a server connection", "postgres-runbook.md"),
    ("postgres primary not responding, promote the replica", "postgres-runbook.md"),
    ("OOM command not allowed when used memory > maxmemory", "redis-cache-runbook.md"),
    ("redis evicted_keys rising and cache hit rate dropping", "redis-cache-runbook.md"),
    ("temp:queue keys growing without limit in redis", "redis-cache-runbook.md"),
    ("redis cluster node locked up, need failover", "redis-cache-runbook.md"),
    ("stripe webhook signature verification failed after secret rotation", "stripe-webhook-runbook.md"),
    ("stripe-dlq has 4000 unacknowledged messages", "stripe-webhook-runbook.md"),
]

# No runbook covers these, so the right answer is "nothing found"
NOT_COVERED = [
    "KafkaConsumerRebalanceError: group coordinator unavailable on broker kafka-03:9092",
    "kubelet: Back-off restarting failed container, pod in CrashLoopBackOff",
    "x509: certificate has expired or is not yet valid",
    "nginx upstream timed out (110) while reading response header",
    "No space left on device writing to /var/log",
    "MongoServerError: not primary and secondaryOk=false",
    "Elasticsearch cluster health red, unassigned shards",
    "DNS lookup failed: SERVFAIL resolving api.internal",
    "Terraform state lock could not be acquired",
    "MySQL deadlock found when trying to get lock, try restarting transaction",
]


def cosine(a, b):
    dot = sum(x * y for x, y in zip(a, b))
    return dot / ((sum(x * x for x in a) * sum(y * y for y in b)) ** 0.5 or 1.0)


def evaluate(embed):
    chunks = []
    for name, service in RUNBOOKS.items():
        data = (ROOT / "sample_data" / name).read_bytes()
        chunks += [(name, c) for c in chunk_document(data, name, service)]
    vectors = embed([c.embed_text for _, c in chunks])

    def best(query):
        q = embed([query])[0]
        score, i = max((cosine(q, v), i) for i, v in enumerate(vectors))
        return score, chunks[i][0], chunks[i][1].section_title

    covered = [(q, want, *best(q)) for q, want in COVERED]
    missing = [(q, *best(q)) for q in NOT_COVERED]
    return len(chunks), covered, missing


def report(total, covered, missing):
    print(f"{total} chunks from {len(RUNBOOKS)} runbooks\n\nCOVERED: should score {THRESHOLD} or more, from the right runbook")
    for q, want, s, got, section in sorted(covered, key=lambda r: r[2]):
        ok = s >= THRESHOLD and got == want
        print(f"  {'ok  ' if ok else 'MISS'} {s:.3f}  {q[:58]:58}  {got} / {section}")
    print(f"\nNOT COVERED: should score below {THRESHOLD}")
    for q, s, got, section in sorted(missing, key=lambda r: -r[1]):
        print(f"  {'ok  ' if s < THRESHOLD else 'LEAK'} {s:.3f}  {q[:58]:58}  {got} / {section}")

    hits = sum(got == want for _, want, _, got, _ in covered)
    leaks = sum(s >= THRESHOLD for _, s, _, _ in missing)
    lowest, highest = min(r[2] for r in covered), max(r[1] for r in missing)
    print(f"\nRight runbook ranked first: {hits}/{len(covered)}")
    print(f"Unrelated incidents that pass the {THRESHOLD} rule: {leaks}/{len(missing)}")
    print(f"Lowest covered score {lowest:.3f}, highest unrelated score {highest:.3f}")
    print("A single cut-off can separate them." if lowest > highest else "The two groups overlap, so no single cut-off separates them.")


if __name__ == "__main__":
    from fastembed import TextEmbedding

    model = TextEmbedding("BAAI/bge-small-en-v1.5")
    report(*evaluate(lambda texts: [v.tolist() for v in model.embed(texts)]))
