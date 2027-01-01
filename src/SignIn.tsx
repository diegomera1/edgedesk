import { useMutation } from '@tanstack/react-query'
import { ArrowRight, Check, ShieldCheck } from 'lucide-react'
import { useState } from 'react'
import { type Persona, roleName } from '../shared/domain'
import { api } from './http'
import { Avatar, Brand, ErrorLine } from './ui'

function Artwork() {
  return (
    <svg viewBox="0 0 540 360" className="art" fill="none" aria-hidden="true">
      <defs>
        <linearGradient id="paper" x1="0" x2=".8" y1="0" y2="1">
          <stop stopColor="#fff" />
          <stop offset="1" stopColor="#e8e5ff" />
        </linearGradient>
        <linearGradient id="side" x1="0" x2="1">
          <stop stopColor="#7363dd" />
          <stop offset="1" stopColor="#5343c7" />
        </linearGradient>
        <pattern id="lines" width="58" height="32" patternUnits="userSpaceOnUse">
          <path d="M-1 17 30 0l29 16-29 16z" stroke="#7564cb" strokeWidth=".55" opacity=".3" />
        </pattern>
      </defs>
      <path d="M0 153 276 6l264 145v73L272 359 0 220z" fill="url(#lines)" />
      <path d="m86 247 159-87 199 94-166 86z" fill="#423690" opacity=".15" />
      <g strokeLinejoin="round" strokeWidth="2.5" stroke="#3d2f99">
        <path d="m113 208 169-90 155 84v32l-167 90-157-84z" fill="url(#side)" />
        <path d="m113 208 169-90 155 84-166 91z" fill="#a296fc" />
        <path d="M271 293v30" />
        <path d="m117 168 162-87 146 78v17l-160 87-148-79z" fill="#a296fc" />
        <path d="m117 168 162-87 146 78-160 87z" fill="#d5d0ff" />
        <path d="m110 128 162-87 147 78v11l-161 88-148-79z" fill="#c0b6ff" />
        <path d="m110 128 162-87 147 78-160 88z" fill="url(#paper)" />
        <path d="m164 124 46-25 23 13-46 25z" fill="#ffb88f" />
        <path
          d="m204 144 94-51m-72 63 73-40m-51 52 94-51"
          stroke="#8c7be5"
          strokeWidth="7"
          strokeLinecap="round"
        />
        <path d="M343 35q44-23 55 18t-38 56l-14 19-3-16q-19-2-23-28t23-49Z" fill="#a8f0d4" />
        <path d="m342 73 10 8 22-30" strokeWidth="6" strokeLinecap="round" />
        <path
          d="m91 73-11-16m31 10 1-24m-39 49-21-7m396 214 16 11m-23-32 20-3"
          strokeLinecap="round"
          strokeWidth="4"
        />
      </g>
    </svg>
  )
}

export function SignIn({ choices }: { choices: Persona[] }) {
  const [org, setOrg] = useState(choices[0]?.organization ?? '')
  const auth = useMutation({
    mutationFn: async (identity: string) => {
      const r = await api<{ location: string }>('auth/start', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ identity }),
      })
      const dest = new URL(r.location, location.origin)
      if (dest.origin !== location.origin || dest.pathname !== '/api/identity/authorize')
        throw Error('Invalid sign-in destination')
      location.assign(dest.href)
    },
  })
  return (
    <main className="sign-in">
      <div className="pitch">
        <Brand />
        <div>
          <small>SUPPORT WORKSPACE</small>
          <h1>
            One inbox.
            <br />A team behind
            <br />
            every reply.
          </h1>
          <p>
            Follow a ticket from the first question to its resolution. Try each side of the conversation.
          </p>
        </div>
        <Artwork />
      </div>
      <section className="choose">
        <div>
          <div className="kicker">
            <ShieldCheck size={16} /> Local demo
          </div>
          <h2>Choose your workspace</h2>
          <p>Use a sample account to explore team permissions.</p>
          <div className="org-choices">
            {Array.from(new Set(choices.map((c) => c.organization))).map((o) => (
              <button type="button" key={o} aria-pressed={o === org} onClick={() => setOrg(o)}>
                {o === org && <Check size={15} />}
                {o}
              </button>
            ))}
          </div>
          <div className="persona-list">
            {choices
              .filter((c) => c.organization === org)
              .map((person) => (
                <button
                  type="button"
                  disabled={auth.isPending}
                  onClick={() => auth.mutate(person.key)}
                  key={person.key}
                >
                  <Avatar name={person.name} />
                  <span>
                    <b>{person.name}</b>
                    <small>{roleName[person.role]}</small>
                  </span>
                  <ArrowRight size={19} />
                </button>
              ))}
          </div>
          <ErrorLine error={auth.error} />
          <p className="footnote">Fictional data · No external email delivery</p>
        </div>
      </section>
    </main>
  )
}
