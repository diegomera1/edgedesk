import { useMutation, useQuery } from '@tanstack/react-query'
import { ArrowRight, CheckCircle, Mail, Plus, RefreshCw, UserRoundPlus } from 'lucide-react'
import type { FormEvent } from 'react'
import { useRef, useState } from 'react'
import { useNavigate } from 'react-router'
import type { Actor, Audit, MailItem, Member, Metrics, Ticket } from '../shared/domain'
import { priorities, priorityName, roleName } from '../shared/domain'
import { api, change, elapsed, refresh, when } from './http'
import { Avatar, Blank, ErrorLine, Modal } from './ui'

export function NewTicket({
  actor,
  members,
  close,
  customer,
}: {
  actor: Actor
  members: Member[]
  close: () => void
  customer?: string
}) {
  const navigate = useNavigate()
  const key = useRef(crypto.randomUUID())
  const create = useMutation({
    mutationFn: (body: object) =>
      change<{ ticket: Ticket }>(actor, 'tickets', body, 'POST', key.current),
    onSuccess: async ({ ticket }) => {
      await refresh()
      close()
      navigate(`/tickets/${ticket.id}`)
    },
  })
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    create.mutate(Object.fromEntries(new FormData(e.currentTarget)))
  }
  return (
    <Modal title="New ticket" close={close}>
      <form
        className="form"
        onSubmit={submit}
        onChange={() => {
          key.current = crypto.randomUUID()
        }}
      >
        {actor.role !== 'customer' && (
          <label>
            Customer
            <select name="requester_id" required defaultValue={customer ?? ''}>
              <option value="" disabled>
                Select a customer
              </option>
              {members
                .filter((m) => m.active && m.role === 'customer')
                .map((m) => (
                  <option value={m.id} key={m.id}>
                    {m.name} · {m.email}
                  </option>
                ))}
            </select>
          </label>
        )}
        <label>
          Subject
          <input name="title" required maxLength={140} minLength={3} placeholder="Summarize the issue" />
        </label>
        <label>
          Priority
          <select name="priority" defaultValue="normal">
            {priorities.map((s) => (
              <option value={s} key={s}>
                {priorityName[s]}
              </option>
            ))}
          </select>
        </label>
        <label>
          Description
          <textarea
            name="description"
            required
            minLength={3}
            maxLength={8000}
            rows={5}
            placeholder="What happened and what did you expect?"
          />
        </label>
        <small>Local demo · Use fictional records only.</small>
        <ErrorLine error={create.error} />
        <button type="submit" className="primary" disabled={create.isPending}>
          Create ticket
          <ArrowRight />
        </button>
      </form>
    </Modal>
  )
}

function NewCustomer({ actor, close }: { actor: Actor; close: () => void }) {
  const create = useMutation({
    mutationFn: (data: object) => change(actor, 'customers', data),
    onSuccess: async () => {
      await refresh()
      close()
    },
  })
  return (
    <Modal title="Add customer" close={close}>
      <form
        className="form"
        onSubmit={(e) => {
          e.preventDefault()
          create.mutate(Object.fromEntries(new FormData(e.currentTarget)))
        }}
      >
        <label>
          Display name
          <input required name="name" minLength={2} maxLength={80} placeholder="Example customer" />
        </label>
        <label>
          Demo email
          <input
            type="email"
            required
            name="email"
            maxLength={160}
            placeholder="guest@example.invalid"
          />
        </label>
        <small>Use an address ending in .invalid. No email or invitation will be sent.</small>
        <ErrorLine error={create.error} />
        <button type="submit" disabled={create.isPending} className="primary">
          Save customer
        </button>
      </form>
    </Modal>
  )
}

function Permissions({ actor, person, close }: { actor: Actor; person: Member; close: () => void }) {
  const [active, setActive] = useState(!!person.active)
  const [role, setRole] = useState(person.role)
  const save = useMutation({
    mutationFn: () =>
      change(actor, `members/${person.id}`, { active, role, version: person.version }, 'PATCH'),
    onSuccess: async () => {
      await refresh()
      close()
    },
    onError: refresh,
  })
  return (
    <Modal title="Edit access" close={close}>
      <form
        className="form"
        onSubmit={(e) => {
          e.preventDefault()
          save.mutate()
        }}
      >
        <div className="person">
          <Avatar name={person.name} />
          <div>
            <b>{person.name}</b>
            <small>{person.email}</small>
          </div>
        </div>
        <label>
          Role
          <select value={role} onChange={(e) => setRole(e.target.value as Member['role'])}>
            <option value="admin">Admin</option>
            <option value="agent">Agent</option>
          </select>
        </label>
        <label className="check">
          <input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} />
          Access enabled
        </label>
        <small>Disabling access ends existing sessions. Reassign unresolved tickets first.</small>
        <ErrorLine error={save.error} />
        <button
          type="submit"
          className="primary"
          disabled={save.isPending || (Boolean(person.active) === active && person.role === role)}
        >
          Save changes
        </button>
      </form>
    </Modal>
  )
}

