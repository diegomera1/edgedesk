import { CheckCircle2, Circle, CircleDot, Inbox, LockKeyhole, X } from 'lucide-react'
import type { ReactNode } from 'react'
import { useEffect, useId, useRef } from 'react'
import { type Priority, priorityName, type Status, statusName } from '../shared/domain'

export function Brand() {
  return (
    <div className="brand">
      <img src="/desk.svg" alt="" width="33" height="33" />
      EdgeDesk
    </div>
  )
}
export function ErrorLine({ error }: { error: unknown }) {
  if (!error) return null
  return (
    <div role="alert" className="error">
      {error instanceof Error ? error.message : 'Please retry'}
    </div>
  )
}
export function Blank({ label }: { label: string }) {
  return (
    <div className="blank">
      <Inbox size={26} />
      <span>{label}</span>
    </div>
  )
}
export function Avatar({ name, sm = false }: { name: string; sm?: boolean }) {
  const colors = ['terra', 'mint', 'peach', 'blue', 'lilac']
  return (
    <span
      className={`avatar ${colors[(name.charCodeAt(0) + name.length) % colors.length]}${sm ? ' small' : ''}`}
      aria-hidden="true"
    >
      {name
        .split(' ')
        .slice(0, 2)
        .map((n) => n.charAt(0))
        .join('')
        .toUpperCase()}
    </span>
  )
}
export function StatusSign({ status }: { status: Status }) {
  const Icon = { open: Circle, working: CircleDot, resolved: CheckCircle2, closed: LockKeyhole }[status]
  return (
    <span className={`status ${status}`}>
      <Icon size={13} />
      {statusName[status]}
    </span>
  )
}
export function PriorityMark({ value }: { value: Priority }) {
  return (
    <span className={`priority ${value}`}>
      <i aria-hidden="true">
        <b />
        <b />
        <b />
      </i>
      {priorityName[value]}
    </span>
  )
}
export function Modal({
  title,
  close,
  children,
}: {
  title: string
  close: () => void
  children: ReactNode
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const id = useId()
  useEffect(() => {
    const dialog = ref.current
    dialog?.showModal()
    return () => dialog?.close()
  }, [])
  return (
    <dialog
      ref={ref}
      aria-labelledby={id}
      onCancel={(e) => {
        e.preventDefault()
        close()
      }}
    >
      <header>
        <h2 id={id}>{title}</h2>
        <button type="button" className="icon" onClick={close} aria-label="Close dialog">
          <X />
        </button>
      </header>
      {children}
    </dialog>
  )
}
