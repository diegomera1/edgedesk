import { type APIRequestContext, expect, request, test } from '@playwright/test'
import type { Actor, Detail, Ticket } from '../shared/domain'

type Client = { api: APIRequestContext; actor: Actor; headers: Record<string, string> }
const baseURL = 'http://127.0.0.1:6412'
const origin = { Origin: baseURL }
const contexts: APIRequestContext[] = []
async function login(identity: string): Promise<Client> {
  const api = await request.newContext({ baseURL })
  contexts.push(api)
  const start = await api.post('/api/auth/start', { headers: origin, data: { identity } })
  expect(start.status()).toBe(200)
  const auth = await api.get((await start.json()).location, { maxRedirects: 0 })
  expect(auth.status()).toBe(303)
  const callback = await api.get(auth.headers().location ?? '/missing', { maxRedirects: 0 })
  expect(callback.status()).toBe(303)
  const result = await (await api.get('/api/session')).json()
  expect(result.choices).toEqual([])
  const actor = result.actor
  return { api, actor, headers: { ...origin, 'X-CSRF-Token': actor.csrf } }
}
test.afterEach(async () => {
  await Promise.all(contexts.splice(0).map((c) => c.dispose()))
})
const path = (id: string) => `/api/tickets/${id}`
async function details(who: Client, id: string): Promise<Detail> {
  const response = await who.api.get(path(id))
  expect(response.status()).toBe(200)
  return response.json()
}

test('reject anonymous access, changed state, reused grants and missing CSRF', async ({
  request: api,
}) => {
  expect((await api.get('/api/tickets')).status()).toBe(401)
  const begin = await api.post('/api/auth/start', { headers: origin, data: { identity: 'kite-agent' } })
  const redirect = new URL((await begin.json()).location, baseURL)
  const invalid = new URL(redirect)
  invalid.searchParams.set('state', 'mismatched-test-state')
  expect((await api.get(invalid.href)).status()).toBe(400)
  const auth = await api.get(redirect.href, { maxRedirects: 0 })
  expect(auth.status()).toBe(303)
  expect((await api.get(redirect.href, { maxRedirects: 0 })).status()).toBe(400)
  const callback = auth.headers().location ?? '/missing'
  expect((await api.get(callback, { maxRedirects: 0 })).status()).toBe(303)
  expect((await api.get(callback, { maxRedirects: 0 })).status()).toBe(400)
  expect((await api.post('/api/tickets', { headers: origin, data: {} })).status()).toBe(403)
  expect(
    (
      await api.post('/api/auth/start', {
        headers: { Origin: 'http://unrelated.invalid' },
        data: { identity: 'kite-admin' },
      })
    ).status(),
  ).toBe(403)
})

test('A cannot read, update, reply to or attach to a ticket in B', async () => {
  const a = await login('kite-admin')
  const b = await login('tide-admin')
  const their = await details(b, 'tide-1048')
  const mine = await details(a, 'kite-1048')
  expect(their.ticket.ticket_no).toBe(mine.ticket.ticket_no)
  expect(mine.ticket.title).not.toBe(their.ticket.title)
  for (const url of [
    '/api/tickets',
    '/api/tickets?q=warehouse',
    '/api/members',
    '/api/templates',
    '/api/audit',
  ]) {
    const response = await a.api.get(url)
    expect(response.status()).toBe(200)
    const text = await response.text()
    expect(text).not.toContain(their.ticket.title)
    expect(text).not.toContain(their.ticket.requester)
  }
  const target = path(their.ticket.id)
  expect((await a.api.get(target)).status()).toBe(404)
  expect(
    (
      await a.api.patch(target, {
        headers: a.headers,
        data: { version: their.ticket.version, status: 'working' },
      })
    ).status(),
  ).toBe(404)
  expect(
    (
      await a.api.post(`${target}/messages`, {
        headers: { ...a.headers, 'Idempotency-Key': crypto.randomUUID() },
        data: { body: 'continuation' },
      })
    ).status(),
  ).toBe(404)
  expect(
    (
      await a.api.post(`${target}/files`, {
        headers: { ...a.headers, 'Content-Type': 'text/plain', 'X-Filename': 'test.txt' },
        data: 'hello',
      })
    ).status(),
  ).toBe(404)
  expect(
    (
      await a.api.patch(path(mine.ticket.id), {
        headers: a.headers,
        data: { version: mine.ticket.version, assignee_id: 't-agent' },
      })
    ).status(),
  ).toBe(404)
  expect(
    (
      await a.api.patch('/api/members/t-agent', {
        headers: a.headers,
        data: { version: 1, role: 'agent', active: false },
      })
    ).status(),
  ).toBe(404)
  expect((await details(b, their.ticket.id)).ticket).toEqual(their.ticket)
})

