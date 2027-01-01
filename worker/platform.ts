import type { Context } from 'hono'
import type { Actor } from '../shared/domain'

export type Delivery = { id: string }
export interface Bindings {
  DB: D1Database
  FILES: R2Bucket
  TEMPLATES: KVNamespace
  MAIL: Queue<Delivery>
  OIDC_DEMO_SECRET: string
  LOCAL_IDENTITY: string
}
export type Service = { Bindings: Bindings; Variables: { actor: Actor; sid: string } }
export type AppContext = Context<Service>
export class Problem extends Error {
  constructor(
    public code: string,
    public status: 400 | 401 | 403 | 404 | 409 | 413 | 415 | 422 | 429 | 503 = 422,
  ) {
    super(code)
  }
}
export const epoch = () => Math.floor(Date.now() / 1000)
export const id = () => crypto.randomUUID()
export function requireStaff(actor: Actor) {
  if (actor.role === 'customer') throw new Problem('staff_required', 403)
}
export function requireAdmin(actor: Actor) {
  if (actor.role !== 'admin') throw new Problem('admin_required', 403)
}
export function sameOrigin(c: AppContext) {
  const origin = c.req.header('Origin')
  if (origin !== new URL(c.req.url).origin) throw new Problem('origin_required', 403)
}
export function commandKey(c: AppContext) {
  const key = c.req.header('Idempotency-Key') ?? ''
  if (!/^[a-zA-Z0-9_-]{8,96}$/.test(key)) throw new Problem('command_id_required', 400)
  return key
}

export function parseJson(c: AppContext): Promise<unknown> {
  if (c.req.header('Content-Type')?.split(';')[0]?.trim() !== 'application/json')
    throw new Problem('json_required', 415)
  if (Number(c.req.header('content-length')) > 48 * 1024) throw new Problem('payload_too_large', 413)
  return c.req.json().catch(() => {
    throw new Problem('invalid_json', 400)
  })
}

export function ensure(result: D1Result | undefined, code = 'concurrent_edit') {
  if (!result?.success || result.results.length !== 1) throw new Problem(code, 409)
}
