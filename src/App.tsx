import { useMutation, useQuery } from '@tanstack/react-query'
import type { LucideIcon } from 'lucide-react'
import {
  ChartColumn,
  ChevronDown,
  History as HistoryIcon,
  Inbox,
  LifeBuoy,
  LogOut,
  Mail,
  Menu,
  Plus,
  Search,
  SquareUserRound,
  TicketCheck,
  UserRound,
  UserRoundSearch,
  Users,
  X,
} from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link, Navigate, Route, Routes, useLocation, useNavigate, useParams } from 'react-router'
import {
  type Actor,
  type Member,
  type Metrics,
  roleName,
  type Session,
  statuses,
  statusName,
  type Ticket,
} from '../shared/domain'
import { api, cache, change, elapsed } from './http'
import { SignIn } from './SignIn'
import { type Draft, DraftContext, Thread } from './Thread'
import { Avatar, Blank, Brand, ErrorLine, PriorityMark, StatusSign } from './ui'
import { Analytics, History, Mailbox, NewTicket, People } from './Workspace'

interface Navigation {
  label: string
  link: string
  icon: LucideIcon
  count?: number
}
function menu(actor: Actor, m: Metrics): Navigation[] {
  const list: Navigation[] = [{ label: 'All tickets', link: '/', icon: Inbox, count: m.all }]
  if (actor.role !== 'customer')
    list.push(
      { label: 'Assigned to me', link: '/mine', icon: UserRound, count: m.mine },
      { label: 'Unassigned', link: '/unassigned', icon: UserRoundSearch, count: m.unassigned },
    )
  list.push({ label: 'Resolved', link: '/resolved', icon: TicketCheck, count: m.byStatus.resolved })
  return list
}

