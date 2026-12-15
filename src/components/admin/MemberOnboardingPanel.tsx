'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { toast } from '@/lib/toast'
import { ONBOARDING_ITEMS } from '@/lib/membership'

interface Props {
  memberId: string
  onboarding: Record<string, boolean> | null
  focusGoal: string | null
  disc: string | null
  driveFolderUrl: string | null
  notesDocUrl: string | null
}

// Onboarding checklist + member files, carried over from the Active Members sheet.
export default function MemberOnboardingPanel({ memberId, onboarding, focusGoal, disc, driveFolderUrl, notesDocUrl }: Props) {
  const router = useRouter()
  const [checks, setChecks] = useState<Record<string, boolean>>(onboarding ?? {})
  const [goal, setGoal] = useState(focusGoal ?? '')
  const [discVal, setDiscVal] = useState(disc ?? '')
  const [drive, setDrive] = useState(driveFolderUrl ?? '')
  const [notes, setNotes] = useState(notesDocUrl ?? '')
  const [saving, setSaving] = useState(false)

  const done = ONBOARDING_ITEMS.filter((i) => checks[i.key]).length

  async function save() {
    setSaving(true)
    try {
      const res = await fetch(`/api/members/${memberId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          onboarding: checks,
          focus_goal: goal,
          disc: discVal,
          drive_folder_url: drive,
          notes_doc_url: notes,
        }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) { toast(data.error ?? 'Could not save onboarding', 'error'); return }
      router.refresh()
      toast('Onboarding saved')
    } catch {
      toast('Network error — please try again', 'error')
    } finally {
      setSaving(false)
    }
  }

  const inputClass = 'w-full bg-[var(--input-bg)] border border-[var(--border-color)] text-[var(--text)] placeholder-[var(--text-4)] rounded px-3 py-2.5 text-sm focus:outline-none focus:border-[#C9A227]'
  const labelClass = 'block text-xs text-[var(--text-2)] uppercase tracking-wider mb-1.5'

  return (
    <div className="bg-[var(--surface)] border border-[var(--border-color)] rounded-[18px] p-6">
      <div className="flex items-start justify-between mb-5">
        <div>
          <p className="text-[#C9A227] text-xs tracking-[0.2em] uppercase mb-1">Member Details</p>
          <h2 className="text-[var(--text)] font-serif text-xl">Onboarding &amp; files</h2>
        </div>
        <span className="text-[var(--text-3)] text-xs">{done}/{ONBOARDING_ITEMS.length} done</span>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 mb-5">
        {ONBOARDING_ITEMS.map((item) => (
          <label key={item.key} className="flex items-center gap-2 text-sm text-[var(--text-2)] cursor-pointer">
            <input
              type="checkbox"
              checked={!!checks[item.key]}
              onChange={(e) => setChecks((c) => ({ ...c, [item.key]: e.target.checked }))}
              className="accent-[#C9A227]"
            />
            {item.label}
          </label>
        ))}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div className="sm:col-span-2">
          <label className={labelClass}>Focus / goal</label>
          <textarea value={goal} onChange={(e) => setGoal(e.target.value)} rows={2} placeholder="What they want to build in The Circle" className={inputClass + ' resize-none'} />
        </div>
        <div>
          <label className={labelClass}>DISC</label>
          <input value={discVal} onChange={(e) => setDiscVal(e.target.value)} placeholder="e.g. D/I" className={inputClass} />
        </div>
        <div />
        <div>
          <label className={labelClass}>Drive folder</label>
          <input value={drive} onChange={(e) => setDrive(e.target.value)} placeholder="https://drive.google.com/…" className={inputClass} />
          {driveFolderUrl && (
            <a href={driveFolderUrl} target="_blank" rel="noopener noreferrer" className="text-[#C9A227] text-xs hover:underline mt-1 inline-block">Open folder →</a>
          )}
        </div>
        <div>
          <label className={labelClass}>Notes doc</label>
          <input value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="https://docs.google.com/…" className={inputClass} />
          {notesDocUrl && (
            <a href={notesDocUrl} target="_blank" rel="noopener noreferrer" className="text-[#C9A227] text-xs hover:underline mt-1 inline-block">Open notes →</a>
          )}
        </div>
      </div>

      <div className="flex justify-end mt-4">
        <button
          onClick={save}
          disabled={saving}
          className="bg-[#C9A227] text-[#090909] text-sm font-medium px-5 py-2 rounded hover:bg-[#d4ac2d] transition-colors disabled:opacity-40"
        >
          {saving ? 'Saving…' : 'Save'}
        </button>
      </div>
    </div>
  )
}
