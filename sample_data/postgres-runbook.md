# PostgreSQL Connection Exhaustion & Primary Failover Runbook

## Overview
This runbook covers emergency remediation procedures when PostgreSQL hits `max_connections` or replica lag breaches acceptable SLA thresholds.

## Diagnostic Procedures
Inspect active connections by state and identify long-running or idle-in-transaction connections holding pool slots:

```sql
SELECT state, count(*) FROM pg_stat_activity GROUP BY state;
```

To list top offending clients holding idle connections:

```sql
SELECT pid, usename, client_addr, state, query, age(clock_timestamp(), query_start)
FROM pg_stat_activity
WHERE state != 'idle'
ORDER BY query_start ASC
LIMIT 15;
```

## Connection Exhaustion Mitigation
Terminate idle-in-transaction connections that have been open for more than 5 minutes:

```sql
SELECT pg_terminate_backend(pid)
FROM pg_stat_activity
WHERE state = 'idle in transaction'
  AND age(clock_timestamp(), state_change) > interval '5 minutes';
```

If PgBouncer connection saturation is observed, reload pooler configurations:

```bash
pgbouncer -R -u postgres /etc/pgbouncer/pgbouncer.ini
```

## Primary Node Failover
If the primary node is unresponsive and health checks fail consecutively for 60 seconds:

```bash
touch /var/lib/postgresql/data/promote.trigger
systemctl restart postgresql@16-main
```
