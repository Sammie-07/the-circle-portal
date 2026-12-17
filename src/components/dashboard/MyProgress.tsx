'use client'

import { useEffect, useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { SURVEY_QUESTIONS, SURVEY_QUESTION_BY_KEY, isSurveyComplete, type SurveyAnswers } from '@/lib/survey-questions'
import { indicatorFor } from '@/lib/survey'
import { QuestionInput } from './SurveyGate'

export interface MyCheckIn {
  periodMonth: string // YYYY-MM-01
  answers: SurveyAnswers
  completedAt: string | null
  editedAt: string | null
}

const GREEN = '#5bbd68'
const RED = '#ff8080'

const HEADLINE_KEYS = ['total_income', 'closings', 'credit_score', 'total_debt'] as const
const HEADLINE_LABELS: Record<(typeof HEADLINE_KEYS)[number], string> = {
  total_income: 'Income last month',
  closings: 'Closings last month',
  credit_score: 'Credit score',
  total_debt: 'Total debt',
}

function monthLabel(iso: string, short = false): string {
  return new Date(iso + 'T12:00:00').toLocaleDateString('en-US', { month: short ? 'short' : 'long', year: 'numeric' })
}

function dayLabel(iso: string | null): string | null {
  if (!iso) return null
  return new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'America/New_York' })
}

function fmtValue(key: string, v: unknown): string {
  const q = SURVEY_QUESTION_BY_KEY[key]
  if (v === null || v === undefined || v === '') return '—'
  if (q?.type === 'boolean') return v === true || v === 'true' || v === 'yes' ? 'Yes' : 'No'
  if (q?.type === 'currency') {
    const n = typeof v === 'number' ? v : Number(String(v).replace(/[$,\s]/g, ''))
    return Number.isFinite(n) ? `$${Math.round(n).toLocaleString('en-US')}` : String(v)
  }
  if (typeof v === 'number') return v.toLocaleString('en-US')
  return String(v)
}

function Arrow({ k, cur, prev }: { k: string; cur: unknown; prev: unknown }) {
  const ind = indicatorFor(k, cur, prev)
  if (ind.trend !== 'up' && ind.trend !== 'down') return null
  const color = ind.good === true ? GREEN : ind.good === false ? RED : 'var(--text-3)'
  return (
    <span style={{ color }} className="text-[11px] ml-1.5 whitespace-nowrap">
      {ind.trend === 'up' ? '▲' : '▼'} {ind.deltaLabel}
    </span>
  )
}

