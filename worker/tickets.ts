import type { Hono } from 'hono'
import { z } from 'zod'
import type { Attachment, Message, Status, Ticket } from '../shared/domain'
import { allowedChanges, priorities, statuses } from '../shared/domain'
import { digest } from './identity'
import { notify } from './mail'
import {
  commandKey,
  ensure,
  epoch,
  id,
  Problem,
  parseJson,
  requireStaff,
  type Service,
} from './platform'
import { audit, columns, scope, ticket, values } from './queries'

const newTicket = z.strictObject({
  title: z.string().trim().min(3).max(140),
  description: z.string().trim().min(3).max(8000),
  priority: z.enum(priorities).default('normal'),
  requester_id: z.string().max(80).optional(),
})
const edits = z.strictObject({
  version: z.number().int().positive(),
  status: z.enum(statuses).optional(),
  priority: z.enum(priorities).optional(),
  assignee_id: z.string().min(1).max(80).nullable().optional(),
})
const reply = z.strictObject({
  body: z.string().trim().min(1).max(8000),
  internal: z.boolean().default(false),
})
const filter = z.strictObject({
  q: z.string().max(100).optional(),
  status: z.enum(statuses).optional(),
  priority: z.enum(priorities).optional(),
  assigned: z.enum(['mine', 'unassigned']).optional(),
})

