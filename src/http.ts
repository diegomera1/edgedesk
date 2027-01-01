import { QueryClient } from '@tanstack/react-query'
import type { Actor } from '../shared/domain'

export const cache = new QueryClient({
  defaultOptions: {
    queries: { retry: false, refetchOnWindowFocus: true, staleTime: 5000 },
    mutations: { retry: false },
  },
})

const text: Record<string, string> = {
  not_found: 'That record is unavailable to this account.',
  invalid_input: 'Check the fields and use a fictional email ending in .invalid.',
  invalid_transition: 'Choose an allowed status change.',
  concurrent_edit:
    'Another teammate made a change. The latest version is now loaded. Review it before retrying.',
  assignment_changed: 'Reassign open tickets to an active teammate before changing access.',
  cannot_edit_self: 'You cannot change your own access.',
  admin_required: 'Only administrators can perform this action.',
  staff_required: 'This action requires a staff account.',
  unsupported_file: 'Use a plain text, PNG or JPEG file with a matching extension.',
  size_limit: 'Choose a non-empty file up to 1 MiB.',
  invalid_filename: 'Use a short filename with letters, digits, spaces, dots, dashes or underscores.',
  existing_email: 'A customer already uses that address in this workspace.',
  command_reused: 'This submission has already been used. Refresh before creating another.',
  closed: 'The ticket is closed. Ask an administrator to reopen it.',
  invalid_csrf: 'Your session changed. Reload the page to continue.',
  slow_down: 'Please try again later.',
}
export class Failure extends Error {
  constructor(
    public code: string,
    public status: number,
  ) {
    super(text[code] ?? 'This action could not be completed. Refresh or try again.')
  }
}
export async function api<T>(path: string, opts: RequestInit = {}): Promise<T> {
  const response = await fetch(`/api/${path}`, {
    credentials: 'same-origin',
    cache: 'no-store',
    signal: AbortSignal.timeout(15000),
    ...opts,
  })
  const body = await response.json().catch(() => null)
  if (!response.ok || !body) {
    if (response.status === 401 && path !== 'session')
      void cache.invalidateQueries({ queryKey: ['session'] })
    throw new Failure(body?.error ?? 'unexpected_response', response.status)
  }
  return body
}

export function change<T>(
  actor: Actor,
  path: string,
  values: object,
  method: 'POST' | 'PATCH' | 'DELETE' = 'POST',
  key = crypto.randomUUID(),
) {
  return api<T>(path, {
    method,
    headers: { 'X-CSRF-Token': actor.csrf, 'Idempotency-Key': key, 'Content-Type': 'application/json' },
    body: JSON.stringify(values),
  })
}
export async function refresh() {
  await cache.invalidateQueries({ predicate: (q) => q.queryKey[0] !== 'session' })
}
export function when(time: number) {
  return new Date(time * 1000).toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  })
}
export function elapsed(time: number) {
  const delta = Math.max(0, Math.floor(Date.now() / 1000) - time)
  if (delta < 60) return 'Now'
  if (delta < 3600) return `${Math.floor(delta / 60)}m`
  if (delta < 86400) return `${Math.floor(delta / 3600)}h`
  return `${Math.floor(delta / 86400)}d`
}
