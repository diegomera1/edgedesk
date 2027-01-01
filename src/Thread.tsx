import { useMutation, useQuery } from '@tanstack/react-query'
import {
  ArrowLeft,
  ChevronDown,
  CornerUpLeft,
  Download,
  FileText,
  LockKeyhole,
  MessageCircle,
  Paperclip,
  Send,
  Sparkles,
  StickyNote,
} from 'lucide-react'
import type { FormEvent } from 'react'
import { createContext, useContext, useEffect, useRef, useState } from 'react'
import type { Actor, Detail, Member, Priority, Status, Template, Ticket } from '../shared/domain'
import { allowedChanges, maxUpload, priorities, priorityName, statusName } from '../shared/domain'
import { api, change, refresh, when } from './http'
import { Avatar, Blank, ErrorLine, PriorityMark, StatusSign } from './ui'

function Controls({ ticket, actor, members }: { ticket: Ticket; actor: Actor; members: Member[] }) {
  const staff = actor.role !== 'customer'
  const patch = useMutation({
    mutationFn: (fields: { status?: Status; priority?: Priority; assignee_id?: string | null }) =>
      change(actor, `tickets/${ticket.id}`, { version: ticket.version, ...fields }, 'PATCH'),
    onSuccess: refresh,
    onError: refresh,
  })
  const states = allowedChanges(ticket.status, actor.role)
  const locked = ticket.status === 'closed'
  const canAssign = actor.role === 'admin' || (actor.role === 'agent' && !ticket.assignee_id)
  return (
    <>
      <fieldset className="properties" aria-label="Ticket properties">
        <div>
          <small>Status</small>
          <div className="select-display">
            <StatusSign status={ticket.status} />
            {staff && states.length > 0 && (
              <>
                <ChevronDown size={13} />
                <select
                  disabled={patch.isPending}
                  value={ticket.status}
                  aria-label="Change status"
                  onChange={(e) => patch.mutate({ status: e.target.value as Status })}
                >
                  {[ticket.status, ...states].map((s) => (
                    <option key={s} value={s}>
                      {statusName[s]}
                    </option>
                  ))}
                </select>
              </>
            )}
          </div>
        </div>
        <div>
          <small>Priority</small>
          <div className="select-display">
            <PriorityMark value={ticket.priority} />
            {staff && !locked && (
              <>
                <ChevronDown size={13} />
                <select
                  value={ticket.priority}
                  disabled={patch.isPending}
                  aria-label="Change priority"
                  onChange={(e) => patch.mutate({ priority: e.target.value as Priority })}
                >
                  {priorities.map((p) => (
                    <option key={p} value={p}>
                      {priorityName[p]}
                    </option>
                  ))}
                </select>
              </>
            )}
          </div>
        </div>
        <div>
          <small>Assigned to</small>
          <div className="select-display">
            {ticket.assignee && <Avatar sm name={ticket.assignee} />}
            {ticket.assignee ?? 'Unassigned'}
            {canAssign && !locked && (
              <>
                <ChevronDown size={13} />
                <select
                  aria-label="Assign ticket"
                  disabled={patch.isPending}
                  value={ticket.assignee_id ?? ''}
                  onChange={(e) => patch.mutate({ assignee_id: e.target.value || null })}
                >
                  <option value="">Unassigned</option>
                  {members
                    .filter(
                      (m) =>
                        m.active &&
                        m.role !== 'customer' &&
                        (actor.role === 'admin' || m.id === actor.id),
                    )
                    .map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.name}
                      </option>
                    ))}
                </select>
              </>
            )}
          </div>
        </div>
      </fieldset>
      <ErrorLine error={patch.error} />
    </>
  )
}

// Memory belongs to the current authenticated Desk. Nothing is persisted
// to the browser or reused by a different operator or after sign-out.
const freshDraft = () => ({ text: '', key: crypto.randomUUID() })
export type Draft = ReturnType<typeof freshDraft>
export const DraftContext = createContext<Map<string, Draft> | null>(null)

