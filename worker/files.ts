import type { Hono } from 'hono'
import { maxUpload } from '../shared/domain'
import { notify } from './mail'
import { epoch, id, Problem, type Service } from './platform'
import { audit, ticket } from './queries'

export function checkFile(name: string, mime: string, bytes: Uint8Array) {
  if (!bytes.length || bytes.length > maxUpload) throw new Problem('size_limit', 413)
  if (!/^[\p{L}\p{N}][\p{L}\p{N}. _-]{0,95}$/u.test(name)) throw new Problem('invalid_filename')
  const extension = name.split('.').at(-1)?.toLowerCase()
  if (mime === 'text/plain' && extension === 'txt') {
    try {
      new TextDecoder('utf-8', { fatal: true }).decode(bytes)
      if (!bytes.includes(0)) return
    } catch {
      throw new Problem('unsupported_file', 415)
    }
  }
  if (
    mime === 'image/png' &&
    extension === 'png' &&
    bytes.length > 24 &&
    [137, 80, 78, 71, 13, 10, 26, 10].every((b, i) => bytes[i] === b)
  )
    return
  if (
    mime === 'image/jpeg' &&
    (extension === 'jpg' || extension === 'jpeg') &&
    bytes[0] === 255 &&
    bytes[1] === 216 &&
    bytes[2] === 255 &&
    bytes.at(-2) === 255 &&
    bytes.at(-1) === 217
  )
    return
  throw new Problem('unsupported_file', 415)
}

async function boundedBytes(stream: ReadableStream<Uint8Array> | null) {
  if (!stream) throw new Problem('size_limit', 413)
  const reader = stream.getReader()
  const chunks: Uint8Array[] = []
  let size = 0
  while (true) {
    const { done, value } = await reader.read()
    if (done) break
    size += value.length
    if (size > maxUpload) {
      await reader.cancel()
      throw new Problem('size_limit', 413)
    }
    chunks.push(value)
  }
  const buffer = new Uint8Array(size)
  let offset = 0
  for (const chunk of chunks) {
    buffer.set(chunk, offset)
    offset += chunk.length
  }
  return buffer
}

export function fileRoutes(app: Hono<Service>) {
  app.post('/api/tickets/:id/files', async (c) => {
    const actor = c.get('actor')
    const db = c.env.DB
    const parent = await ticket(db, actor, c.req.param('id'))
    if (parent.status === 'closed') throw new Problem('closed', 409)
    if (Number(c.req.header('Content-Length')) > maxUpload) throw new Problem('size_limit', 413)
    let name: string
    try {
      name = decodeURIComponent(c.req.header('X-Filename') ?? '').normalize('NFC')
    } catch {
      throw new Problem('invalid_filename')
    }
    const type = c.req.header('Content-Type')?.split(';')[0]?.trim() ?? ''
    const bytes = await boundedBytes(c.req.raw.body)
    checkFile(name, type, bytes)
    const key = id(),
      event = id(),
      now = epoch()
    const objectKey = `${actor.org_id}/${parent.id}/${key}`
    await c.env.FILES.put(objectKey, bytes, { httpMetadata: { contentType: type } })
    try {
      const [created] = await db.batch([
        db
          .prepare(
            "INSERT INTO attachments (id,org_id,ticket_id,author_id,object_key,filename,content_type,size,created_at) SELECT ?,?,?,?,?,?,?,?,? WHERE EXISTS(SELECT 1 FROM tickets WHERE org_id=? AND id=? AND status<>'closed') RETURNING id",
          )
          .bind(
            key,
            actor.org_id,
            parent.id,
            actor.id,
            objectKey,
            name,
            type,
            bytes.length,
            now,
            actor.org_id,
            parent.id,
          ),
        audit(db, actor, event, now, 'file.added', key, parent.id, 'file'),
      ])
      if (!created?.results.length) throw new Problem('closed', 409)
    } catch (error) {
      // Never unlink a committed object after an ambiguous database response.
      const committed = await db
        .prepare('SELECT id FROM attachments WHERE org_id=? AND id=?')
        .bind(actor.org_id, key)
        .first()
        .catch(() => undefined)
      if (committed === null)
        await c.env.FILES.delete(objectKey).catch(() => console.warn('orphan_file_cleanup_needed'))
      throw error
    }
    notify(c, event)
    return c.json({ id: key, filename: name, size: bytes.length }, 201)
  })

  app.get('/api/tickets/:id/files/:file', async (c) => {
    const actor = c.get('actor')
    const parent = await ticket(c.env.DB, actor, c.req.param('id'))
    const meta = await c.env.DB.prepare(
      'SELECT object_key,filename,content_type FROM attachments WHERE org_id=? AND ticket_id=? AND id=?',
    )
      .bind(actor.org_id, parent.id, c.req.param('file'))
      .first<{ object_key: string; filename: string; content_type: string }>()
    if (!meta) throw new Problem('not_found', 404)
    const result = await c.env.FILES.get(meta.object_key)
    if (!result) throw new Problem('file_missing', 404)
    return new Response(result.body, {
      headers: {
        'Content-Type': meta.content_type,
        'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(meta.filename)}`,
        'Cache-Control': 'private, no-store',
        'X-Content-Type-Options': 'nosniff',
        'Content-Security-Policy': "default-src 'none'; sandbox",
      },
    })
  })
}
