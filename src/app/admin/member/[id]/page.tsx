import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { notFound } from 'next/navigation'
import MemberProfileCard from '@/components/shared/MemberProfileCard'
import WeeklyLogForm from '@/components/admin/WeeklyLogForm'
import WeeklyLogsEditor from '@/components/admin/WeeklyLogsEditor'
import MemberReportPanel from '@/components/admin/MemberReportPanel'
import BlueprintPanel from '@/components/admin/BlueprintPanel'
import ClarityCallsPanel from '@/components/admin/ClarityCallsPanel'
import MemberDocumentsPanel from '@/components/admin/MemberDocumentsPanel'
import MemberPaymentsPanel from '@/components/admin/MemberPaymentsPanel'
import HomeworkPanel from '@/components/admin/HomeworkPanel'
import MemberOnboardingPanel from '@/components/admin/MemberOnboardingPanel'
import { fmtFullDate, daysBetween, todayET, planLabel, inFinalMonth, RENEWAL_LABELS, type RenewalStatus } from '@/lib/membership'
import MemberTabs from '@/components/admin/MemberTabs'
import SendInviteButton from '@/components/admin/SendInviteButton'
import CheckinLinkButton from '@/components/admin/CheckinLinkButton'
import RevisionLinkButton from '@/components/admin/RevisionLinkButton'
import SigninLinkButton from '@/components/admin/SigninLinkButton'
import SendResetButton from '@/components/admin/SendResetButton'
import EditMemberButton from '@/components/admin/EditMemberButton'
import MemberStatusButton from '@/components/admin/MemberStatusButton'
import DeleteMemberButton from '@/components/admin/DeleteMemberButton'
import Link from 'next/link'