function Composer({ actor, ticket, after }: { actor: Actor; ticket: Ticket; after: () => void }) {
  const [internal, setInternal] = useState(false)
  const store = useContext(DraftContext)
  const draftKey = ticket.id + (internal ? ':note' : ':reply')
  const [draft, setDraft] = useState(() => store?.get(`${ticket.id}:reply`) ?? freshDraft())
  const text = draft.text
  const [templates, setTemplates] = useState(false)
  const [saved, setSaved] = useState('')
  const [fileError, setFileError] = useState('')
  const box = useRef<HTMLTextAreaElement>(null)
  const upload = useRef<HTMLInputElement>(null)
  const endpoint = `tickets/${ticket.id}`
  const staff = actor.role !== 'customer'
  const suggestions = useQuery({
    queryKey: ['templates', actor.id],
    queryFn: () => api<{ templates: Template[] }>('templates'),
    enabled: templates && staff,
  })
  const post = useMutation({
    mutationFn: (entry: Draft) =>
      change(actor, `${endpoint}/messages`, { body: entry.text.trim(), internal }, 'POST', entry.key),
    onSuccess: async (_, sent) => {
      if (store?.get(draftKey)?.key === sent.key) store.delete(draftKey)
      setDraft(freshDraft())
      setTemplates(false)
      setSaved(internal ? 'Private note saved' : 'Reply sent')
      await refresh()
      after()
    },
  })
  const files = useMutation({
    mutationFn: (file: File) =>
      api(`${endpoint}/files`, {
        method: 'POST',
        body: file,
        headers: {
          'Content-Type': file.type || 'application/octet-stream',
          'X-Filename': encodeURIComponent(file.name),
          'X-CSRF-Token': actor.csrf,
        },
      }),
    onSuccess: async () => {
      setSaved('Attachment saved')
      await refresh()
      after()
    },
  })
  function edit(value: string) {
    if (text === value) return
    const next = { key: crypto.randomUUID(), text: value }
    if (value) store?.set(draftKey, next)
    else store?.delete(draftKey)
    setDraft(next)
    setSaved('')
  }
  function switchMode(next: boolean) {
    if (internal === next) return
    setInternal(next)
    setDraft(store?.get(ticket.id + (next ? ':note' : ':reply')) ?? freshDraft())
    setTemplates(false)
    setSaved('')
    post.reset()
    box.current?.focus()
  }
  function submit(e: FormEvent) {
    e.preventDefault()
    if (text.trim() && !post.isPending) post.mutate(draft)
  }
  function addFile(file: File | undefined) {
    if (!file) return
    setFileError('')
    files.reset()
    setSaved('')
    if (!file.size || file.size > maxUpload)
      setFileError('Maximum size is 1 MiB. The file cannot be empty.')
    else if (!['image/png', 'image/jpeg', 'text/plain'].includes(file.type))
      setFileError('Choose a TXT, PNG or JPG file.')
    else files.mutate(file)
    if (upload.current) upload.current.value = ''
  }
  if (ticket.status === 'closed')
    return (
      <div className="locked">
        <LockKeyhole size={15} />
        Closed · Only an administrator can reopen this ticket.
      </div>
    )
  return (
    <form className={`composer${internal ? ' noting' : ''}`} onSubmit={submit}>
      <div className="compose-tabs">
        <button
          type="button"
          disabled={post.isPending}
          aria-pressed={!internal}
          onClick={() => switchMode(false)}
        >
          <CornerUpLeft />
          Reply
        </button>
        {staff && (
          <button
            type="button"
            disabled={post.isPending}
            aria-pressed={internal}
            onClick={() => switchMode(true)}
          >
            <StickyNote />
            Internal note
          </button>
        )}
        {saved && (
          <span className="ack" role="status">
            {saved}
          </span>
        )}
      </div>
      <textarea
        ref={box}
        maxLength={8000}
        disabled={post.isPending}
        aria-label={internal ? 'Internal note' : 'Reply text'}
        placeholder={internal ? 'Only staff can read this note…' : 'Write a reply…'}
        value={text}
        onChange={(e) => edit(e.target.value)}
      />
      {templates && staff && !internal && (
        <div className="templates">
          <strong>Saved replies</strong>
          <ErrorLine error={suggestions.error} />
          {suggestions.data?.templates.map((m) => (
            <button
              type="button"
              key={m.id}
              onClick={() => {
                edit(m.body)
                setTemplates(false)
                box.current?.focus()
              }}
            >
              {m.label}
              <span>{m.body}</span>
            </button>
          ))}
        </div>
      )}
      <ErrorLine error={post.error || files.error || (fileError ? Error(fileError) : null)} />
      <div className="composer-actions">
        {internal ? (
          <small className="secure">
            <LockKeyhole size={14} />
            Staff only
          </small>
        ) : (
          <>
            <input
              hidden
              type="file"
              ref={upload}
              aria-label="Attachment"
              accept="text/plain,image/png,image/jpeg"
              onChange={(e) => addFile(e.target.files?.[0])}
            />
            <button
              type="button"
              className="icon"
              aria-label="Attach file"
              disabled={files.isPending}
              title="Add a shared attachment (TXT, PNG or JPEG, up to 1 MiB)"
              onClick={() => upload.current?.click()}
            >
              <Paperclip />
            </button>
            {staff && (
              <button
                type="button"
                className="quick"
                disabled={post.isPending}
                aria-expanded={templates}
                onClick={() => setTemplates(!templates)}
              >
                <Sparkles />
                Saved replies
              </button>
            )}
            {files.isPending && <small>Uploading…</small>}
          </>
        )}
        <button className="primary" type="submit" disabled={post.isPending || !text.trim()}>
          {internal ? 'Save note' : 'Send reply'}
          <Send />
        </button>
      </div>
    </form>
  )
}