export function People({
  customers,
  actor,
  members,
  open,
}: {
  customers: boolean
  actor: Actor
  members: Member[]
  open: (customer: string) => void
}) {
  const [adding, setAdding] = useState(false)
  const [edit, setEdit] = useState<Member>()
  const [search, setSearch] = useState('')
  const list = members.filter(
    (m) =>
      (m.role === 'customer') === customers &&
      [m.name, m.email].join(' ').toLowerCase().includes(search.toLowerCase().trim()),
  )
  return (
    <div className="page">
      <div className="page-head">
        <input
          type="search"
          aria-label="Search people"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Filter by name or email"
        />
        {customers && (
          <button type="button" className="outline" onClick={() => setAdding(true)}>
            <UserRoundPlus />
            Add customer
          </button>
        )}
      </div>
      <div className="sheet">
        {list.map((m) => (
          <div className="line" key={m.id}>
            <div className="person">
              <Avatar name={m.name} />
              <div>
                <b>{m.name}</b>
                <small>{m.email}</small>
              </div>
            </div>
            <span>{m.active ? roleName[m.role] : 'Disabled'}</span>
            {customers ? (
              <button className="text" type="button" onClick={() => open(m.id)}>
                <Plus />
                Ticket
              </button>
            ) : actor.role === 'admin' && m.id !== actor.id ? (
              <button className="outline" type="button" onClick={() => setEdit(m)}>
                Edit access
              </button>
            ) : (
              <small>{m.id === actor.id ? 'You' : ''}</small>
            )}
          </div>
        ))}
        {!list.length && <Blank label="No matching people" />}
      </div>
      {adding && <NewCustomer actor={actor} close={() => setAdding(false)} />}
      {edit && <Permissions person={edit} close={() => setEdit(undefined)} actor={actor} />}
    </div>
  )
}

export function Analytics({ metrics }: { metrics: Metrics }) {
  const series = [
    ['Open', metrics.byStatus.open, 'open'],
    ['In progress', metrics.byStatus.working, 'working'],
    ['Resolved', metrics.byStatus.resolved, 'resolved'],
    ['Closed', metrics.byStatus.closed, 'closed'],
  ] as const
  return (
    <section className="page">
      <h2>Ticket overview</h2>
      <p className="sub">Current records visible to your account, across all statuses.</p>
      <div className="numbers">
        {[
          ['Total tickets', metrics.all],
          ['Urgent', metrics.urgent],
          ['Unassigned', metrics.unassigned],
          ['Assigned to me', metrics.mine],
        ].map(([l, n]) => (
          <div key={l}>
            <small>{l}</small>
            <b>{n}</b>
          </div>
        ))}
      </div>
      <div className="sheet chart">
        <h3>Tickets by status</h3>
        {series.map(([label, count, code]) => (
          <label className={`stat ${code}`} key={code}>
            <span>{label}</span>
            <meter value={count} min={0} max={Math.max(metrics.all, 1)} />
            <b>{count}</b>
          </label>
        ))}
      </div>
    </section>
  )
}

export function Mailbox({ actor }: { actor: Actor }) {
  const go = useNavigate()
  const query = useQuery({
    queryKey: ['inbox', actor.id],
    queryFn: () => api<{ items: MailItem[] }>('inbox'),
    refetchInterval: 5000,
  })
  return (
    <div className="page">
      <h2>Test mailbox</h2>
      <p className="sub">Notifications delivered to your local inbox. No external emails are sent.</p>
      <ErrorLine error={query.error} />
      <div className="sheet">
        {query.data?.items.map((m) => (
          <button
            key={m.event_id}
            type="button"
            className="line mail"
            onClick={() => go(`/tickets/${m.ticket_id}`)}
          >
            <Mail />
            <span>{m.subject}</span>
            <small>{when(m.delivered_at)}</small>
            <ArrowRight />
          </button>
        ))}
        {!query.isPending && !query.data?.items.length && <Blank label="No notifications yet" />}
      </div>
    </div>
  )
}

export function History({ actor }: { actor: Actor }) {
  const q = useQuery({
    queryKey: ['audit', actor.id],
    queryFn: () => api<{ events: Audit[] }>('audit'),
    refetchInterval: 3000,
  })
  const send = useMutation({
    mutationFn: () => change<{ requested: number }>(actor, 'audit/retry', {}),
    onSuccess: refresh,
  })
  return (
    <div className="page">
      <div className="page-head">
        <h2>Workspace activity</h2>
        <button
          type="button"
          disabled={send.isPending}
          className="outline"
          onClick={() => send.mutate()}
        >
          <RefreshCw />
          Retry undelivered
        </button>
      </div>
      <p className="sub">
        Last 100 events. Internal notes and permission changes never generate customer email.
      </p>
      {send.data && <p role="status">{send.data.requested} messages selected for recovery.</p>}
      <ErrorLine error={q.error || send.error} />
      <div className="sheet history">
        {q.data?.events.map((e) => (
          <div className="line" key={e.id}>
            <div>
              <b>{e.action.replace('.', ' ')}</b>
              <small>
                {e.ticket_no ? `#${e.ticket_no} · ` : ''}
                {e.actor}
              </small>
            </div>
            {e.state ? (
              <span className={`delivery ${e.state}`}>
                {e.state === 'delivered' && <CheckCircle size={14} />} {e.state}
              </span>
            ) : (
              <small>Internal</small>
            )}
            <time dateTime={new Date(e.created_at * 1000).toISOString()} title={when(e.created_at)}>
              {elapsed(e.created_at)}
            </time>
          </div>
        ))}
      </div>
    </div>
  )
}
