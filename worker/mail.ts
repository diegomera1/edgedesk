import type { Hono } from 'hono'
import type { Audit, MailItem } from '../shared/domain'
import type { AppContext, Bindings, Delivery, Service } from './platform'
import { epoch, requireAdmin } from './platform'

// This simulated provider is a D1 inbox, never an email network request.
// An event's primary key gives the simulated delivery an idempotent effect.
export async function deliver(db: D1Database, eventId: string) {
  const now = epoch()
  await db.batch([
    db
      .prepare(`INSERT INTO mail_sink(event_id,org_id,recipient_id,subject,delivered_at)
   SELECT q.event_id,q.org_id,q.recipient_id,'#'||t.ticket_no||' · '||t.title,?
   FROM outbox q JOIN audit_events e ON e.org_id=q.org_id AND e.id=q.event_id
   JOIN tickets t ON t.org_id=e.org_id AND t.id=e.ticket_id
   WHERE q.event_id=? ON CONFLICT(event_id) DO NOTHING`)
      .bind(now, eventId),
    db
      .prepare(`UPDATE outbox SET state='delivered',updated_at=?,attempts=attempts+1
   WHERE event_id=? AND state<>'delivered' AND EXISTS
   (SELECT 1 FROM mail_sink WHERE mail_sink.event_id=outbox.event_id AND mail_sink.org_id=outbox.org_id)`)
      .bind(now, eventId),
  ])
}

export async function enqueue(env: Bindings, eventId: string) {
  const now = epoch()
  try {
    await env.MAIL.send({ id: eventId })
    await env.DB.prepare(
      "UPDATE outbox SET state='queued', updated_at=? WHERE event_id=? AND state='pending'",
    )
      .bind(now, eventId)
      .run()
  } catch {
    // An outage after commit leaves the event for scheduled recovery.
    console.warn(JSON.stringify({ event: 'mail.deferred', id: eventId }))
  }
}

export function notify(c: AppContext, eventId: string) {
  c.executionCtx.waitUntil(enqueue(c.env, eventId))
}

export async function consume(batch: MessageBatch<Delivery>, env: Bindings) {
  for (const message of batch.messages) {
    try {
      await deliver(env.DB, message.body.id)
      message.ack()
    } catch {
      const terminal = message.attempts >= 3
      await env.DB.prepare(
        "UPDATE outbox SET state=?, attempts=attempts+1, updated_at=? WHERE event_id=? AND state<>'delivered'",
      )
        .bind(terminal ? 'failed' : 'queued', epoch(), message.body.id)
        .run()
      if (terminal) message.ack()
      else message.retry({ delaySeconds: Math.min(60, 2 ** message.attempts) })
    }
  }
}

export async function recover(env: Bindings, org: string | null) {
  const rows = await env.DB.prepare(`SELECT event_id FROM outbox WHERE (? IS NULL OR org_id=?) AND
  (state='pending' OR (state='queued' AND updated_at<?) OR (state='failed' AND ? IS NOT NULL))
  ORDER BY updated_at LIMIT 50`)
    .bind(org, org, epoch() - 300, org)
    .all<{ event_id: string }>()
  for (const row of rows.results) {
    if (org)
      await env.DB.prepare(
        "UPDATE outbox SET state='pending' WHERE event_id=? AND org_id=? AND state='failed'",
      )
        .bind(row.event_id, org)
        .run()
    await enqueue(env, row.event_id)
  }
  return rows.results.length
}

export function mailRoutes(app: Hono<Service>) {
  app.get('/api/inbox', async (c) => {
    const actor = c.get('actor')
    const rows = await c.env.DB.prepare(`SELECT m.event_id,m.subject,m.delivered_at,e.ticket_id
   FROM mail_sink m JOIN audit_events e ON e.org_id=m.org_id AND e.id=m.event_id
   WHERE m.org_id=? AND m.recipient_id=? ORDER BY m.delivered_at DESC,m.rowid DESC LIMIT 80`)
      .bind(actor.org_id, actor.id)
      .all<MailItem>()
    return c.json({ items: rows.results })
  })
  app.get('/api/audit', async (c) => {
    const actor = c.get('actor')
    requireAdmin(actor)
    const rows =
      await c.env.DB.prepare(`SELECT e.id,m.name actor,e.action,t.ticket_no,q.state,e.created_at,q.attempts
   FROM audit_events e JOIN members m ON m.id=e.actor_id AND m.org_id=e.org_id
   LEFT JOIN tickets t ON t.id=e.ticket_id AND t.org_id=e.org_id
   LEFT JOIN outbox q ON q.event_id=e.id AND q.org_id=e.org_id WHERE e.org_id=?
   ORDER BY e.created_at DESC,e.rowid DESC LIMIT 100`)
        .bind(actor.org_id)
        .all<Audit>()
    return c.json({ events: rows.results })
  })
  app.post('/api/audit/retry', async (c) => {
    const actor = c.get('actor')
    requireAdmin(actor)
    return c.json({ requested: await recover(c.env, actor.org_id) })
  })
}
