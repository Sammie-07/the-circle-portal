import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { redirect } from 'next/navigation'
import Link from 'next/link'
import { fmtFullDate, daysBetween, todayET, planLabel } from '@/lib/membership'

export const metadata = { title: 'Payments · The Circle Admin' }

// Financial data is sensitive — owner/admin/manager only (not support).
const FINANCE_ROLES = ['owner', 'tech', 'admin', 'manager']

const MEMBERSHIP_BADGE: Record<string, string> = {
  active: 'text-green-400 border-green-400/30',
  paused: 'text-yellow-400 border-yellow-400/30',
  cancelled: 'text-[#CC1F1F] border-[#CC1F1F]/30',
  completed: 'text-[#C9A227] border-[#C9A227]/30',
}

interface Billing {
  member_id: string
  schedule: string
  amount: number | string | null
  currency: string | null
  term_months: number | null
  membership_start: string | null
  membership_end: string | null
  membership_status: string
  extension_months: number | null
  extension_note: string | null
  contract_total: number | string | null
}
interface Payment {
  member_id: string
  due_date: string | null
  amount_due: number | string | null
  amount_paid: number | string | null
  status: string
}
interface MemberRow {
  id: string
  name: string
  cohort: string | null
  status: string
  join_date: string | null
}

interface Row {
  m: MemberRow
  b: Billing | null
  outstanding: number
  overdue: boolean
  nextDue: string | null
  tracked: boolean
  paid: number
  start: string | null
  end: string | null
  daysLeft: number | null
}

function money(n: number, cur = 'USD') {
  try {
    return new Intl.NumberFormat('en-US', { style: 'currency', currency: cur, maximumFractionDigits: 0 }).format(n)
  } catch {
    return `$${n.toFixed(0)}`
  }
}

const th = 'text-left font-medium py-2 pr-4'

