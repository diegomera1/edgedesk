import type { Hono } from 'hono'
import { deleteCookie, getCookie, setCookie } from 'hono/cookie'
import { base64url, jwtVerify, SignJWT } from 'jose'
import { z } from 'zod'
import type { Actor, Persona } from '../shared/domain'
import type { AppContext, Bindings, Service } from './platform'
import { epoch, Problem, parseJson, sameOrigin } from './platform'

const audience = 'edgedesk-local'
const demoAccounts = [
  'kite-admin',
  'kite-agent',
  'kite-customer',
  'tide-admin',
  'tide-agent',
  'tide-customer',
] as const
const encode = new TextEncoder()
const random = () => base64url.encode(crypto.getRandomValues(new Uint8Array(32)))
export const digest = async (s: string) =>
  base64url.encode(new Uint8Array(await crypto.subtle.digest('SHA-256', encode.encode(s))))
const lifespan = 8 * 60 * 60

function base(c: AppContext) {
  const url = new URL(c.req.url)
  if (c.env.LOCAL_IDENTITY !== 'enabled' || !['127.0.0.1', 'localhost'].includes(url.hostname))
    throw new Problem('local_demo_only', 403)
  if (!c.env.OIDC_DEMO_SECRET || c.env.OIDC_DEMO_SECRET.length < 48)
    throw new Problem('demo_identity_unavailable', 503)
  return url.origin
}
function set(c: AppContext, name: string, value: string, maxAge: number) {
  setCookie(c, name, value, {
    path: '/',
    httpOnly: true,
    sameSite: 'Lax',
    maxAge,
    secure: c.req.url.startsWith('https:'),
  })
}

async function current(c: AppContext): Promise<Actor | null> {
  const sid = getCookie(c, 'ed_session')
  if (!sid) return null
  const hash = await digest(sid)
  c.set('sid', hash)
  return c.env.DB.prepare(
    'SELECT m.id,m.org_id,m.name,m.email,m.role,o.name organization,s.csrf FROM sessions s JOIN members m ON m.id=s.member_id JOIN organizations o ON o.id=m.org_id WHERE s.sid_hash=? AND s.expires_at>? AND m.active=1',
  )
    .bind(hash, epoch())
    .first<Actor>()
}

type Flow = {
  state_hash: string
  nonce: string
  verifier: string
  subject: string
  redirect_uri: string
}
type Code = {
  state_hash: string
  subject: string
  challenge: string
  redirect_uri: string
  nonce: string
}

async function boundState(c: AppContext, state: string) {
  if (!state || state !== getCookie(c, 'ed_flow')) throw new Problem('invalid_state', 400)
  return digest(state)
}

// The provider is a loopback-only OIDC fixture. The identity token is never
// sent to the browser and the app resolves current roles from D1, not the JWT.
async function exchange(env: Bindings, issuer: string, flow: Flow, code: string) {
  const redeemed = await env.DB.prepare(
    'DELETE FROM authorization_codes WHERE code_hash=? AND state_hash=? AND expires_at>? RETURNING *',
  )
    .bind(await digest(code), flow.state_hash, epoch())
    .first<Code>()
  if (
    !redeemed ||
    redeemed.nonce !== flow.nonce ||
    redeemed.redirect_uri !== flow.redirect_uri ||
    redeemed.challenge !== (await digest(flow.verifier)) ||
    redeemed.subject !== flow.subject
  ) {
    throw new Problem('invalid_grant', 400)
  }
  return new SignJWT({ nonce: redeemed.nonce })
    .setProtectedHeader({ alg: 'HS256', typ: 'JWT' })
    .setIssuer(issuer)
    .setAudience(audience)
    .setSubject(redeemed.subject)
    .setIssuedAt()
    .setExpirationTime('60s')
    .sign(encode.encode(env.OIDC_DEMO_SECRET))
}

export async function verifyIdentity(token: string, secret: string, issuer: string, nonce: string) {
  const { payload } = await jwtVerify(token, encode.encode(secret), {
    issuer,
    audience,
    algorithms: ['HS256'],
    requiredClaims: ['sub', 'iat', 'exp', 'nonce'],
  })
  if (payload.nonce !== nonce || typeof payload.sub !== 'string')
    throw new Problem('invalid_identity', 400)
  return payload.sub
}