export default function MyProgress({ checkIns, canEdit }: { checkIns: MyCheckIn[]; canEdit: boolean }) {
  // checkIns arrive oldest → newest.
  const latest = checkIns[checkIns.length - 1]
  const previous = checkIns.length > 1 ? checkIns[checkIns.length - 2] : null
  const [openMonth, setOpenMonth] = useState<string | null>(latest?.periodMonth ?? null)
  const [editing, setEditing] = useState<MyCheckIn | null>(null)

  const tableQuestions = useMemo(() => SURVEY_QUESTIONS.filter((q) => q.type !== 'longtext'), [])
  const newestFirst = useMemo(() => [...checkIns].reverse(), [checkIns])

  return (
    <div className="space-y-10">
      {/* Headline numbers from the latest check-in */}
      <section>
        <p className="text-[var(--text-3)] text-xs mb-3">
          Latest check-in: <span className="text-[var(--text)]">{monthLabel(latest.periodMonth)}</span>
          {previous ? <> · compared with {monthLabel(previous.periodMonth)}</> : null}
        </p>
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {HEADLINE_KEYS.map((k) => (
            <div key={k} className="bg-[var(--surface)] border border-[var(--border-color)] rounded-[14px] p-4">
              <p className="text-[var(--text-3)] text-[11px] uppercase tracking-wider mb-2">{HEADLINE_LABELS[k]}</p>
              <p className="text-[var(--text)] font-serif text-2xl">{fmtValue(k, latest.answers[k])}</p>
              {previous ? (
                <p className="text-[var(--text-3)] text-[11px] mt-1">
                  was {fmtValue(k, previous.answers[k])}
                  <Arrow k={k} cur={latest.answers[k]} prev={previous.answers[k]} />
                </p>
              ) : null}
            </div>
          ))}
        </div>
      </section>

      {/* Month-by-month numbers (oldest → newest so the trend reads left to right) */}
      <section>
        <h2 className="text-[var(--text)] font-serif text-xl mb-1">Month by month</h2>
        <p className="text-[var(--text-3)] text-xs mb-4">
          <span style={{ color: GREEN }}>▲▼ green</span> is progress, <span style={{ color: RED }}>red</span> is a step back, compared with the month before.
        </p>
        <div className="overflow-x-auto rounded-[14px] border border-[var(--border-color)] bg-[var(--surface)]">
          <table className="w-full text-sm" style={{ minWidth: 160 + checkIns.length * 120 }}>
            <thead>
              <tr className="border-b border-[var(--border-color)]">
                <th className="text-left font-normal text-[var(--text-3)] text-xs px-3 sm:px-4 py-3 sticky left-0 z-[1] bg-[var(--surface)] w-[150px] min-w-[150px] sm:w-[340px] sm:min-w-[220px]">Question</th>
                {checkIns.map((c) => (
                  <th key={c.periodMonth} className="text-right font-normal text-[var(--text-2)] text-xs px-4 py-3 whitespace-nowrap">
                    {monthLabel(c.periodMonth, true)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {tableQuestions.map((q) => (
                <tr key={q.key} className="border-b border-[var(--border-color)] last:border-b-0">
                  <td className="px-3 sm:px-4 py-2.5 text-[var(--text-2)] text-[12px] sm:text-[12.5px] leading-snug sticky left-0 z-[1] bg-[var(--surface)] border-r border-[var(--border-color)] sm:border-r-0">{q.label}</td>
                  {checkIns.map((c, i) => (
                    <td key={c.periodMonth} className="px-4 py-2.5 text-right text-[var(--text)] whitespace-nowrap">
                      {fmtValue(q.key, c.answers[q.key])}
                      {i > 0 ? <Arrow k={q.key} cur={c.answers[q.key]} prev={checkIns[i - 1].answers[q.key]} /> : null}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Every submitted check-in, newest first, with all answers and Edit */}
      <section>
        <h2 className="text-[var(--text)] font-serif text-xl mb-4">Your check-ins</h2>
        <div className="space-y-3">
          {newestFirst.map((c) => {
            const isOpen = openMonth === c.periodMonth
            const submitted = dayLabel(c.completedAt)
            const edited = dayLabel(c.editedAt)
            return (
              <div key={c.periodMonth} className="rounded-[14px] border border-[var(--border-color)] bg-[var(--surface)]">
                <div className="flex items-center gap-3 px-5 py-4">
                  <button
                    type="button"
                    onClick={() => setOpenMonth(isOpen ? null : c.periodMonth)}
                    aria-expanded={isOpen}
                    className="flex-1 min-w-0 text-left"
                  >
                    <p className="text-[var(--text)] font-serif text-lg">{monthLabel(c.periodMonth)}</p>
                    <p className="text-[var(--text-3)] text-xs mt-0.5">
                      {submitted ? `Submitted ${submitted}` : 'Submitted'}
                      {edited ? ` · Edited ${edited}` : ''}
                      <span className="ml-2 text-[var(--gold-text)]">{isOpen ? 'Hide answers ▴' : 'View answers ▾'}</span>
                    </p>
                  </button>
                  {canEdit && (
                    <button
                      type="button"
                      onClick={() => setEditing(c)}
                      className="flex-none text-xs border border-[var(--border-color)] text-[var(--text-2)] px-3.5 py-1.5 rounded-full hover:border-[var(--gold)] hover:text-[var(--text)] transition-colors"
                    >
                      Edit answers
                    </button>
                  )}
                </div>
                {isOpen && <AnswerList answers={c.answers} />}
              </div>
            )
          })}
        </div>
      </section>

      {editing && <EditCheckIn checkIn={editing} onClose={() => setEditing(null)} />}
    </div>
  )
}

function AnswerList({ answers }: { answers: SurveyAnswers }) {
  return (
    <div className="px-5 pb-5 border-t border-[var(--border-color)]">
      {SURVEY_QUESTIONS.map((q) => (
        <div key={q.key}>
          {q.section ? (
            <p className="text-[var(--gold-text)] text-[10px] tracking-[0.16em] uppercase mt-5 mb-2">{q.section}</p>
          ) : null}
          <div className={q.type === 'longtext' ? 'py-2' : 'flex items-baseline justify-between gap-4 py-1.5'}>
            <p className="text-[var(--text-2)] text-[13px] leading-snug">{q.label}</p>
            <p className={`text-[var(--text)] text-[13.5px] ${q.type === 'longtext' ? 'mt-1 whitespace-pre-wrap leading-relaxed' : 'text-right whitespace-nowrap'}`}>
              {fmtValue(q.key, answers[q.key])}
            </p>
          </div>
        </div>
      ))}
    </div>
  )
}

function EditCheckIn({ checkIn, onClose }: { checkIn: MyCheckIn; onClose: () => void }) {
  const router = useRouter()
  const [answers, setAnswers] = useState<SurveyAnswers>(checkIn.answers)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // Lock the page behind the editor; Escape closes it (unless mid-save).
  useEffect(() => {
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape' && !saving) onClose() }
    window.addEventListener('keydown', onKey)
    return () => {
      document.body.style.overflow = prev
      window.removeEventListener('keydown', onKey)
    }
  }, [onClose, saving])

  const complete = isSurveyComplete(answers)

  function focusNext(key: string) {
    const i = SURVEY_QUESTIONS.findIndex((q) => q.key === key)
    const next = SURVEY_QUESTIONS[i + 1]
    if (next) document.querySelector<HTMLElement>(`[data-survey-q="${next.key}"]`)?.focus()
  }

  async function save() {
    if (!complete || saving) return
    setSaving(true)
    setError(null)
    try {
      const res = await fetch('/api/surveys/me', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ edit: true, periodMonth: checkIn.periodMonth, answers }),
      })
      // A signed-out session gets redirected to the login page (200 HTML), so
      // only treat it as saved when the API itself says ok.
      const d = (await res.json().catch(() => null)) as { ok?: boolean; error?: string } | null
      if (!res.ok || !d?.ok) {
        setError(d?.error ?? 'Could not save. Your session may have expired: refresh the page, sign in, and try again.')
        return
      }
      router.refresh()
      onClose()
    } catch {
      setError('Network error. Please try again.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Edit ${monthLabel(checkIn.periodMonth)} check-in`}
      className="fixed inset-0 z-[1000] overflow-y-auto overscroll-contain px-3 py-4"
      style={{ background: 'rgba(8,8,8,0.92)' }}
    >
      <div className="relative max-w-[640px] mx-auto rounded-[14px] border border-[var(--border-color)] bg-[var(--surface)]">
        <div className="px-6 pt-6 pb-4 border-b border-[var(--border-color)]">
          <p className="text-[var(--gold-text)] text-[11px] tracking-[0.1em] uppercase mb-1.5">{monthLabel(checkIn.periodMonth)} · Edit check-in</p>
          <h2 className="text-[var(--text)] font-serif text-2xl">Fix your answers</h2>
          <p className="text-[var(--text-2)] text-[13px] mt-1.5">Change anything that was off, then save. Your original submitted date stays the same.</p>
        </div>

        <div className="px-6 py-5">
          {SURVEY_QUESTIONS.map((q, i) => (
            <div key={q.key}>
              {q.section ? (
                <p className={`text-[var(--gold-text)] text-[11px] tracking-[0.14em] uppercase pb-2 mb-4 border-b border-[var(--border-color)] ${i === 0 ? '' : 'mt-7'}`}>{q.section}</p>
              ) : null}
              <div className="mb-5">
                <label className="block text-[var(--text)] text-sm leading-normal mb-2">
                  <span className="text-[var(--gold)] mr-1.5">{i + 1}.</span>
                  {q.label}
                  {q.optional ? <span className="text-[var(--text-3)]"> (optional)</span> : null}
                </label>
                <QuestionInput
                  q={q}
                  value={answers[q.key] ?? null}
                  onChange={(v) => { setError(null); setAnswers((a) => ({ ...a, [q.key]: v })) }}
                  onNext={() => focusNext(q.key)}
                />
                {q.hint ? <p className="text-[var(--text-3)] text-xs mt-1.5">{q.hint}</p> : null}
              </div>
            </div>
          ))}
        </div>

        <div className="sticky bottom-[-16px] px-6 pt-4 pb-6 border-t border-[var(--border-color)] bg-[var(--surface)] rounded-b-[14px]">
          {error ? <p className="text-[13px] text-[#ff8080] mb-3">{error}</p> : null}
          {!complete ? <p className="text-[12px] text-amber-400 mb-3">Every question needs an answer before you can save.</p> : null}
          <div className="flex gap-3">
            <button
              type="button"
              onClick={onClose}
              disabled={saving}
              className="flex-1 py-3 rounded-lg border border-[var(--border-color)] text-[var(--text-2)] text-sm hover:text-[var(--text)] disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={save}
              disabled={!complete || saving}
              className="flex-[2] py-3 rounded-lg text-sm font-semibold transition-colors disabled:cursor-not-allowed"
              style={{ background: complete ? 'var(--gold)' : 'var(--border-color)', color: complete ? '#090909' : 'var(--text-3)' }}
            >
              {saving ? 'Saving…' : 'Save changes'}
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