function Entry({
  name,
  time,
  body,
  privateNote = false,
  category,
}: {
  name: string
  time: number
  body: string
  privateNote?: boolean
  category: string
}) {
  return (
    <article className={`entry${privateNote ? ' private' : ''}`}>
      <Avatar name={name} />
      <div>
        <div className="entry-head">
          <strong>{name}</strong>
          {privateNote ? (
            <span className="secure">
              <LockKeyhole size={12} />
              Internal note
            </span>
          ) : (
            <span>{category}</span>
          )}
          <time dateTime={new Date(time * 1000).toISOString()}>{when(time)}</time>
        </div>
        <p>{body}</p>
      </div>
    </article>
  )
}
export function Thread({
  id,
  actor,
  members,
  back,
}: {
  id: string
  actor: Actor
  members: Member[]
  back: () => void
}) {
  const result = useQuery({
    queryKey: ['ticket', actor.id, id],
    queryFn: ({ signal }) => api<Detail>(`tickets/${id}`, { signal }),
    refetchInterval: 15000,
  })
  const log = useRef<HTMLDivElement>(null)
  const follow = useRef(false)
  const data = result.data
  useEffect(() => {
    if (!data || !follow.current) return
    log.current?.scrollTo({ top: log.current.scrollHeight })
    follow.current = false
  }, [data])
  function toLatest() {
    if (log.current) log.current.scrollTop = log.current.scrollHeight
    follow.current = true
  }
  if (result.error)
    return (
      <div className="notice">
        <ErrorLine error={result.error} />
        <button type="button" onClick={back}>
          Back to inbox
        </button>
      </div>
    )
  if (!data) return <Blank label="Opening ticket…" />
  const { ticket, messages, attachments } = data
  return (
    <section className="thread" aria-label={`Ticket ${ticket.ticket_no}`}>
      <header className="subject">
        <div className="reference">
          <button type="button" className="icon phone" onClick={back} aria-label="Back to inbox">
            <ArrowLeft />
          </button>
          <span>#{ticket.ticket_no}</span>
          <span className="conversation-count">
            <MessageCircle size={14} />
            {messages.length + 1} messages
          </span>
        </div>
        <h2>{ticket.title}</h2>
        <Controls actor={actor} ticket={ticket} members={members} />
      </header>
      <div className="thread-log" ref={log}>
        <Entry
          name={ticket.requester}
          time={ticket.created_at}
          body={ticket.description}
          category="Customer"
        />
        {messages.map((m) => (
          <Entry
            key={m.id}
            name={m.author}
            time={m.created_at}
            body={m.body}
            privateNote={!!m.internal}
            category={m.role === 'customer' ? 'Customer' : 'Support'}
          />
        ))}
        {attachments.length > 0 && (
          <div className="files">
            <small>Shared attachments</small>
            {attachments.map((a) => (
              <a key={a.id} href={`/api/tickets/${id}/files/${a.id}`} download={a.filename}>
                <FileText />
                <span>{a.filename}</span>
                <small>{Math.ceil(a.size / 1024)} KB</small>
                <Download />
              </a>
            ))}
          </div>
        )}
      </div>
      <Composer key={id} actor={actor} ticket={ticket} after={toLatest} />
    </section>
  )
}