function Table({ list, isPast }: { list: Row[]; isPast: boolean }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm min-w-[980px]">
        <thead>
          <tr className="text-[var(--text-3)] text-[10px] uppercase tracking-wider border-b border-[var(--border-color)]">
            <th className={th}>Member</th>
            <th className={th}>Start</th>
            <th className={th}>End</th>
            <th className={th}>Plan</th>
            <th className={th}>Amount</th>
            <th className={th}>Contract</th>
            <th className={th}>Paid</th>
            {!isPast && <th className={th}>Next due</th>}
            <th className="text-right font-medium py-2 pr-4">{isPast ? 'Balance' : 'Outstanding'}</th>
          </tr>
        </thead>
        <tbody>
          {list.map(({ m, b, outstanding, overdue, nextDue, tracked, paid, start, end, daysLeft }) => {
            const cur = b?.currency ?? 'USD'
            const contract = b?.contract_total != null ? Number(b.contract_total) : null
            const soon = !isPast && daysLeft !== null && daysLeft >= 0 && daysLeft <= 31
            const shortBy = contract != null ? contract - paid : 0
            return (
              <tr key={m.id} className="border-b border-[var(--border-color)]/50 hover:bg-[var(--surface)] transition-colors">
                <td className="py-3 pr-4">
                  <Link href={`/admin/member/${m.id}`} className="text-[var(--text)] hover:text-[#C9A227] transition-colors">
                    {m.name}
                  </Link>
                  {b && (
                    <span className={`ml-2 text-[9px] uppercase tracking-wider border rounded px-1 py-px ${MEMBERSHIP_BADGE[b.membership_status] ?? 'text-[var(--text-3)] border-[var(--border-color)]'}`}>
                      {b.membership_status}
                    </span>
                  )}
                  {m.cohort && <span className="block text-[var(--text-4)] text-[10px]">{m.cohort}</span>}
                </td>
                <td className="py-3 pr-4 text-[var(--text-2)] whitespace-nowrap">{fmtFullDate(start)}</td>
                <td className="py-3 pr-4 text-[var(--text-2)] whitespace-nowrap">
                  {fmtFullDate(end)}
                  {!!b?.extension_months && (
                    <span title={b.extension_note ?? undefined} className="ml-1.5 text-[10px] text-[#C9A227] border border-[#C9A227]/30 rounded px-1 py-px">
                      +{b.extension_months} mo
                    </span>
                  )}
                  {soon && <span className="block text-[10px] text-amber-400">ends in {daysLeft} day{daysLeft === 1 ? '' : 's'}</span>}
                </td>
                <td className="py-3 pr-4 text-[var(--text-2)] whitespace-nowrap">{b ? planLabel(b.schedule, b.term_months) : '—'}</td>
                <td className="py-3 pr-4 text-[var(--text-2)]">
                  {b?.amount != null ? money(Number(b.amount), cur) : '—'}
                  {b?.amount != null && b.schedule === 'monthly' && <span className="text-[var(--text-4)] text-[10px]">/mo</span>}
                </td>
                <td className="py-3 pr-4 text-[var(--text-2)]">{contract != null ? money(contract, cur) : '—'}</td>
                <td className="py-3 pr-4 text-[var(--text-2)]">{tracked ? money(paid, cur) : '—'}</td>
                {!isPast && <td className="py-3 pr-4 text-[var(--text-2)] whitespace-nowrap">{nextDue ? fmtFullDate(nextDue) : '—'}</td>}
                <td className="py-3 pr-4 text-right">
                  {isPast ? (
                    contract == null ? (
                      <span className="text-[var(--text-4)] text-xs">—</span>
                    ) : shortBy > 0 ? (
                      <span className="text-yellow-400">{money(shortBy, cur)} short</span>
                    ) : (
                      <span className="text-green-400">Paid in full</span>
                    )
                  ) : !tracked ? (
                    <span className="text-[var(--text-4)] text-xs">not tracked</span>
                  ) : outstanding > 0 ? (
                    <span className={overdue ? 'text-[#CC1F1F] font-medium' : 'text-yellow-400'}>
                      {money(outstanding, cur)}
                      {overdue && <span className="block text-[10px] uppercase tracking-wider">overdue</span>}
                    </span>
                  ) : (
                    <span className="text-green-400">Paid up</span>
                  )}
                </td>
              </tr>
            )
          })}
          {list.length === 0 && (
            <tr>
              <td colSpan={9} className="py-8 text-center text-[var(--text-3)] text-sm">No members yet.</td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  )
}

export default async function AdminPaymentsPage() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')

  const { data: profile } = await supabase.from('profiles').select('role').eq('id', user.id).single()
  if (!FINANCE_ROLES.includes(profile?.role ?? '')) redirect('/admin')

  // Service role: member_billing / member_payments RLS is is_admin()-only, so a
  // manager's cookie client can't read them — use the admin client here.
  const db = createAdminClient()
  const [membersRes, billingRes, paymentsRes] = await Promise.all([
    db.from('members').select('id, name, cohort, status, join_date').eq('is_internal', false).order('name', { ascending: true }),
    db.from('member_billing').select('member_id, schedule, amount, currency, term_months, membership_start, membership_end, membership_status, extension_months, extension_note, contract_total'),
    db.from('member_payments').select('member_id, due_date, amount_due, amount_paid, status'),
  ])

  const members = (membersRes.data ?? []) as MemberRow[]
  const billingBy = new Map<string, Billing>((billingRes.data ?? []).map((b) => [b.member_id, b as Billing]))
  const paysBy = new Map<string, Payment[]>()
  for (const p of (paymentsRes.data ?? []) as Payment[]) {
    const arr = paysBy.get(p.member_id) ?? []
    arr.push(p)
    paysBy.set(p.member_id, arr)
  }

  const today = todayET()

  const rows = members.map((m) => {
    const b = billingBy.get(m.id) ?? null
    const ps = paysBy.get(m.id) ?? []
    let due = 0
    let paid = 0
    let overdue = false
    let nextDue: string | null = null
    for (const p of ps) {
      due += Number(p.amount_due) || 0
      paid += Number(p.amount_paid) || 0
      if (p.status !== 'paid' && p.due_date) {
        if (p.due_date < today) overdue = true
        if (p.due_date >= today && (!nextDue || p.due_date < nextDue)) nextDue = p.due_date
      }
    }
    const outstanding = due - paid
    const tracked = !!b || ps.length > 0
    const start = b?.membership_start ?? m.join_date ?? null
    const end = b?.membership_end ?? null
    const daysLeft = end ? daysBetween(today, end) : null
    const row: Row = { m, b, outstanding, overdue, nextDue, tracked, paid, start, end, daysLeft }
    return row
  })

  const current = rows.filter((r) => r.m.status !== 'graduated')
  const past = rows
    .filter((r) => r.m.status === 'graduated')
    .sort((a, b) => (b.end ?? '').localeCompare(a.end ?? ''))

  // Current: overdue first, then outstanding desc, then soonest end date.
  current.sort((a, b) => {
    if (a.overdue !== b.overdue) return a.overdue ? -1 : 1
    if (b.outstanding !== a.outstanding) return b.outstanding - a.outstanding
    return (a.end ?? '9999').localeCompare(b.end ?? '9999')
  })

  const totalOutstanding = current.reduce((s, r) => s + (r.outstanding > 0 ? r.outstanding : 0), 0)
  const overdueCount = current.filter((r) => r.overdue).length
  const owingCount = current.filter((r) => r.outstanding > 0).length
  const endingSoon = current.filter((r) => r.daysLeft !== null && r.daysLeft >= 0 && r.daysLeft <= 31).length

  return (
    <div className="p-4 sm:p-8 max-w-7xl">
      <div className="mb-8">
        <p className="text-[var(--gold-text)] text-[10px] tracking-[0.28em] uppercase mb-2">Admin</p>
        <h1 className="text-[var(--text)] font-serif text-[38px]">Payments</h1>
        <p className="text-[var(--text-3)] text-sm mt-1">
          Every member&apos;s dates, plan, dues and status in one place.
        </p>
      </div>

      {/* Summary */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mb-8">
        <div className="bg-[var(--surface)] border border-[var(--border-color)] rounded p-4">
          <p className="text-[var(--text-3)] text-xs uppercase tracking-wider mb-2">Outstanding</p>
          <p className="text-[var(--text)] font-serif text-2xl">{money(totalOutstanding)}</p>
          <p className="text-[var(--text-3)] text-xs mt-1">{owingCount} member{owingCount === 1 ? '' : 's'} owing</p>
        </div>
        <div className="bg-[var(--surface)] border border-[var(--border-color)] rounded p-4">
          <p className="text-[var(--text-3)] text-xs uppercase tracking-wider mb-2">Overdue</p>
          <p className={`font-serif text-2xl ${overdueCount > 0 ? 'text-[#CC1F1F]' : 'text-[var(--text)]'}`}>{overdueCount}</p>
          <p className="text-[var(--text-3)] text-xs mt-1">past-due member{overdueCount === 1 ? '' : 's'}</p>
        </div>
        <div className="bg-[var(--surface)] border border-[var(--border-color)] rounded p-4">
          <p className="text-[var(--text-3)] text-xs uppercase tracking-wider mb-2">Ending soon</p>
          <p className={`font-serif text-2xl ${endingSoon > 0 ? 'text-amber-400' : 'text-[var(--text)]'}`}>{endingSoon}</p>
          <p className="text-[var(--text-3)] text-xs mt-1">end date within a month</p>
        </div>
        <div className="bg-[var(--surface)] border border-[var(--border-color)] rounded p-4">
          <p className="text-[var(--text-3)] text-xs uppercase tracking-wider mb-2">Members</p>
          <p className="text-[var(--text)] font-serif text-2xl">{current.length}</p>
          <p className="text-[var(--text-3)] text-xs mt-1">{current.filter((r) => r.tracked).length} with billing set up</p>
        </div>
      </div>

      <div className="h-px bg-gradient-to-r from-transparent via-[#C9A227]/40 to-transparent mb-6" />

      <Table list={current} isPast={false} />

      <p className="text-[var(--text-4)] text-xs mt-4">
        Click a member to edit their billing and record payments. End date = start + plan length + bonus months
        (+1 mo = Gogo&apos;s January 2027 break). Adriana gets an email one month before each end date.
      </p>

      {past.length > 0 && (
        <div className="mt-12">
          <h2 className="text-[var(--text)] font-serif text-2xl mb-1">Past members</h2>
          <p className="text-[var(--text-3)] text-xs mb-4">Graduated or cancelled, with their payment history from the Active Members sheet.</p>
          <Table list={past} isPast />
        </div>
      )}
    </div>
  )
}
