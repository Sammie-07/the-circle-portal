import { createClient } from '@/lib/supabase/server'
import HomeworkOverview from '@/components/admin/HomeworkOverview'

interface RawTask {
  id: string
  title: string
  description: string | null
  type: 'homework' | 'task'
  source: string | null
  completed: boolean
  due_date: string | null
  completed_at: string | null
  notes: string | null
  notes_at: string | null
}

export default async function AdminHomeworkPage() {
  const supabase = await createClient()

  const { data: members } = await supabase
    .from('members')
    .select(`
      id, name, cohort, status,
      homework ( id, title, description, type, source, completed, due_date, completed_at, sort_order, created_at, notes, notes_at )
    `)
    .neq('status', 'graduated') // past members (imported history) stay off this page
    .order('name', { ascending: true })

  const shaped = (members ?? []).map((m) => {
    const tasks = ((m.homework ?? []) as (RawTask & { sort_order: number | null; created_at: string })[])
      .slice()
      .sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0) || a.created_at.localeCompare(b.created_at))
      .map((t) => ({
        id: t.id,
        title: t.title,
        description: t.description,
        type: t.type,
        source: t.source,
        completed: t.completed,
        due_date: t.due_date,
        completed_at: t.completed_at,
        created_at: t.created_at,
        notes: t.notes,
        notes_at: t.notes_at,
      }))
    return { id: m.id as string, name: m.name as string, cohort: (m.cohort as string | null) ?? null, status: m.status as string, tasks }
  })

  return (
    <div className="p-4 sm:p-8 max-w-5xl">
      <div className="mb-8">
        <p className="text-[var(--gold-text)] text-[10px] tracking-[0.28em] uppercase mb-2">Admin</p>
        <h1 className="text-[var(--text)] font-serif text-[38px]">Homework</h1>
        <p className="text-[var(--text-3)] text-sm mt-1">
          Quick glance at every member&apos;s tasks. Pick a member to see what&apos;s done and what&apos;s outstanding, switch between them without leaving.
        </p>
      </div>

      <HomeworkOverview members={shaped} />
    </div>
  )
}
