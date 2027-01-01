export const roles = ['admin', 'agent', 'customer'] as const
export const statuses = ['open', 'working', 'resolved', 'closed'] as const
export const priorities = ['low', 'normal', 'high', 'urgent'] as const
export type Role = (typeof roles)[number]
export type Status = (typeof statuses)[number]
export type Priority = (typeof priorities)[number]
export type Actor = {
  id: string
  org_id: string
  organization: string
  name: string
  role: Role
  email: string
  csrf: string
}
export type Member = {
  id: string
  name: string
  role: Role
  email: string
  active: number
  version: number
}
export type Persona = { key: string; name: string; role: Role; organization: string }
export type Session = { actor: Actor | null; choices: Persona[] }
export type Ticket = {
  id: string
  ticket_no: number
  title: string
  description: string
  status: Status
  priority: Priority
  requester_id: string
  requester: string
  assignee_id: string | null
  assignee: string | null
  created_at: number
  updated_at: number
  version: number
}
export type Message = {
  id: string
  author_id: string
  author: string
  role: Role
  internal: number
  body: string
  created_at: number
}
export type Attachment = {
  id: string
  filename: string
  content_type: string
  size: number
  created_at: number
  author: string
}
export type Detail = { ticket: Ticket; messages: Message[]; attachments: Attachment[] }
export type Metrics = {
  all: number
  unassigned: number
  urgent: number
  mine: number
  byStatus: Record<Status, number>
}
export type MailItem = { event_id: string; subject: string; delivered_at: number; ticket_id: string }
export type Audit = {
  id: string
  actor: string
  action: string
  ticket_no: number | null
  state: string | null
  created_at: number
  attempts: number | null
}
export type Template = { id: string; label: string; body: string }

export const statusName: Record<Status, string> = {
  open: 'Open',
  working: 'In progress',
  resolved: 'Resolved',
  closed: 'Closed',
}
export const priorityName: Record<Priority, string> = {
  low: 'Low',
  normal: 'Normal',
  high: 'High',
  urgent: 'Urgent',
}
export const roleName: Record<Role, string> = { admin: 'Admin', agent: 'Agent', customer: 'Customer' }
export const maxUpload = 1024 * 1024

export function allowedChanges(status: Status, role: Role): Status[] {
  if (role === 'customer') return []
  if (status === 'closed') return role === 'admin' ? ['open'] : []
  if (status === 'resolved') return ['open', 'closed']
  return status === 'open' ? ['working', 'resolved'] : ['open', 'resolved']
}