export function identity(app: Hono<Service>) {
  app.get('/api/session', async (c) => {
    base(c)
    const actor = await current(c)
    if (actor) return c.json({ actor, choices: [] })
    const choices = await c.env.DB.prepare(
      'SELECT m.subject key,m.name,m.role,o.name organization FROM members m JOIN organizations o ON m.org_id=o.id WHERE m.active=1 AND m.subject IN (?,?,?,?,?,?) ORDER BY m.org_id,m.role',
    )
      .bind(...demoAccounts)
      .all<Persona>()
    return c.json({ actor: null, choices: choices.results })
  })
  app.post('/api/auth/start', async (c) => {
    const origin = base(c)
    sameOrigin(c)
    const { identity } = z
      .object({ identity: z.enum(demoAccounts) })
      .strict()
      .parse(await parseJson(c))
    const found = await c.env.DB.prepare('SELECT id FROM members WHERE subject=? AND active=1')
      .bind(identity)
      .first()
    if (!found) throw new Problem('unknown_account', 401)
    const state = random(),
      nonce = random(),
      verifier = random(),
      redirect = `${origin}/api/auth/callback`
    await c.env.DB.prepare(
      'INSERT INTO login_flows(state_hash,nonce,verifier,subject,redirect_uri,expires_at) VALUES(?,?,?,?,?,?)',
    )
      .bind(await digest(state), nonce, verifier, identity, redirect, epoch() + 120)
      .run()
    set(c, 'ed_flow', state, 120)
    const query = new URLSearchParams({
      client_id: audience,
      response_type: 'code',
      scope: 'openid',
      state,
      nonce,
      redirect_uri: redirect,
      code_challenge: await digest(verifier),
      code_challenge_method: 'S256',
    })
    return c.json({ location: `/api/identity/authorize?${query}` })
  })
  app.get('/api/identity/authorize', async (c) => {
    const origin = base(c)
    const q = c.req.query()
    const key = await boundState(c, q.state ?? '')
    const flow = await c.env.DB.prepare('SELECT * FROM login_flows WHERE state_hash=? AND expires_at>?')
      .bind(key, epoch())
      .first<Flow>()
    if (
      !flow ||
      q.client_id !== audience ||
      q.response_type !== 'code' ||
      q.scope !== 'openid' ||
      q.nonce !== flow.nonce ||
      q.code_challenge_method !== 'S256' ||
      q.code_challenge !== (await digest(flow.verifier)) ||
      q.redirect_uri !== flow.redirect_uri ||
      q.redirect_uri !== `${origin}/api/auth/callback`
    ) {
      throw new Problem('invalid_authorization', 400)
    }
    const code = random()
    const result = await c.env.DB.prepare(
      'INSERT INTO authorization_codes VALUES (?,?,?,?,?,?,?) ON CONFLICT(state_hash) DO NOTHING',
    )
      .bind(
        await digest(code),
        key,
        flow.subject,
        q.code_challenge,
        flow.redirect_uri,
        flow.nonce,
        epoch() + 60,
      )
      .run()
    if (!result.meta.changes) throw new Problem('already_issued', 400)
    return c.redirect(`${flow.redirect_uri}?${new URLSearchParams({ code, state: q.state ?? '' })}`, 303)
  })
  app.get('/api/auth/callback', async (c) => {
    const origin = base(c)
    const state = await boundState(c, c.req.query('state') ?? '')
    const flow = await c.env.DB.prepare(
      'DELETE FROM login_flows WHERE state_hash=? AND expires_at>? RETURNING *',
    )
      .bind(state, epoch())
      .first<Flow>()
    if (!flow || flow.redirect_uri !== `${origin}/api/auth/callback`)
      throw new Problem('flow_expired', 400)
    const issuer = `${origin}/api/identity`
    const jwt = await exchange(c.env, issuer, flow, c.req.query('code') ?? '')
    const sub = await verifyIdentity(jwt, c.env.OIDC_DEMO_SECRET, issuer, flow.nonce)
    const member = await c.env.DB.prepare('SELECT id FROM members WHERE subject=? AND active=1')
      .bind(sub)
      .first<{ id: string }>()
    if (!member) throw new Problem('inactive_member', 403)
    const previous = getCookie(c, 'ed_session')
    const sid = random()
    await c.env.DB.batch([
      c.env.DB.prepare('DELETE FROM sessions WHERE sid_hash=?').bind(await digest(previous ?? '')),
      c.env.DB.prepare('INSERT INTO sessions VALUES(?,?,?,?)').bind(
        await digest(sid),
        member.id,
        random(),
        epoch() + lifespan,
      ),
    ])
    deleteCookie(c, 'ed_flow', { path: '/' })
    set(c, 'ed_session', sid, lifespan)
    return c.redirect('/', 303)
  })
  app.use('/api/*', async (c, next) => {
    base(c)
    const actor = await current(c)
    if (!actor) throw new Problem('sign_in_required', 401)
    if (!['GET', 'HEAD'].includes(c.req.method)) {
      sameOrigin(c)
      if (c.req.header('X-CSRF-Token') !== actor.csrf) throw new Problem('invalid_csrf', 403)
    }
    c.set('actor', actor)
    await next()
  })
  app.delete('/api/session', async (c) => {
    await c.env.DB.prepare('DELETE FROM sessions WHERE sid_hash=?').bind(c.get('sid')).run()
    deleteCookie(c, 'ed_session', { path: '/' })
    return c.json({ ok: true })
  })
}