export function ticketRoutes(app: Hono<Service>) {
  app.get('/api/tickets', async (c) => {
    const actor = c.get('actor')
    const q = filter.parse(c.req.query())
    const where = [scope]
    const args = values(actor)
    if (q.status) {
      where.push('t.status=?')
      args.push(q.status)
    }
    if (q.priority) {
      where.push('t.priority=?')
      args.push(q.priority)
    }
    if (q.assigned === 'mine') {
      where.push('t.assignee_id=?')
      args.push(actor.id)
    }
    if (q.assigned === 'unassigned') where.push('t.assignee_id IS NULL')
    if (q.q) {
      where.push("instr(lower(t.title || ' ' || owner.name || ' #' || t.ticket_no),lower(?))>0")
      args.push(q.q.trim())
    }
    const records = await c.env.DB.prepare(
      `${columns} WHERE ${where.join(' AND ')} ORDER BY t.updated_at DESC,t.rowid DESC LIMIT 200`,
    )
      .bind(...args)
      .all<Ticket>()
    return c.json({ tickets: records.results })
  })

  app.get('/api/metrics', async (c) => {
    const actor = c.get('actor')
    const rows = await c.env.DB.prepare(`SELECT t.status, count(*) n,sum(t.priority='urgent') urgent,
    sum(t.assignee_id IS NULL) unassigned,sum(t.assignee_id=?) mine FROM tickets t WHERE ${scope} GROUP BY t.status`)
      .bind(actor.id, ...values(actor))
      .all<{ status: Status; n: number; urgent: number; unassigned: number; mine: number | null }>()
    const counts = {
      all: 0,
      urgent: 0,
      mine: 0,
      unassigned: 0,
      byStatus: { open: 0, working: 0, resolved: 0, closed: 0 },
    }
    for (const r of rows.results) {
      counts.byStatus[r.status] = r.n
      counts.all += r.n
      counts.urgent += r.urgent
      counts.mine += r.mine ?? 0
      counts.unassigned += r.unassigned
    }
    return c.json(counts)
  })

  app.get('/api/tickets/:id', async (c) => {
    const actor = c.get('actor')
    const db = c.env.DB
    const value = await ticket(db, actor, c.req.param('id'))
    const [messages, files] = await db.batch([
      db
        .prepare(`SELECT n.id,n.author_id,m.name author,m.role,n.internal,n.body,n.created_at FROM messages n
      JOIN members m ON m.org_id=n.org_id AND m.id=n.author_id WHERE n.org_id=? AND n.ticket_id=?
      AND (? <> 'customer' OR n.internal=0) ORDER BY n.created_at,n.rowid`)
        .bind(actor.org_id, value.id, actor.role),
      db
        .prepare(`SELECT f.id,f.filename,f.content_type,f.size,f.created_at,m.name author FROM attachments f
      JOIN members m ON m.org_id=f.org_id AND m.id=f.author_id WHERE f.org_id=? AND f.ticket_id=?
      ORDER BY f.created_at,f.rowid`)
        .bind(actor.org_id, value.id),
    ])
    return c.json({
      ticket: value,
      messages: messages?.results as Message[],
      attachments: files?.results as Attachment[],
    })
  })

  app.post('/api/tickets', async (c) => {
    const actor = c.get('actor')
    const db = c.env.DB
    const input = newTicket.parse(await parseJson(c))
    const key = commandKey(c)
    if (actor.role === 'customer' && input.requester_id && input.requester_id !== actor.id)
      throw new Problem('cannot_impersonate', 403)
    const owner = actor.role === 'customer' ? actor.id : input.requester_id
    if (!owner) throw new Problem('requester_required')
    const found = await db
      .prepare("SELECT id FROM members WHERE org_id=? AND id=? AND role='customer' AND active=1")
      .bind(actor.org_id, owner)
      .first()
    if (!found) throw new Problem('not_found', 404)
    const [ticketId, event] = [id(), id()]
    const now = epoch()
    const payload = await digest(JSON.stringify([input.title, input.description, input.priority, owner]))
    const [created] = await db.batch([
      db
        .prepare(`INSERT INTO tickets (id,org_id,ticket_no,title,description,priority,requester_id,created_by,created_at,updated_at,client_key,write_token,create_fingerprint)
      SELECT ?,?,COALESCE(MAX(ticket_no),1000)+1,?,?,?,?,?,?,?,?,?,? FROM tickets WHERE org_id=?
      ON CONFLICT(org_id,created_by,client_key) DO NOTHING RETURNING id`)
        .bind(
          ticketId,
          actor.org_id,
          input.title,
          input.description,
          input.priority,
          owner,
          actor.id,
          now,
          now,
          key,
          event,
          payload,
          actor.org_id,
        ),
      audit(db, actor, event, now, 'ticket.created', ticketId, ticketId, 'ticket'),
    ])
    if (!created?.results.length) {
      const prev = await db
        .prepare(
          'SELECT id,create_fingerprint FROM tickets WHERE org_id=? AND created_by=? AND client_key=?',
        )
        .bind(actor.org_id, actor.id, key)
        .first<{ id: string; create_fingerprint: string }>()
      if (!prev || prev.create_fingerprint !== payload) throw new Problem('command_reused', 409)
      return c.json({ ticket: await ticket(db, actor, prev.id), replay: true }, 200)
    }
    notify(c, event)
    return c.json({ ticket: await ticket(db, actor, ticketId), replay: false }, 201)
  })

  app.patch('/api/tickets/:id', async (c) => {
    const actor = c.get('actor')
    requireStaff(actor)
    const db = c.env.DB
    const item = await ticket(db, actor, c.req.param('id'))
    const input = edits.parse(await parseJson(c))
    if (item.version !== input.version) throw new Problem('concurrent_edit', 409)
    const status = input.status ?? item.status
    if (status !== item.status && !allowedChanges(item.status, actor.role).includes(status))
      throw new Problem('invalid_transition', 409)
    const assignee = input.assignee_id === undefined ? item.assignee_id : input.assignee_id
    if (
      assignee !== item.assignee_id &&
      actor.role !== 'admin' &&
      (assignee !== actor.id || item.assignee_id !== null)
    ) {
      throw new Problem('admin_required', 403)
    }
    if (assignee && assignee !== item.assignee_id) {
      const found = await db
        .prepare(
          "SELECT id FROM members WHERE id=? AND org_id=? AND active=1 AND role IN ('admin','agent')",
        )
        .bind(assignee, actor.org_id)
        .first()
      if (!found) throw new Problem('not_found', 404)
    }
    const priority = input.priority ?? item.priority
    if (priority === item.priority && status === item.status && assignee === item.assignee_id)
      throw new Problem('no_change')
    if (item.status === 'closed' && status === 'closed') throw new Problem('closed', 409)
    const event = id(),
      now = epoch()
    const [changed] = await db.batch([
      db
        .prepare(
          'UPDATE tickets SET status=?,priority=?,assignee_id=?,updated_at=?,write_token=?,version=version+1 WHERE org_id=? AND id=? AND version=? RETURNING id',
        )
        .bind(status, priority, assignee, now, event, actor.org_id, item.id, input.version),
      audit(db, actor, event, now, 'ticket.updated', item.id, item.id, 'ticket'),
    ])
    ensure(changed)
    notify(c, event)
    return c.json({ ticket: await ticket(db, actor, item.id) })
  })

  app.post('/api/tickets/:id/messages', async (c) => {
    const db = c.env.DB
    const actor = c.get('actor')
    const item = await ticket(db, actor, c.req.param('id'))
    const input = reply.parse(await parseJson(c))
    if (input.internal) requireStaff(actor)
    const key = commandKey(c)
    const event = id(),
      now = epoch(),
      messageId = id()
    const [created] = await db.batch([
      db
        .prepare(`INSERT INTO messages(id,org_id,ticket_id,author_id,body,internal,created_at,client_key)
      SELECT ?,?,?,?,?,?,?,? WHERE EXISTS(SELECT 1 FROM tickets WHERE org_id=? AND id=? AND status<>'closed')
      ON CONFLICT(org_id,ticket_id,author_id,client_key) DO NOTHING RETURNING id`)
        .bind(
          messageId,
          actor.org_id,
          item.id,
          actor.id,
          input.body,
          Number(input.internal),
          now,
          key,
          actor.org_id,
          item.id,
        ),
      audit(
        db,
        actor,
        event,
        now,
        input.internal ? 'note.added' : 'reply.added',
        messageId,
        item.id,
        'message',
      ),
    ])
    if (!created?.results.length) {
      const prior = await db
        .prepare(
          'SELECT id,body,internal FROM messages WHERE org_id=? AND ticket_id=? AND author_id=? AND client_key=?',
        )
        .bind(actor.org_id, item.id, actor.id, key)
        .first<Message>()
      if (!prior) throw new Problem('closed', 409)
      if (prior.body !== input.body || Boolean(prior.internal) !== input.internal)
        throw new Problem('command_reused', 409)
      return c.json({ id: prior.id, replay: true })
    }
    if (!input.internal) notify(c, event)
    return c.json({ id: messageId, replay: false }, 201)
  })
}
