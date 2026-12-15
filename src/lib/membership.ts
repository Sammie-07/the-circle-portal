// Membership dates: a member's END date = start + plan length + bonus months
// (e.g. +1 for Gogo's January 2027 break). Dates are plain YYYY-MM-DD strings.

export const DEFAULT_TERM_MONTHS = 12

/** Add whole months to a YYYY-MM-DD date, clamping to the last day of the month (Jan 31 + 1 = Feb 28). */
export function addMonths(iso: string, months: number): string {
  const [y, m, d] = iso.split('-').map(Number)
  const total = y * 12 + (m - 1) + months
  const ny = Math.floor(total / 12)
  const nm = total % 12
  const lastDay = new Date(Date.UTC(ny, nm + 1, 0)).getUTCDate()
  const nd = Math.min(d, lastDay)
  return `${ny}-${String(nm + 1).padStart(2, '0')}-${String(nd).padStart(2, '0')}`
}

/** End date from the plan, or null when there is no start date. */
export function computeMembershipEnd(
  start: string | null | undefined,
  termMonths: number | null | undefined,
  extensionMonths: number | null | undefined,
): string | null {
  if (!start || !/^\d{4}-\d{2}-\d{2}$/.test(start)) return null
  return addMonths(start, (termMonths || DEFAULT_TERM_MONTHS) + (extensionMonths || 0))
}

/** "Jan 22, 2026" */
export function fmtFullDate(iso: string | null | undefined): string {
  if (!iso) return '—'
  return new Date(iso + 'T00:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
}

/** Today's date in Eastern time as YYYY-MM-DD (the team works on ET). */
export function todayET(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York' }).format(new Date())
}

/** Whole days from `from` to `to` (both YYYY-MM-DD); negative when `to` is earlier. */
export function daysBetween(from: string, to: string): number {
  const a = Date.UTC(+from.slice(0, 4), +from.slice(5, 7) - 1, +from.slice(8, 10))
  const b = Date.UTC(+to.slice(0, 4), +to.slice(5, 7) - 1, +to.slice(8, 10))
  return Math.round((b - a) / 86_400_000)
}

/** True when `end` is today or later and today is inside the month before it (the renewal window). */
export function inFinalMonth(end: string | null | undefined, today: string): boolean {
  if (!end) return false
  return end >= today && addMonths(end, -1) <= today
}

export const RENEWAL_STATUSES = ['texted', 'renewing', 'not_renewing'] as const
export type RenewalStatus = (typeof RENEWAL_STATUSES)[number]
export const RENEWAL_LABELS: Record<RenewalStatus, string> = {
  texted: 'Texted, waiting to hear back',
  renewing: 'Renewing',
  not_renewing: 'Not renewing',
}

/** Plan label from billing: "1 yr · Monthly", "6 mo · Monthly", "1 yr · Paid in full". */
export function planLabel(schedule: string | null | undefined, termMonths: number | null | undefined): string {
  const term = termMonths || DEFAULT_TERM_MONTHS
  const length = term % 12 === 0 ? `${term / 12} yr` : `${term} mo`
  return `${length} · ${schedule === 'annual' ? 'Paid in full' : 'Monthly'}`
}

// Onboarding checklist carried over from the Active Members sheet.
export const ONBOARDING_ITEMS = [
  { key: 'contract_signed', label: 'Contract signed' },
  { key: 'whatsapp_group', label: 'WhatsApp group' },
  { key: 'goget_em_access', label: "GoGet'Em access" },
  { key: 'disc', label: 'DISC done' },
  { key: 'google_drive', label: 'Google Drive folder' },
  { key: 'notes_doc', label: 'Notes doc' },
  { key: 'headshot_bio', label: 'Headshot / bio' },
  { key: 'graduate_chat', label: 'Graduate chat' },
  { key: 'exit_interview', label: 'Exit interview' },
] as const

export type OnboardingKey = (typeof ONBOARDING_ITEMS)[number]['key']