test('cache keys are organization-specific and customer records are not login identities', async ({
  request: api,
}) => {
  const one = await login('kite-agent')
  const two = await login('tide-agent')
  const templates = async (user: Client) => (await user.api.get('/api/templates')).json()
  const a = await templates(one)
  const b = await templates(two)
  expect(a.templates.length).toBe(3)
  expect(b.templates.length).toBe(1)
  await expect.poll(async () => (await templates(one)).cache).toBe('hit')
  expect(await templates(one)).toMatchObject({ templates: a.templates })
  expect(
    (
      await api.post('/api/auth/start', { headers: origin, data: { identity: 'kite-customer-2' } })
    ).status(),
  ).toBe(422)
  expect(
    (
      await one.api.post('/api/customers', {
        headers: one.headers,
        data: { name: 'Unknown', email: 'user@example.invalid', org_id: 'tide' },
      })
    ).status(),
  ).toBe(422)
})

test('customers see only their own public messages, members and attachments are guarded', async () => {
  const client = await login('kite-customer')
  const desk = await login('kite-agent')
  const items = (await (await client.api.get('/api/tickets')).json()).tickets as Ticket[]
  expect(items.length).toBeGreaterThan(0)
  expect(items.every((t) => t.requester_id === client.actor.id)).toBe(true)
  expect((await client.api.get(path('kite-1047'))).status()).toBe(404)
  const own = await details(client, 'kite-1048')
  expect(own.messages.every((m) => !m.internal)).toBe(true)
  expect((await details(desk, 'kite-1048')).messages.some((m) => m.internal)).toBe(true)
  for (const url of ['/api/audit', '/api/members', '/api/templates'])
    expect((await client.api.get(url)).status()).toBe(403)
  expect(
    (
      await client.api.post(`${path('kite-1048')}/messages`, {
        headers: client.headers,
        data: { internal: true, body: 'test' },
      })
    ).status(),
  ).toBe(403)
  expect(
    (
      await client.api.patch(path('kite-1048'), {
        headers: client.headers,
        data: { version: own.ticket.version, status: 'closed' },
      })
    ).status(),
  ).toBe(403)
  expect((await desk.api.get('/api/audit')).status()).toBe(403)
  expect(
    (await desk.api.patch('/api/members/k-admin', { headers: desk.headers, data: {} })).status(),
  ).toBe(403)
  const summary = await (await client.api.get('/api/metrics')).json()
  expect(summary.all).toBe(items.length)
})

