import { createClient } from '@supabase/supabase-js'
import { notFound } from 'next/navigation'
import CheckinForm from './CheckinForm'

// Longer lists end with a "See N more" link to the My Homework tab.
const MAX_OPEN_SHOWN = 15

export default async function CheckinPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params

  const supabase = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!
  )

  // Look up the check-in
  const { data: checkin } = await supabase
    .from('weekly_checkins')
    .select('id, member_id, week_of, submitted_at')
    .eq('token', token)
    .single()

  if (!checkin) notFound()

  // Get member name
  const { data: member } = await supabase
    .from('members')
    .select('name')
    .eq('id', checkin.member_id)
    .single()

  if (!member) notFound()

  // Every open homework item, dated or not (undated items used to be left out,
  // so members with no due dates saw an empty list week after week), plus
  // anything already ticked off this week so it shows as done.
  const { data: rows } = await supabase
    .from('homework')
    .select('id, title, description, completed, completed_at, due_date, sort_order, created_at')
    .eq('member_id', checkin.member_id)

  const weekStartMs = new Date(checkin.week_of + 'T00:00:00Z').getTime()
  const all = rows ?? []
  // Dated items first (soonest / most overdue on top), then undated in the
  // same order as the My Homework tab.
  const open = all
    .filter((h) => !h.completed)
    .sort((a, b) => {
      if (a.due_date && b.due_date) return a.due_date.localeCompare(b.due_date)
      if (a.due_date) return -1
      if (b.due_date) return 1
      return (a.sort_order ?? 0) - (b.sort_order ?? 0) || String(a.created_at).localeCompare(String(b.created_at))
    })
  const doneThisWeek = all.filter(
    (h) => h.completed && h.completed_at && new Date(h.completed_at).getTime() >= weekStartMs,
  )
  const shownOpen = open.slice(0, MAX_OPEN_SHOWN)
  const homework = [...shownOpen, ...doneThisWeek].map(({ id, title, description, completed, due_date }) => ({
    id, title, description, completed, due_date,
  }))
  const moreOutstanding = open.length - shownOpen.length

  const weekLabel = getWeekLabel(checkin.week_of)

  return (
    <CheckinForm
      token={token}
      memberName={member.name}
      weekLabel={weekLabel}
      homework={homework}
      moreOutstanding={moreOutstanding}
      today={new Date().toISOString().slice(0, 10)}
      alreadySubmitted={!!checkin.submitted_at}
    />
  )
}

function getWeekLabel(weekOf: string): string {
  const d = new Date(weekOf + 'T00:00:00Z')
  const friday = new Date(d)
  friday.setUTCDate(d.getUTCDate() + 4)
  return friday.toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' })
}
