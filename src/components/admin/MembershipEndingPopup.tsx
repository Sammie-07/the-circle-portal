'use client'

import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { fmtFullDate, RENEWAL_LABELS, type RenewalStatus } from '@/lib/membership'

interface EndingMember {
  memberId: string
  name: string
  phone: string | null
  email: string | null
  start: string | null
  end: string
  daysLeft: number
  renewalStatus: RenewalStatus | null
}

const SNOOZE_KEY = 'circle:membership-ending-snooze'

function todayETClient(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York' }).format(new Date())
}

function smsHref(phone: string, firstName: string, end: string): string {
  const digits = phone.replace(/[^\d+]/g, '')
  const body = `Hi ${firstName}! Your Circle membership wraps up on ${fmtFullDate(end)}. I'd love to hear how it's been and chat about renewing for next year. When's a good time?`
  return `sms:${digits}?&body=${encodeURIComponent(body)}`
}

// Popup for Adri (the membership-ending email recipients; other staff can open
// it from the bell). Never shown to members. Lists members in the final month before their end date that nobody has
// reached out to yet. Marking Texted / Renewing / Not renewing clears them (saved
// per end date on member_billing); "Remind me tomorrow" hides it for the day.
export default function MembershipEndingPopup() {
  const [members, setMembers] = useState<EndingMember[]>([])
  const [open, setOpen] = useState(false)
  // Opened on purpose (from the bell): show everyone in their final month, not only the untouched ones.
  const [showAll, setShowAll] = useState(false)
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(() => {
    fetch('/api/admin/membership-ending')
      .then((r) => (r.ok ? r.json() : { members: [] }))
      .then((d: { members?: EndingMember[]; isRecipient?: boolean }) => {
        const all = d.members ?? []
        setMembers(all)
        const pending = all.filter((m) => !m.renewalStatus)
        let snoozed = false
        try { snoozed = localStorage.getItem(SNOOZE_KEY) === todayETClient() } catch { /* private mode */ }
        // Only Adri (the membership-ending email recipients) gets it automatically.
        if (d.isRecipient && pending.length > 0 && !snoozed) setOpen(true)
      })
      .catch(() => {})
  }, [])

  useEffect(() => {
    load()
    // Let the bell (or anything else) reopen it on demand.
    const reopen = () => { setShowAll(true); setOpen(true); load() }
    window.addEventListener('membership-ending:open', reopen)
    return () => window.removeEventListener('membership-ending:open', reopen)
  }, [load])

  function snooze() {
    try { localStorage.setItem(SNOOZE_KEY, todayETClient()) } catch { /* ignore */ }
    setOpen(false)
    setShowAll(false)
  }

  async function mark(m: EndingMember, status: RenewalStatus) {
    setBusy(m.memberId)
    setError(null)
    try {
      const r = await fetch('/api/admin/membership-ending', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ memberId: m.memberId, status }),
      })
      if (!r.ok) {
        const d = await r.json().catch(() => ({}))
        throw new Error((d as { error?: string }).error ?? 'Could not save')
      }
      const next = members.map((x) => (x.memberId === m.memberId ? { ...x, renewalStatus: status } : x))
      setMembers(next)
      if (!showAll && next.every((x) => x.renewalStatus)) setOpen(false)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save')
    } finally {
      setBusy(null)
    }
  }

  const shown = showAll ? members : members.filter((m) => !m.renewalStatus)
  if (!open) return null

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-labelledby="membership-ending-title">
      <div className="absolute inset-0 bg-black/60" onClick={snooze} />
      <div
        className="relative w-full max-w-[520px] max-h-[85vh] overflow-auto rounded-[16px] border shadow-2xl"
        style={{ background: 'var(--surface)', borderColor: 'var(--border-color)' }}
      >
        <div className="px-5 pt-5 pb-3 border-b border-[var(--border-color)]">
          <p className="text-[var(--gold-text)] text-[10px] tracking-[0.24em] uppercase">Membership ending</p>
          <h2 id="membership-ending-title" className="text-[var(--text)] font-serif text-xl mt-1">
            {shown.length === 0
              ? 'Nobody is in their final month'
              : shown.length === 1
                ? `${shown[0].name} ends within a month`
                : `${shown.length} members end within a month`}
          </h2>
          <p className="text-[var(--text-3)] text-[13px] mt-1">
            Text them about wrapping up and whether they&apos;ll renew for next year, then mark what happened.
          </p>
        </div>

        <ul>
          {shown.map((m) => {
            const first = m.name.split(' ')[0]
            return (
              <li key={m.memberId} className="px-5 py-4 border-b border-[var(--border-color)] last:border-b-0">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <Link href={`/admin/member/${m.memberId}#payments`} onClick={() => setOpen(false)} className="text-[var(--text)] text-[15px] hover:text-[var(--gold)]">
                      {m.name}
                    </Link>
                    <p className="text-[var(--text-2)] text-[13px] mt-0.5">
                      Ends {fmtFullDate(m.end)} <span className="text-amber-400">· {m.daysLeft} day{m.daysLeft === 1 ? '' : 's'} left</span>
                    </p>
                    <p className="text-[var(--text-3)] text-[12px] mt-0.5">
                      {m.phone ?? 'No phone on file'}{m.email ? ` · ${m.email}` : ''}
                    </p>
                  </div>
                  {m.phone && (
                    <a
                      href={smsHref(m.phone, first, m.end)}
                      className="flex-none rounded-full bg-[var(--gold)] text-[#0B0B0B] text-xs font-medium px-3.5 py-1.5 hover:brightness-110"
                    >
                      Text {first}
                    </a>
                  )}
                </div>
                <div className="flex flex-wrap gap-2 mt-3">
                  {(['texted', 'renewing', 'not_renewing'] as RenewalStatus[]).map((s) => (
                    <button
                      key={s}
                      type="button"
                      disabled={busy === m.memberId}
                      onClick={() => mark(m, s)}
                      aria-pressed={m.renewalStatus === s}
                      className={`text-xs border px-3 py-1.5 rounded-full transition-colors disabled:opacity-50 ${
                        m.renewalStatus === s
                          ? 'border-[var(--gold)] bg-[var(--gold-soft)] text-[var(--gold-text)]'
                          : 'border-[var(--border-color)] text-[var(--text-2)] hover:border-[var(--gold)] hover:text-[var(--text)]'
                      }`}
                    >
                      {s === 'texted' ? 'Texted them' : RENEWAL_LABELS[s]}
                    </button>
                  ))}
                </div>
              </li>
            )
          })}
        </ul>

        {error && <p className="px-5 pb-2 text-[12px] text-[#ff8080]">{error}</p>}

        <div className="px-5 py-3 border-t border-[var(--border-color)] flex justify-end">
          <button type="button" onClick={snooze} className="text-xs text-[var(--text-3)] hover:text-[var(--text)]">
            {shown.some((m) => !m.renewalStatus) ? 'Remind me tomorrow' : 'Close'}
          </button>
        </div>
      </div>
    </div>
  )
}
