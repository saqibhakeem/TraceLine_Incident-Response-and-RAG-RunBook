# Stripe Webhook Processing Failure Runbook

## Overview
Mitigation protocol for Stripe webhook ingestion timeouts, signature verification rejections, and dead-letter backlog spikes.

## Diagnostics
Inspect webhook intake consumer logs and signature error rates:

```bash
journalctl -u stripe-consumer.service -n 100 --no-pager | grep -i "signature verification failed"
```

Check RabbitMQ or Redis dead-letter queue depth:

```bash
rabbitmqctl list_queues name messages_ready messages_unacknowledged | grep "stripe-dlq"
```

## Signature Secret Rollback
If webhook secret rotation resulted in signature verification failures across incoming events:

```bash
export STRIPE_WEBHOOK_SECRET="whsec_backup_previous_active_secret"
systemctl restart stripe-consumer.service
```

## Dead-Letter Queue Replay
Once consumer service availability is restored, safely replay unacknowledged failed events from the dead-letter exchange:

```bash
python -m services.stripe_consumer.replay --queue stripe-dlq --batch-size 200 --max-retries 3
```
