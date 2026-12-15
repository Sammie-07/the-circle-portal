import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { NextResponse } from 'next/server'
import { daysBetween, inFinalMonth, RENEWAL_STATUSES, todayET, type RenewalStatus } from '@/lib/membership'

export const runtime = 'nodejs'

// Same staff roles that can open /admin (see src/app/admin/layout.tsx).
const STAFF = new Set(['owner', 'admin', 'manager', 'support'])
const DEFAULT_RECIPIENTS = ['admin@gogosrealestate.com'] // same default as the cron

async function requireStaff() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return null
  const { data: profile } = await supabase.from('profiles').select('role').eq('id', user.id).single()
  return STAFF.has(profile?.role ?? '') ? user : null
}

type MemberRef = { id: string; name: string; phone: string | null; email: string | null; status: string; is_internal: boolean | null }

// GET /api/admin/membership-ending — active members inside the final month before
// their end date, with this end date's renewal status (null = nobody has reached out yet).
export async function GET() {
  const user = await requireStaff()
  if (!user) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  const db = createAdminClient()
  const today = todayET()

  // The popup opens by itself only for the people who get the membership-ending
  // email (Adri by default). Other staff can still open it from the bell.
  const { data: setting } = await db.from('app_settings').select('value').eq('key', 'membership_end_notify_emails').maybeSingle()
  const recipients = String(setting?.value ?? '').toLowerCase().split(/[,\s]+/).filter(Boolean)
  const isRecipient = (recipients.length ? recipients : DEFAULT_RECIPIENTS).includes((user.email ?? '').toLowerCase())

  const { data, error } = await db
    .from('member_billing')
    .select('member_id, membership_start, membership_end, membership_status, renewal_status, renewal_status_for, member:members(id, name, phone, email, status, is_internal)')
    .not('membership_end', 'is', null)
    .in('membership_status', ['active', 'paused'])
    .gte('membership_end', today)
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })

  const members = (data ?? [])
    .map((r) => {
      const raw = r.member as MemberRef | MemberRef[] | null
      return { ...r, m: Array.isArray(raw) ? raw[0] : raw }
    })
    .filter((r) => r.m && r.m.status === 'active' && !r.m.is_internal && inFinalMonth(r.membership_end, today))
    .sort((a, b) => (a.membership_end as string).localeCompare(b.membership_end as string))
    .map((r) => ({
      memberId: r.m!.id,
      name: r.m!.name,
      phone: r.m!.phone,
      email: r.m!.email,
      start: r.membership_start as string | null,
      end: r.membership_end as string,
      daysLeft: daysBetween(today, r.membership_end as string),
      // A status recorded for an older end date doesn't count for this one.
      renewalStatus: r.renewal_status_for === r.membership_end ? (r.renewal_status as RenewalStatus | null) : null,
    }))

  return NextResponse.json({ today, members, isRecipient })
}

// POST /api/admin/membership-ending — record the renewal conversation for a member's
// current end date. Body: { memberId, status: 'texted' | 'renewing' | 'not_renewing' | null }
export async function POST(request: Request) {
  const user = await requireStaff()
  if (!user) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })

  let body: { memberId?: unknown; status?: unknown }
  try { body = await request.json() } catch { return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 }) }

  const memberId = typeof body.memberId === 'string' ? body.memberId : ''
  if (!/^[0-9a-f-]{36}$/i.test(memberId)) return NextResponse.json({ error: 'memberId is required' }, { status: 400 })
  const status = body.status === null ? null : (RENEWAL_STATUSES as readonly unknown[]).includes(body.status) ? (body.status as RenewalStatus) : undefined
  if (status === undefined) return NextResponse.json({ error: 'Invalid status' }, { status: 400 })

  const db = createAdminClient()
  const { data: billing } = await db.from('member_billing').select('membership_end').eq('member_id', memberId).maybeSingle()
  if (!billing?.membership_end) return NextResponse.json({ error: 'This member has no end date' }, { status: 404 })

  const { error } = await db
    .from('member_billing')
    .update({
      renewal_status: status,
      renewal_status_for: status ? billing.membership_end : null,
      renewal_updated_at: new Date().toISOString(),
      renewal_updated_by: user.id,
    })
    .eq('member_id', memberId)
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })

  return NextResponse.json({ ok: true })
}
