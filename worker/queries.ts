import type { Actor, Ticket } from '../shared/domain'
import { Problem } from './platform'

export const scope = "t.org_id=? AND (?<>'customer' OR t.requester_id=?)"
export const values = (actor: Actor) => [actor.org_id, actor.role, actor.id]
export const columns = `SELECT t.id,t.ticket_no,t.title,t.description,t.status,t.priority,t.requester_id,
  owner.name requester,t.assignee_id,agent.name assignee,t.created_at,t.updated_at,t.version
  FROM tickets t JOIN members owner ON t.org_id=owner.org_id AND t.requester_id=owner.id
  LEFT JOIN members agent ON t.org_id=agent.org_id AND t.assignee_id=agent.id`

export async function ticket(db: D1Database, actor: Actor, key: string) {
  const value = await db
    .prepare(`${columns} WHERE ${scope} AND t.id=?`)
    .bind(...values(actor), key)
    .first<Ticket>()
  if (!value) throw new Problem('not_found', 404)
  return value
}

export function audit(
  db: D1Database,
  actor: Actor,
  event: string,
  time: number,
  action: string,
  target: string,
  ticketId: string | null,
  check: 'ticket' | 'member' | 'message' | 'file',
) {
  const predicate = {
    ticket: 'SELECT 1 FROM tickets WHERE org_id=? AND id=? AND write_token=?',
    member: 'SELECT 1 FROM members WHERE org_id=? AND id=? AND write_token=?',
    message: 'SELECT 1 FROM messages WHERE org_id=? AND id=? AND ticket_id=?',
    file: 'SELECT 1 FROM attachments WHERE org_id=? AND id=? AND ticket_id=?',
  }[check]
  return db
    .prepare(`INSERT INTO audit_events(id,org_id,ticket_id,actor_id,action,target_id,created_at)
  SELECT ?,?,?,?,?,?,? WHERE EXISTS (${predicate})`)
    .bind(
      event,
      actor.org_id,
      ticketId,
      actor.id,
      action,
      target,
      time,
      actor.org_id,
      target,
      ['message', 'file'].includes(check) ? ticketId : event,
    )
}
