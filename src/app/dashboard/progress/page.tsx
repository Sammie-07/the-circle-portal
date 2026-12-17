import { redirect } from 'next/navigation'
import Link from 'next/link'
import { resolvePortalContext } from '@/lib/portalContext'
import MyProgress, { type MyCheckIn } from '@/components/dashboard/MyProgress'
import type { SurveyAnswers } from '@/lib/survey-questions'

export const dynamic = 'force-dynamic'

// Member view of their own monthly progress check-ins: headline numbers, a
// month-by-month table, and every submitted check-in with an Edit button, so
// they never have to guess what they entered last month.
export default async function MyProgressPage() {
  const ctx = await resolvePortalContext()
  if (!ctx.user) redirect('/login')
  if (!ctx.member) redirect('/dashboard')
  const member = ctx.member as { id: string; name: string }

  const { data } = await ctx.db
    .from('survey_responses')
    .select('period_month, answers, status, completed_at, edited_at')
    .eq('member_id', member.id)
    .eq('status', 'complete')
    .order('period_month', { ascending: true })

  const checkIns: MyCheckIn[] = (data ?? []).map((r) => ({
    periodMonth: r.period_month as string,
    answers: (r.answers as SurveyAnswers) ?? {},
    completedAt: (r.completed_at as string | null) ?? null,
    editedAt: (r.edited_at as string | null) ?? null,
  }))

  return (
    <div className="p-4 sm:p-8 max-w-6xl mx-auto tc-rise">
      <div className="mb-8">
        <p className="text-[var(--gold-text)] text-[10px] tracking-[0.28em] uppercase mb-2">Your monthly check-ins</p>
        <h1 className="text-[var(--text)] font-serif text-[38px]">My Progress</h1>
        <p className="text-[var(--text-2)] text-[13.5px] mt-2.5">
          Everything you&apos;ve reported, month by month. Spot a mistake? Open the month and edit it.
        </p>
      </div>

      {checkIns.length === 0 ? (
        <div className="bg-[var(--surface)] border border-[var(--border-color)] rounded-[18px] p-10 text-center">
          <div className="w-14 h-14 rounded-full border border-[var(--gold-line)] bg-[var(--gold-soft)] flex items-center justify-center mx-auto mb-4">
            <span className="text-[var(--gold)] text-2xl">◆</span>
          </div>
          <h2 className="text-[var(--text)] font-serif text-xl mb-2">No check-ins yet</h2>
          <p className="text-[var(--text-3)] text-sm leading-relaxed">
            Your monthly progress check opens at the start of each month.<br />
            Once you submit it, your answers show up here.
          </p>
        </div>
      ) : (
        <MyProgress checkIns={checkIns} canEdit={!ctx.impersonating} />
      )}

      <div className="mt-8">
        <Link href="/dashboard" className="text-xs text-[var(--text-3)] hover:text-[var(--gold)] transition-colors">
          ← Back to dashboard
        </Link>
      </div>
    </div>
  )
}
