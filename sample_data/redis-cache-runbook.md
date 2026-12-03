# Redis Memory Saturation & Eviction Runbook

## Overview
Procedures for managing Redis out-of-memory (OOM) alerts and cache eviction degradation on critical caching clusters.

## Diagnostics
Check current memory usage, hit rate, and connected client counts:

```bash
redis-cli info memory
redis-cli info stats
```

Inspect slow operations and large key patterns:

```bash
redis-cli --bigkeys
redis-cli slowlog get 20
```

## Memory Reclamation Procedure
When memory usage exceeds 92% of maxmemory, trigger volatile eviction and increase temporary memory headroom:

```bash
redis-cli config set maxmemory-policy allkeys-lru
redis-cli memory purge
```

If an unbounded queue or corrupted cache key namespace is causing runaway memory:

```bash
redis-cli --scan --pattern "temp:queue:*" | xargs -L 100 redis-cli del
```

## Cluster Node Failover
In the event of hardware degradation or unrecoverable node memory lockup:

```bash
redis-cli cluster failover takeover
```
