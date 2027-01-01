import type { Hono } from 'hono'
import { z } from 'zod'
import type { Member, Template } from '../shared/domain'
import {
  ensure,
  epoch,
  id,
  Problem,
  parseJson,
  requireAdmin,
  requireStaff,
  type Service,
} from './platform'
import { audit } from './queries'

const patch = z.strictObject({
  role: z.enum(['admin', 'agent']),
  active: z.boolean(),
  version: z.number().int().positive(),
})
const customer = z.strictObject({
  name: z.string().trim().min(2).max(80),
  email: z
    .email()
    .max(160)
    .toLowerCase()
    .refine((value) => value.endsWith('.invalid'), 'Use a synthetic address'),
})

export function directoryRoutes(app: Hono<Service>) {
  app.get('/api/members', async (c) => {
    const actor = c.get('actor')
    requireStaff(actor)
    const rows = await c.env.DB.prepare(`SELECT id,name,role,email,active,version FROM members
    WHERE org_id=? AND (active=1 OR ?='admin') ORDER BY role,name`)
      .bind(actor.org_id, actor.role)
      .all<Member>()
    return c.json({ members: rows.results })
  })
  app.post('/api/customers', async (c) => {
    const actor = c.get('actor')
    requireStaff(actor)
    const db = c.env.DB
    const input = customer.parse(await parseJson(c))
    const memberId = id(),
      event = id()
    const [created] = await db.batch([
      db
        .prepare(`INSERT INTO members (id,org_id,subject,name,email,role,write_token)
        VALUES (?,?,?,?,?,'customer',?) ON CONFLICT(org_id,email) DO NOTHING RETURNING id`)
        .bind(memberId, actor.org_id, `local-${memberId}`, input.name, input.email, event),
      audit(db, actor, event, epoch(), 'customer.added', memberId, null, 'member'),
    ])
    ensure(created, 'existing_email')
    return c.json({ id: memberId }, 201)
  })
  app.patch('/api/members/:id', async (c) => {
    const actor = c.get('actor')
    requireAdmin(actor)
    const target = c.req.param('id')
    if (target === actor.id) throw new Problem('cannot_edit_self', 403)
    const db = c.env.DB
    const current = await db
      .prepare("SELECT id,role,active FROM members WHERE id=? AND org_id=? AND role<>'customer'")
      .bind(target, actor.org_id)
      .first<Member>()
    if (!current) throw new Problem('not_found', 404)
    const input = patch.parse(await parseJson(c))
    if (input.role === current.role && input.active === Boolean(current.active))
      throw new Problem('no_change')
    const event = id()
    const [result] = await db.batch([
      db
        .prepare(
          "UPDATE members SET role=?,active=?,version=version+1,write_token=? WHERE id=? AND org_id=? AND version=? AND role<>'customer' RETURNING id",
        )
        .bind(input.role, Number(input.active), event, target, actor.org_id, input.version),
      audit(
        db,
        actor,
        event,
        epoch(),
        input.active ? 'member.updated' : 'member.disabled',
        target,
        null,
        'member',
      ),
    ])
    ensure(result)
    return c.json({ id: target, active: input.active, role: input.role })
  })
  app.get('/api/templates', async (c) => {
    const actor = c.get('actor')
    requireStaff(actor)
    const key = `templates:v1:${actor.org_id}`
    const cached = await c.env.TEMPLATES.get<Template[]>(key, 'json').catch(() => null)
    if (cached) return c.json({ templates: cached, cache: 'hit' })
    const rows = await c.env.DB.prepare(
      'SELECT id,label,body FROM templates WHERE org_id=? ORDER BY label',
    )
      .bind(actor.org_id)
      .all<Template>()
    c.executionCtx.waitUntil(
      c.env.TEMPLATES.put(key, JSON.stringify(rows.results), { expirationTtl: 300 }).catch(() => {}),
    )
    return c.json({ templates: rows.results, cache: 'miss' })
  })
}