function Queue({ actor, members, group }: { actor: Actor; members: Member[]; group: string }) {
  const { ticketId } = useParams()
  const navigate = useNavigate()
  const [term, setTerm] = useState('')
  const [delayed, setDelayed] = useState('')
  const [state, setState] = useState('')
  const [priority, setPriority] = useState(false)
  const [preview, setPreview] = useState<{ key: string; ticket: string }>()
  useEffect(() => {
    const id = setTimeout(() => setDelayed(term.trim()), 220)
    return () => clearTimeout(id)
  }, [term])
  const params = new URLSearchParams()
  if (group === 'mine' || group === 'unassigned') params.set('assigned', group)
  if (group === 'resolved') params.set('status', 'resolved')
  else if (state) params.set('status', state)
  if (delayed) params.set('q', delayed)
  if (priority) params.set('priority', 'urgent')
  const key = params.toString()
  const list = useQuery({
    queryKey: ['list', actor.id, key],
    queryFn: ({ signal }) => api<{ tickets: Ticket[] }>(`tickets?${key}`, { signal }),
    refetchInterval: 18000,
  })
  const tickets = list.data?.tickets ?? []
  // A background refresh may reorder the list. Keep a preview stable while
  // an agent is writing in it, even before they have followed its permalink.
  const first = tickets[0]?.id
  const pinned = preview?.key === key && tickets.some((row) => row.id === preview.ticket)
  const selected = ticketId ?? (pinned ? preview?.ticket : first)
  useEffect(() => {
    if (!ticketId && !pinned && first) setPreview({ key, ticket: first })
  }, [key, ticketId, pinned, first])
  const prefix = group === 'all' ? '' : `/${group}`
  const returnPath = prefix || '/'
  return (
    <div className={`inbox-grid${ticketId ? ' selected' : ''}`}>
      <section className="queue" aria-label="Ticket list">
        <div className="queue-tools">
          <label className="find">
            <Search size={17} />
            <input
              type="search"
              aria-label="Search tickets"
              placeholder="Search tickets…"
              maxLength={100}
              value={term}
              onChange={(e) => {
                setTerm(e.target.value)
                if (ticketId) navigate(returnPath, { replace: true })
              }}
            />
          </label>
          <div className="queue-filters">
            {group !== 'resolved' && (
              <label className="filter-menu">
                <span>{state ? statusName[state as Ticket['status']] : 'All statuses'}</span>
                <ChevronDown size={14} />
                <select
                  aria-label="Filter by status"
                  value={state}
                  onChange={(e) => {
                    setState(e.target.value)
                    navigate(returnPath, { replace: true })
                  }}
                >
                  <option value="">All statuses</option>
                  {statuses.map((s) => (
                    <option key={s} value={s}>
                      {statusName[s]}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <button
              type="button"
              className="urgent-filter"
              aria-pressed={priority}
              onClick={() => {
                setPriority(!priority)
                navigate(returnPath, { replace: true })
              }}
            >
              <span />
              Urgent
            </button>
            <small>
              {tickets.length} {tickets.length === 1 ? 'ticket' : 'tickets'}
            </small>
          </div>
        </div>
        <div className="ticket-list">
          {tickets.map((t) => (
            <Link
              key={t.id}
              to={`${prefix}/tickets/${t.id}`}
              aria-current={selected === t.id ? 'page' : undefined}
            >
              <div className="ticket-meta">
                <Avatar sm name={t.requester} />
                <b>{t.requester}</b>
                <time dateTime={new Date(t.updated_at * 1000).toISOString()}>
                  {elapsed(t.updated_at)}
                </time>
              </div>
              <h3>{t.title}</h3>
              <p>{t.description}</p>
              <div className="ticket-flags">
                <span>#{t.ticket_no}</span>
                <StatusSign status={t.status} />
                <PriorityMark value={t.priority} />
              </div>
            </Link>
          ))}
          {list.isPending && <Blank label="Loading tickets…" />}
          <ErrorLine error={list.error} />
          {list.isSuccess && !tickets.length && <Blank label="No matches. Try another filter." />}
          {tickets.length === 200 && (
            <small className="limit">Showing the latest 200 results. Refine the search.</small>
          )}
        </div>
      </section>
      {selected ? (
        <Thread
          key={selected}
          id={selected}
          actor={actor}
          members={members}
          back={() => navigate(returnPath)}
        />
      ) : (
        <Blank label="Choose a ticket to open its conversation" />
      )}
    </div>
  )
}
function Desk({ actor }: { actor: Actor }) {
  const [modal, setModal] = useState<string | null>(null)
  const [expanded, expand] = useState(false)
  const [drafts] = useState(() => new Map<string, Draft>())
  const location = useLocation()
  const navigate = useNavigate()
  const staff = actor.role !== 'customer'
  const members = useQuery({
    queryKey: ['members', actor.id],
    queryFn: ({ signal }) => api<{ members: Member[] }>('members', { signal }),
    enabled: staff,
  })
  const stats = useQuery({
    queryKey: ['metrics', actor.id],
    queryFn: ({ signal }) => api<Metrics>('metrics', { signal }),
    refetchInterval: 18000,
  })
  const logout = useMutation({
    mutationFn: () => change(actor, 'session', {}, 'DELETE'),
    onSuccess: async () => {
      await cache.cancelQueries()
      cache.clear()
      window.location.replace('/')
    },
  })
  useEffect(() => {
    const handle = (e: KeyboardEvent) => {
      if (e.key === 'Escape') expand(false)
    }
    window.addEventListener('keydown', handle)
    return () => window.removeEventListener('keydown', handle)
  }, [])
  const counters = stats.data ?? {
    all: 0,
    mine: 0,
    urgent: 0,
    unassigned: 0,
    byStatus: { open: 0, working: 0, closed: 0, resolved: 0 },
  }
  const queues = menu(actor, counters)
  const directory: Navigation[] = staff
    ? [
        { label: 'Customers', icon: SquareUserRound, link: '/customers' },
        { label: 'Team', icon: Users, link: '/team' },
        { label: 'Insights', icon: ChartColumn, link: '/insights' },
      ]
    : []
  directory.push({ label: 'Test mailbox', icon: Mail, link: '/mail' })
  if (actor.role === 'admin') directory.push({ label: 'Audit log', icon: HistoryIcon, link: '/audit' })
  const active =
    [...queues, ...directory].find((i) => i.link !== '/' && location.pathname.startsWith(i.link)) ??
    queues[0]
  const roster = members.data?.members ?? []
  function links(list: Navigation[]) {
    return list.map((item) => (
      <Link
        key={item.link}
        to={item.link}
        aria-current={active === item ? 'page' : undefined}
        onClick={() => expand(false)}
      >
        <item.icon size={18} />
        {item.label}
        {item.count !== undefined && <span>{item.count}</span>}
      </Link>
    ))
  }
  function newTicket() {
    expand(false)
    setModal('')
  }
  if (stats.error || members.error)
    return (
      <div className="splash">
        <ErrorLine error={stats.error || members.error} />
        <button type="button" className="outline" onClick={() => window.location.reload()}>
          Reload
        </button>
      </div>
    )
  return (
    <div className="desk">
      <a href="#workspace" className="skip">
        Skip to workspace
      </a>
      {expanded && (
        <button
          type="button"
          className="shade"
          aria-label="Dismiss menu"
          onClick={() => expand(false)}
        />
      )}
      <aside className={expanded ? 'expanded' : ''}>
        <div className="sidebar-top">
          <Brand />
          <button
            type="button"
            aria-label="Close menu"
            onClick={() => expand(false)}
            className="icon narrow"
          >
            <X />
          </button>
        </div>
        <div className="organization">
          <span>{actor.organization.charAt(0)}</span>
          {actor.organization}
        </div>
        <button className="primary create" type="button" onClick={newTicket}>
          <Plus />
          New ticket
        </button>
        <nav aria-label="Workspace">
          <div className="nav-caption">Inbox</div>
          {links(queues)}
          <div className="nav-caption">Workspace</div>
          {links(directory)}
        </nav>
        <div className="bottom">
          <small className="local">
            <LifeBuoy size={15} />
            Local workspace
          </small>
          <div className="person">
            <Avatar name={actor.name} />
            <span>
              <b>{actor.name}</b>
              <small>{roleName[actor.role]}</small>
            </span>
            <button
              type="button"
              aria-label="Sign out"
              title="Switch demo account"
              className="icon"
              disabled={logout.isPending}
              onClick={() => logout.mutate()}
            >
              <LogOut />
            </button>
          </div>
          <ErrorLine error={logout.error} />
        </div>
      </aside>
      <DraftContext.Provider value={drafts}>
        <main id="workspace" inert={expanded}>
          <header className="top">
            <button
              type="button"
              aria-label="Open menu"
              className="icon narrow"
              onClick={() => expand(true)}
            >
              <Menu />
            </button>
            <h1>{active?.label}</h1>
            {active?.count !== undefined && <span className="total">{active.count}</span>}
            <div className="top-right">
              <span className="scope">{actor.organization}</span>
              <button
                type="button"
                className="icon"
                aria-label="Open test mailbox"
                onClick={() => navigate('/mail')}
              >
                <Mail />
              </button>
              <button
                type="button"
                aria-label="Create ticket"
                className="primary narrow"
                onClick={newTicket}
              >
                <Plus />
              </button>
            </div>
          </header>
          <Routes>
            <Route path="/" element={<Queue actor={actor} members={roster} group="all" />} />
            <Route
              path="/tickets/:ticketId"
              element={<Queue actor={actor} members={roster} group="all" />}
            />
            {queues.slice(1).map((i) => (
              <Route
                key={i.link}
                path={`${i.link}/tickets?/:ticketId?`}
                element={<Queue key={i.link} actor={actor} members={roster} group={i.link.slice(1)} />}
              />
            ))}
            {staff && (
              <Route
                path="/customers"
                element={<People actor={actor} members={roster} customers open={(id) => setModal(id)} />}
              />
            )}
            {staff && (
              <Route
                path="/team"
                element={
                  <People actor={actor} members={roster} customers={false} open={(id) => setModal(id)} />
                }
              />
            )}
            {staff && <Route path="/insights" element={<Analytics metrics={counters} />} />}
            <Route path="/mail" element={<Mailbox actor={actor} />} />
            {actor.role === 'admin' && <Route path="/audit" element={<History actor={actor} />} />}
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
          {modal !== null && (
            <NewTicket
              actor={actor}
              members={roster}
              customer={modal || undefined}
              close={() => setModal(null)}
            />
          )}
        </main>
      </DraftContext.Provider>
    </div>
  )
}

export function App() {
  const data = useQuery({
    queryKey: ['session'],
    queryFn: () => api<Session>('session'),
    staleTime: 0,
    refetchInterval: 45000,
  })
  if (data.error)
    return (
      <main className="splash">
        <ErrorLine error={data.error} />
        <button type="button" onClick={() => void data.refetch()}>
          Retry
        </button>
      </main>
    )
  if (!data.data)
    return (
      <main className="splash">
        <Brand />
        <p>Opening workspace…</p>
      </main>
    )
  return data.data.actor ? (
    <Desk key={data.data.actor.id + data.data.actor.role} actor={data.data.actor} />
  ) : (
    <SignIn choices={data.data.choices} />
  )
}