test('concurrent edits have one winner with one audit event and one queued delivery', async () => {
  const admin = await login('kite-admin')
  const agent = await login('kite-agent')
  const client = await login('kite-customer')
  const post = (key: string, title: string) =>
    client.api.post('/api/tickets', {
      headers: { ...client.headers, 'Idempotency-Key': key },
      data: { title, description: 'Sent by a local regression test' },
    })
  const key = crypto.randomUUID()
  const create = await post(key, 'Demo collision')
  expect(create.status()).toBe(201)
  const ticket = (await create.json()).ticket as Ticket
  expect((await post(key, 'Demo collision')).status()).toBe(200)
  expect((await post(key, 'Different payload')).status()).toBe(409)
  const url = path(ticket.id)
  const edits = await Promise.all(
    [admin, agent].map((person, i) =>
      person.api.patch(url, {
        headers: person.headers,
        data: { version: ticket.version, priority: i ? 'high' : 'urgent' },
      }),
    ),
  )
  expect(edits.map((r) => r.status()).sort()).toEqual([200, 409])
  const readAudit = async () =>
    (await (await admin.api.get('/api/audit')).json()).events.filter(
      (e: { ticket_no: number; action: string }) =>
        e.ticket_no === ticket.ticket_no && e.action === 'ticket.updated',
    )
  await expect.poll(async () => (await readAudit())[0]?.state, { timeout: 14000 }).toBe('delivered')
  expect(await readAudit()).toHaveLength(1)
  const mailbox = await (await client.api.get('/api/inbox')).json()
  expect(mailbox.items.filter((r: { ticket_id: string }) => r.ticket_id === ticket.id)).toHaveLength(1)
  const replyKey = crypto.randomUUID()
  const comment = () =>
    agent.api.post(`${url}/messages`, {
      headers: { ...agent.headers, 'Idempotency-Key': replyKey },
      data: { body: 'We have your request.' },
    })
  expect((await comment()).status()).toBe(201)
  expect((await comment()).status()).toBe(200)
  expect((await details(client, ticket.id)).messages).toHaveLength(1)
})

test('private R2 files can be downloaded only through the owning ticket', async () => {
  const owner = await login('kite-customer')
  const other = await login('tide-admin')
  const url = `${path('kite-1048')}/files`
  const upload = (filename: string, type: string, data: string) =>
    owner.api.post(url, {
      headers: { ...owner.headers, 'Content-Type': type, 'X-Filename': filename },
      data,
    })
  expect((await upload('note.txt', 'text/plain', '')).status()).toBe(413)
  expect((await upload('note.txt', 'text/plain', 'x'.repeat(1024 * 1024 + 1))).status()).toBe(413)
  expect((await upload('note.png', 'image/png', 'not an image')).status()).toBe(415)
  const response = await upload('note.txt', 'text/plain', 'private synthetic evidence')
  expect(response.status()).toBe(201)
  const id = (await response.json()).id
  const download = await owner.api.get(`${url}/${id}`)
  expect(download.status()).toBe(200)
  expect(download.headers()['content-disposition']).toContain('attachment')
  expect(await download.text()).toBe('private synthetic evidence')
  expect((await other.api.get(`${url}/${id}`)).status()).toBe(404)
  expect((await other.api.get(`${path('tide-1048')}/files/${id}`)).status()).toBe(404)
  expect((await owner.api.get(`${path('kite-1043')}/files/${id}`)).status()).toBe(404)
})

test('admin can change staff roles, but not their own role, and disabling revokes access', async () => {
  const manager = await login('tide-admin')
  const employee = await login('tide-agent')
  const update = (person: string, version: number, active: boolean, role: string) =>
    manager.api.patch(`/api/members/${person}`, {
      headers: manager.headers,
      data: { version, active, role },
    })
  expect((await update('t-admin', 1, false, 'agent')).status()).toBe(403)
  expect((await update('t-agent', 1, false, 'agent')).status()).toBe(409)
  expect((await update('t-agent', 1, true, 'admin')).status()).toBe(200)
  expect((await employee.api.get('/api/audit')).status()).toBe(200)
  const assignment = await details(manager, 'tide-1048')
  expect(
    (
      await manager.api.patch(path('tide-1048'), {
        headers: manager.headers,
        data: { version: assignment.ticket.version, assignee_id: manager.actor.id },
      })
    ).status(),
  ).toBe(200)
  expect((await update('t-agent', 2, false, 'agent')).status()).toBe(200)
  expect((await employee.api.get('/api/tickets')).status()).toBe(401)
  expect((await update('t-agent', 3, true, 'agent')).status()).toBe(200)
})
