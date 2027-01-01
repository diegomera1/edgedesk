import { expect, it, vi } from 'vitest'
import { checkFile } from '../worker/files'
import { consume, enqueue } from '../worker/mail'
import type { Bindings, Delivery } from '../worker/platform'

it('validates filename, content and size before object storage', () => {
  const payload = new TextEncoder().encode('local sample')
  expect(() => checkFile('example.txt', 'text/plain', payload)).not.toThrow()
  expect(() => checkFile('photo.png', 'image/png', payload)).toThrow('unsupported_file')
  expect(() => checkFile('doc.txt', 'text/plain', new Uint8Array([0]))).toThrow('unsupported_file')
  expect(() => checkFile('doc.txt', 'text/plain', new Uint8Array(1024 * 1024 + 1))).toThrow('size_limit')
})

it('keeps the outbox untouched if publish fails', async () => {
  const prepare = vi.fn()
  const env = {
    DB: { prepare },
    MAIL: { send: vi.fn().mockRejectedValue(new Error('offline')) },
  } as unknown as Bindings
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
  try {
    await enqueue(env, 'synthetic')
    expect(prepare).not.toHaveBeenCalled()
    expect(warn).toHaveBeenCalledExactlyOnceWith(
      JSON.stringify({ event: 'mail.deferred', id: 'synthetic' }),
    )
  } finally {
    warn.mockRestore()
  }
})

it('retries transient consumer failures and records a terminal failure before ack', async () => {
  const bind = vi.fn().mockReturnValue({ run: async () => ({}) })
  const db = { prepare: () => ({ bind }), batch: vi.fn().mockRejectedValue(new Error('offline')) }
  const retry = vi.fn(),
    ack = vi.fn()
  const delivery = (attempts: number) =>
    ({
      messages: [{ attempts, retry, ack, data: null, body: { id: 'synthetic' } }],
    }) as unknown as MessageBatch<Delivery>
  const env = { DB: db } as unknown as Bindings
  await consume(delivery(1), env)
  expect(retry).toHaveBeenCalledWith({ delaySeconds: 2 })
  expect(ack).not.toHaveBeenCalled()
  await consume(delivery(3), env)
  expect(bind).toHaveBeenLastCalledWith('failed', expect.any(Number), 'synthetic')
  expect(ack).toHaveBeenCalledOnce()
})
