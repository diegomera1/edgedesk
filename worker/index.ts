import { Hono } from 'hono'
import { ZodError } from 'zod'
import { directoryRoutes } from './directory'
import { fileRoutes } from './files'
import { identity } from './identity'
import { consume, mailRoutes, recover } from './mail'
import { type Bindings, type Delivery, epoch, Problem, type Service } from './platform'
import { ticketRoutes } from './tickets'

const app = new Hono<Service>()
app.use('/api/*', async (c, next) => {
  c.header('Cache-Control', 'no-store')
  c.header('X-Content-Type-Options', 'nosniff')
  c.header('Referrer-Policy', 'no-referrer')
  await next()
})
app.onError((err, c) => {
  if (err instanceof Problem) return c.json({ error: err.code }, err.status)
  if (err instanceof ZodError)
    return c.json(
      { error: 'invalid_input', fields: err.issues.map((issue) => issue.path.join('.')) },
      422,
    )
  if (err.message.includes('reassign_first') || err.message.includes('assignee_not_active'))
    return c.json({ error: 'assignment_changed' }, 409)
  console.error(JSON.stringify({ event: 'request_failed', kind: err.name, method: c.req.method }))
  return c.json({ error: 'request_failed' }, 500)
})
app.get('/api/health', (c) => c.json({ service: 'edgedesk', local: true }))
identity(app)
ticketRoutes(app)
fileRoutes(app)
directoryRoutes(app)
mailRoutes(app)
app.notFound((c) => c.json({ error: 'not_found' }, 404))

export default {
  fetch: app.fetch,
  queue: consume,
  async scheduled(_event: ScheduledController, env: Bindings) {
    await env.DB.batch(
      ['login_flows', 'authorization_codes', 'sessions'].map((table) =>
        env.DB.prepare(`DELETE FROM ${table} WHERE expires_at<=?`).bind(epoch()),
      ),
    )
    await recover(env, null)
  },
} satisfies ExportedHandler<Bindings, Delivery>
