import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import MembersTable from '@/components/admin/MembersTable'
import InviteMemberButton from '@/components/admin/InviteMemberButton'

export default async function AdminMembersPage() {
  const supabase = await createClient()

  // Fetch all members with logs + homework tasks
  const { data: members } = await supabase
    .from('members')
    .select(`
      *,
      weekly_logs ( week_of, showed_up, homework_done, questions_asked ),
      homework ( id, completed )
    `)
    .order('join_date', { ascending: false })

  // Start / end dates live on member_billing (admin-only RLS) — read with the service client.
  const { data: billingRows } = await createAdminClient()
    .from('member_billing')
    .select('member_id, membership_start, membership_end, extension_months, extension_note, membership_status')
  const billingBy = new Map((billingRows ?? []).map((b) => [b.member_id as string, b]))

  const membersWithStats = (members ?? []).map((m) => {
    const b = billingBy.get(m.id)
    const logs = m.weekly_logs ?? []
    const total = logs.length
    const attended = logs.filter((l: { showed_up: boolean }) => l.showed_up).length

    const tasks = m.homework ?? []
    const taskTotal = tasks.length
    const tasksDone = tasks.filter((t: { completed: boolean }) => t.completed).length

    return {
      ...m,
      calls_total: total,
      calls_attended: attended,
      attendance_rate: total > 0 ? Math.round((attended / total) * 100) : null,
      homework_rate: taskTotal > 0 ? Math.round((tasksDone / taskTotal) * 100) : null,
      last_active: logs[0]?.week_of ?? null,
      start_date: (b?.membership_start as string | null) ?? m.join_date ?? null,
      end_date: (b?.membership_end as string | null) ?? null,
      extension_months: (b?.extension_months as number | null) ?? 0,
      extension_note: (b?.extension_note as string | null) ?? null,
      billing_status: (b?.membership_status as string | null) ?? null,
    }
  })

  // "Active" now means active AND actually invited (login link sent). Members
  // created but not yet invited are counted separately as "Awaiting Invite".
  const active = membersWithStats.filter(m => m.status === 'active' && m.invited_at).length
  const awaitingInvite = membersWithStats.filter(m => m.status === 'active' && !m.invited_at).length
  const current = membersWithStats.filter(m => m.status !== 'graduated')
  const past = membersWithStats
    .filter(m => m.status === 'graduated')
    .sort((a, b) => (b.end_date ?? '').localeCompare(a.end_date ?? ''))
  const total = current.length

  return (
    <div className="p-4 sm:p-8">
      {/* Header */}
      <div className="flex items-start justify-between mb-8">
        <div>
          <p className="text-[var(--gold-text)] text-[10px] tracking-[0.28em] uppercase mb-2">Admin</p>
          <h1 className="text-[var(--text)] font-serif text-[38px]">Circle Members</h1>
        </div>
        <InviteMemberButton />
      </div>

      {/* Stats row */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mb-8">
        {[
          { label: 'Active (invited)', value: active },
          { label: 'Awaiting Invite', value: awaitingInvite },
          { label: 'Total Enrolled', value: total },
          { label: 'Avg Attendance', value: current.length > 0
            ? `${Math.round(current.filter(m => m.attendance_rate !== null).reduce((a, m) => a + (m.attendance_rate ?? 0), 0) / Math.max(current.filter(m => m.attendance_rate !== null).length, 1))}%`
            : '—'
          },
        ].map((stat) => (
          <div key={stat.label} className="bg-[var(--surface)] border border-[var(--border-color)] rounded p-4">
            <p className="text-[var(--text-3)] text-xs uppercase tracking-wider mb-2">{stat.label}</p>
            <p className="text-[var(--text)] font-serif text-2xl">{stat.value}</p>
          </div>
        ))}
      </div>

      <div className="h-px bg-gradient-to-r from-transparent via-[#C9A227]/40 to-transparent mb-8" />

      <MembersTable members={current} />

      {past.length > 0 && (
        <div className="mt-12">
          <h2 className="text-[var(--text)] font-serif text-2xl mb-1">Past members</h2>
          <p className="text-[var(--text-3)] text-xs mb-4">{past.length} graduated or cancelled. No login and no emails.</p>
          <MembersTable members={past} />
        </div>
      )}
    </div>
  )
}
