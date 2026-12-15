import { createClient } from '@supabase/supabase-js'
import { brandedEmail, sendEmail } from '@/lib/email'
import { daysBetween, fmtFullDate, inFinalMonth, planLabel, todayET } from '@/lib/membership'
import { NextResponse } from 'next/server'

export const runtime = 'nodejs'
export const maxDuration = 60

// Daily ~10:15am ET — one month before each active member's END date, email the
// team (Adriana by default) so she can text the member about wrapping up / renewing.
// Each member is announced once per end date (member_billing.end_reminder_sent_for),
// so changing someone's end date re-arms the reminder. Recipients come from
// app_settings.membership_end_notify_emails (comma-separated).
// Add ?dry=1 to see who would be included without sending or marking anything.

const DEFAULT_RECIPIENTS = ['admin@gogosrealestate.com']
const APP_URL = process.env.NEXT_PUBLIC_APP_URL ?? 'https://the-circle-portal.vercel.app'

interface Row {
  member_id: string
  schedule: string
  term_months: number | null
  membership_start: string | null
  membership_end: string | null
  membership_status: string
  extension_months: number | null
  end_reminder_sent_for: string | null
  member:
    | { id: string; name: string; email: string | null; phone: string | null; status: string; is_internal: boolean | null }
    | { id: string; name: string; email: string | null; phone: string | null; status: string; is_internal: boolean | null }[]
    | null
}

function esc(s: string) {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}

export async function GET(request: Request) {
  if (request.headers.get('authorization') !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }
  const dry = new URL(request.url).searchParams.get('dry') === '1'

  const supabase = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!
  )

  const today = todayET()

  const { data, error } = await supabase
    .from('member_billing')
    .select('member_id, schedule, term_months, membership_start, membership_end, membership_status, extension_months, end_reminder_sent_for, member:members(id, name, email, phone, status, is_internal)')
    .not('membership_end', 'is', null)
    .in('membership_status', ['active', 'paused'])
    .gte('membership_end', today)

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })

  const due = ((data ?? []) as Row[])
    .map((r) => ({ ...r, m: Array.isArray(r.member) ? r.member[0] : r.member }))
    .filter((r) => {
      if (!r.m || r.m.status !== 'active' || r.m.is_internal) return false
      const end = r.membership_end as string
      if (r.end_reminder_sent_for === end) return false // already told about this end date
      return inFinalMonth(end, today)
    })
    .sort((a, b) => (a.membership_end as string).localeCompare(b.membership_end as string))

  if (due.length === 0) {
    return NextResponse.json({ success: true, sent: 0, note: 'no memberships entering their final month' })
  }

  if (dry) {
    return NextResponse.json({
      success: true,
      dry: true,
      members: due.map((r) => ({ name: r.m!.name, end: r.membership_end, days_left: daysBetween(today, r.membership_end as string) })),
    })
  }

  // Portal bell notification, one per member per end date (dedupe_key makes this
  // idempotent, so a retry after a failed email doesn't duplicate it). The admin
  // popup reads member_billing directly, so it works even if this insert fails.
  const { error: notifError } = await supabase.from('admin_notifications').upsert(
    due.map((r) => {
      const end = r.membership_end as string
      const days = daysBetween(today, end)
      return {
        type: 'membership_ending',
        member_id: r.m!.id,
        member_name: r.m!.name,
        emoji: '⏳',
        title: `${r.m!.name}'s membership ends ${fmtFullDate(end)}`,
        body: `${days} day${days === 1 ? '' : 's'} left. Text them about wrapping up and renewing for next year${r.m!.phone ? ` (${r.m!.phone})` : ''}.`,
        dedupe_key: `membership_end:${r.member_id}:${end}`,
      }
    }),
    { onConflict: 'dedupe_key', ignoreDuplicates: true }
  )
  if (notifError) console.error('[membership-ending] notification insert failed', notifError)

  const card = (r: (typeof due)[number]) => {
    const m = r.m!
    const end = r.membership_end as string
    const days = daysBetween(today, end)
    const phone = m.phone ? esc(m.phone) : '<span style="color:#777;">no phone on file</span>'
    const bonus = r.extension_months ? ` <span style="color:#C9A227;">(+${r.extension_months} mo bonus)</span>` : ''
    return `<div style="margin:0 0 14px;padding:12px 14px;border:1px solid #2A2A2A;border-radius:8px;">
      <p style="margin:0 0 4px;font-size:15px;color:#FFFFFF;"><a href="${APP_URL}/admin/member/${m.id}" style="color:#FFFFFF;text-decoration:none;"><strong>${esc(m.name)}</strong></a></p>
      <p style="margin:0 0 2px;font-size:14px;color:#CCCCCC;">Ends <strong style="color:#FFFFFF;">${fmtFullDate(end)}</strong>${bonus} <span style="color:#C9A227;">· ${days} day${days === 1 ? '' : 's'} left</span></p>
      <p style="margin:0 0 2px;font-size:13px;color:#999;">Started ${fmtFullDate(r.membership_start)} · ${planLabel(r.schedule, r.term_months)}</p>
      <p style="margin:0;font-size:13px;color:#CCCCCC;">Text: ${phone}${m.email ? ` <span style="color:#777;">· ${esc(m.email)}</span>` : ''}</p>
    </div>`
  }

  const n = due.length
  const html = brandedEmail({
    eyebrow: 'Membership Ending',
    heading: n === 1 ? `${due[0].m!.name}'s membership ends in a month` : `${n} memberships end within a month`,
    body: [
      `${n === 1 ? 'This member is' : 'These members are'} entering the final month of The Circle. Send a quick text to check in about wrapping up and what comes next.`,
    ],
    bodyHtml: due.map(card).join(''),
    cta: { text: 'Open Circle Members', url: `${APP_URL}/admin` },
    note: 'You get this once per member, one month before their end date. End dates include bonus months (e.g. the January 2027 break).',
    footer: 'The Circle · Admin',
  })
  const subject = n === 1
    ? `The Circle — ${due[0].m!.name} ends ${fmtFullDate(due[0].membership_end)}`
    : `The Circle — ${n} memberships end within a month`

  const { data: setting } = await supabase
    .from('app_settings')
    .select('value')
    .eq('key', 'membership_end_notify_emails')
    .maybeSingle()
  const configured = String(setting?.value ?? '')
    .split(/[,\s]+/)
    .map((s) => s.trim())
    .filter((s) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s))
  const recipients = configured.length ? configured : DEFAULT_RECIPIENTS

  const results = await Promise.allSettled(recipients.map((to) => sendEmail(to, subject, html)))
  const delivered = results.filter((r) => r.status === 'fulfilled' && r.value.ok).length
  if (delivered === 0) {
    console.error('[membership-ending] no email accepted by SendGrid', results)
    return NextResponse.json({ error: 'Email send failed; will retry tomorrow' }, { status: 502 })
  }

  // Mark each member as announced for this end date.
  await Promise.all(
    due.map((r) =>
      supabase.from('member_billing').update({ end_reminder_sent_for: r.membership_end }).eq('member_id', r.member_id)
    )
  )

  return NextResponse.json({ success: true, sent: delivered, members: due.map((r) => r.m!.name) })
}
