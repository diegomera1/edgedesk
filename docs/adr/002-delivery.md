# ADR 002 · Make the write and delivery intent atomic

**Accepted for the demo**

The application cannot commit D1, R2 and Queues in one distributed transaction. A successful ticket mutation must still be visible when notification delivery fails.

## Decision

A conditional ticket update includes an expected version and unique write token. Its audit insert in the same D1 batch matches the new token. A competing version cannot generate a second audit record. The public event trigger inserts an outbox row with a recipient from the same organization. Internal notes are excluded by the trigger.

The queue carries only an event ID. A consumer inserts the message into a simulated inbox with a unique event key and marks delivery in the same batch. Duplicate delivery is safe at this sink. A successful delivery cannot be overwritten by a late publish acknowledgement. If delivery fails, the consumer delays subsequent attempts and stores a terminal state. Scheduled recovery selects pending or stale entries. Only administrators can retry failed mail manually in their own organization.

Attachments use an immutable random object key. When a metadata write fails definitively, the Worker compensates by removing the newly created object. An ambiguous database result favors keeping potentially referenced data. Production would require a reconciler and scanning of untrusted bytes.

## Tradeoffs

This gives at-least-once submission with a deduplicated local effect. An external provider would need its own idempotency contract or reconciliation before making equivalent claims. Retention of audit events, dead letters and uploads is not configured as a production policy.

[D1 batch](https://developers.cloudflare.com/d1/worker-api/d1-database/) · [Queues delivery](https://developers.cloudflare.com/queues/reference/delivery-guarantees/) · [Local development](https://developers.cloudflare.com/queues/configuration/local-development/)