export default async function MemberDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const supabase = await createClient()

  const { data: member } = await supabase
    .from('members')
    .select('*')
    .eq('id', id)
    .single()

  if (!member) notFound()

  const admin = createAdminClient()
  const { data: headshot } = await admin
    .from('member_documents')
    .select('id')
    .eq('member_id', id)
    .eq('doc_type', 'headshot')
    .order('uploaded_at', { ascending: false })
    .limit(1)
    .maybeSingle()

  // Membership dates live on member_billing (RLS is admin-only, so read with the service client).
  const { data: billing } = await admin
    .from('member_billing')
    .select('membership_start, membership_end, extension_months, extension_note, schedule, term_months, membership_status, renewal_status, renewal_status_for')
    .eq('member_id', id)
    .maybeSingle()
  const startDate: string | null = billing?.membership_start ?? member.join_date ?? null
  const endDate: string | null = billing?.membership_end ?? null
  const daysLeft = endDate ? daysBetween(todayET(), endDate) : null
  const endingSoon = member.status === 'active' && inFinalMonth(endDate, todayET())
  // A renewal status only counts for the end date it was recorded against.
  const renewalStatus: RenewalStatus | null =
    billing?.renewal_status && billing.renewal_status_for === endDate ? (billing.renewal_status as RenewalStatus) : null

  const headshotUrl = headshot?.id ? `/api/member-documents/${headshot.id}/download` : null

  // NOTE: GHL application answers are intentionally NOT shown anywhere in the
  // portal (member or admin). They live only in the `applications` table and are
  // consumed server-side to auto-inject financial tasks when a member's blueprint
  // is generated. See src/lib/apply-financial-rules.ts.

  const { data: logs } = await supabase
    .from('weekly_logs')
    .select('*')
    .eq('member_id', id)
    .order('week_of', { ascending: false })
    .limit(20)

  const { data: reports } = await supabase
    .from('reports')
    .select('*')
    .eq('member_id', id)
    .order('generated_at', { ascending: false })

  const { data: homeworkItems } = await supabase
    .from('homework')
    .select('id, completed')
    .eq('member_id', id)

  // Blueprint revision: the latest submitted (awaiting-approval) questionnaire,
  // plus archived prior versions for the history list.
  const { data: pendingRevision } = await supabase
    .from('blueprint_revisions')
    .select('id, answers, submitted_at, admin_notes')
    .eq('member_id', id)
    .eq('status', 'submitted')
    .order('submitted_at', { ascending: false })
    .limit(1)
    .maybeSingle()

  const { data: blueprintVersions } = await supabase
    .from('blueprint_versions')
    .select('id, source, generated_at, sent_to_member_at, archived_at')
    .eq('member_id', id)
    .order('archived_at', { ascending: false })

  const allLogs = logs ?? []
  const total = allLogs.length
  const attended = allLogs.filter(l => l.showed_up).length
  const attendanceRate = total > 0 ? Math.round((attended / total) * 100) : null

  const allTasks = homeworkItems ?? []
  const taskTotal = allTasks.length
  const tasksDone = allTasks.filter(t => t.completed).length
  const taskRate = taskTotal > 0 ? Math.round((tasksDone / taskTotal) * 100) : null

  function getHealthLabel(rate: number | null) {
    if (rate === null) return { label: 'No data', color: 'text-[var(--text-3)]' }
    if (rate >= 75) return { label: 'On track', color: 'text-green-400' }
    if (rate >= 50) return { label: 'Needs attention', color: 'text-yellow-400' }
    return { label: 'At risk', color: 'text-red-400' }
  }

  const health = getHealthLabel(attendanceRate)
  const sentReports = (reports ?? []).filter(r => r.sent_at).length
  const statCard = 'block bg-[var(--surface)] border border-[var(--border-color)] rounded p-4 hover:border-[var(--gold-line)] transition-colors'

  return (
    <div className="p-4 sm:p-8 max-w-7xl">
      {/* Breadcrumb */}
      <Link href="/admin" className="text-[var(--text-3)] text-xs hover:text-[#C9A227] transition-colors">
        ← All Members
      </Link>

      {/* Member header */}
      <div className="mt-4 mb-8">
        <div className="flex flex-col lg:flex-row items-stretch lg:items-start gap-6">
          <div className="flex-1 min-w-0">
            <MemberProfileCard
              name={member.name}
              email={member.email}
              cohort={member.cohort}
              joinDate={member.join_date}
              city={member.city}
              instagram={member.instagram}
              website={member.website}
              bio={member.bio}
              headshotUrl={headshotUrl}
              membershipStatus={member.status ?? null}
            />
          </div>
          <div className="text-right space-y-2 lg:w-64 shrink-0">
            <p className={`text-sm font-medium ${health.color}`}>{health.label}</p>
            <p className="text-[var(--text-3)] text-xs">Start {fmtFullDate(startDate)} · End {fmtFullDate(endDate)}</p>
            <div className="flex flex-wrap justify-end items-center gap-2 pt-1">
              <a
                href={`/api/admin/impersonate?member=${id}`}
                className="text-xs border border-[var(--border-color)] text-[var(--text-2)] px-3 py-1.5 rounded hover:border-[#C9A227] hover:text-[#C9A227] transition-colors"
              >
                Access Member&apos;s View
              </a>
              {member.email && (
                <SendInviteButton email={member.email} memberName={member.name} />
              )}
              <CheckinLinkButton memberId={id} />
              <RevisionLinkButton memberId={id} />
              {member.email && <SigninLinkButton email={member.email} />}
              {member.email && <SendResetButton email={member.email} memberName={member.name} />}
              <EditMemberButton
                member={{
                  id: member.id,
                  name: member.name,
                  email: member.email,
                  cohort: member.cohort ?? null,
                  status: member.status ?? null,
                  phone: member.phone ?? null,
                  city: member.city ?? null,
                  instagram: member.instagram ?? null,
                  website: member.website ?? null,
                  bio: member.bio ?? null,
                }}
              />
              <MemberStatusButton memberId={id} memberName={member.name} status={member.status ?? null} />
            </div>
            <div className="pt-3 border-t border-[var(--border-color)]/50 mt-3 flex justify-end">
              <DeleteMemberButton memberId={id} memberName={member.name} />
            </div>
          </div>
        </div>
      </div>

      <div className="h-px bg-gradient-to-r from-transparent via-[#C9A227]/40 to-transparent mb-8" />

      {/* Stats — each card jumps to its tab */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
        <a href="#payments" className={statCard}>
          <p className="text-[var(--text-3)] text-xs uppercase tracking-wider mb-2">Membership</p>
          <p className="text-[var(--text)] text-sm">Start <span className="font-serif text-base">{fmtFullDate(startDate)}</span></p>
          <p className="text-[var(--text)] text-sm">End <span className="font-serif text-base">{fmtFullDate(endDate)}</span></p>
          <p className="text-[var(--text-3)] text-xs mt-1">
            {billing ? planLabel(billing.schedule, billing.term_months) : 'No billing plan yet'}
            {billing?.extension_months ? ` · +${billing.extension_months} mo bonus` : ''}
            {endingSoon && (
              <span className="block text-amber-400">Ends in {daysLeft} day{daysLeft === 1 ? '' : 's'}</span>
            )}
          </p>
          {endingSoon && (
            <p className={`text-xs mt-1 ${renewalStatus ? 'text-[var(--gold-text)]' : 'text-amber-400'}`}>
              Renewal: {renewalStatus ? RENEWAL_LABELS[renewalStatus] : 'not contacted yet'}
            </p>
          )}
          {billing?.extension_note && <p className="text-[var(--text-4)] text-[10px] mt-1">{billing.extension_note}</p>}
        </a>
        <a href="#weekly" className={statCard}>
          <p className="text-[var(--text-3)] text-xs uppercase tracking-wider mb-2">Attendance</p>
          <p className="text-[var(--text)] font-serif text-2xl">{attendanceRate !== null ? `${attendanceRate}%` : '—'}</p>
          <p className="text-[var(--text-3)] text-xs mt-1">{attended} of {total} calls</p>
        </a>
        <a href="#homework" className={statCard}>
          <p className="text-[var(--text-3)] text-xs uppercase tracking-wider mb-2">Tasks Done</p>
          <p className="text-[var(--text)] font-serif text-2xl">{taskRate !== null ? `${taskRate}%` : '—'}</p>
          <p className="text-[var(--text-3)] text-xs mt-1">{tasksDone} of {taskTotal} tasks</p>
        </a>
        <a href="#reports" className={statCard}>
          <p className="text-[var(--text-3)] text-xs uppercase tracking-wider mb-2">Reports Sent</p>
          <p className="text-[var(--text)] font-serif text-2xl">{sentReports}</p>
          <p className="text-[var(--text-3)] text-xs mt-1">{(reports ?? []).length} total generated</p>
        </a>
      </div>

      <MemberTabs
        tabs={[
          {
            id: 'homework',
            label: 'Homework',
            badge: taskTotal ? `${tasksDone}/${taskTotal}` : null,
            content: <HomeworkPanel memberId={id} />,
          },
          {
            id: 'weekly',
            label: 'Weekly Logs',
            badge: total ? String(total) : null,
            content: (
              <div className="max-w-3xl">
                <h2 className="text-[var(--text)] font-serif text-lg mb-4">Log This Week</h2>
                <WeeklyLogForm memberId={id} />
                {allLogs.length > 0 && (
                  <div className="mt-6">
                    <h3 className="text-[var(--text-2)] text-xs uppercase tracking-wider mb-3">Recent Weeks <span className="text-[var(--text-4)] normal-case tracking-normal">· tap to edit</span></h3>
                    <WeeklyLogsEditor memberId={id} logs={allLogs} />
                  </div>
                )}
              </div>
            ),
          },
          {
            id: 'reports',
            label: 'Reports',
            badge: (reports ?? []).length ? String((reports ?? []).length) : null,
            content: (
              <div className="max-w-3xl">
                <h2 className="text-[var(--text)] font-serif text-lg mb-4">Reports</h2>
                <MemberReportPanel memberId={id} memberName={member.name} memberEmail={member.email ?? null} reports={reports ?? []} />
              </div>
            ),
          },
          {
            id: 'blueprint',
            label: 'Blueprint',
            alert: !!pendingRevision,
            content: (
              <BlueprintPanel
                memberId={id}
                memberName={member.name}
                memberEmail={member.email ?? null}
                blueprintHtml={member.blueprint_html ?? null}
                blueprintGeneratedAt={member.blueprint_generated_at ?? null}
                blueprintSentToGogoAt={member.blueprint_sent_to_gogo_at ?? null}
                blueprintSentToMemberAt={member.blueprint_sent_to_member_at ?? null}
                blueprintShareToken={member.blueprint_share_token ?? null}
                blueprintTranscript={member.blueprint_transcript ?? null}
                pendingRevision={pendingRevision ?? null}
                blueprintDraftHtml={member.blueprint_draft_html ?? null}
                blueprintVersions={blueprintVersions ?? []}
              />
            ),
          },
          {
            id: 'calls',
            label: 'Clarity Calls',
            content: <ClarityCallsPanel memberId={member.id} />,
          },
          {
            id: 'onboarding',
            label: 'Onboarding',
            content: (
              <MemberOnboardingPanel
                memberId={member.id}
                onboarding={(member.onboarding as Record<string, boolean> | null) ?? null}
                focusGoal={member.focus_goal ?? null}
                disc={member.disc ?? null}
                driveFolderUrl={member.drive_folder_url ?? null}
                notesDocUrl={member.notes_doc_url ?? null}
              />
            ),
          },
          {
            id: 'documents',
            label: 'Documents',
            content: <MemberDocumentsPanel memberId={member.id} />,
          },
          {
            id: 'payments',
            label: 'Membership & Payments',
            alert: endingSoon && !renewalStatus,
            content: <MemberPaymentsPanel memberId={member.id} programStart={member.join_date ?? null} />,
          },
        ]}
      />
    </div>
  )
}
