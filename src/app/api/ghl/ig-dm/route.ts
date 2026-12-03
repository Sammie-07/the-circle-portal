import { NextResponse, after } from 'next/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { getSetting } from '@/lib/settings'
import { extractDmInput, generateDmReply } from '@/lib/dm-reply'

export const runtime = 'nodejs'
export const maxDuration = 120

// Webhook from the GHL "Circle ⭕ Instagram DM" workflow: fires when someone
// replies to Adriana's opening DM. Secured by ?key= (app_settings.ig_dm_webhook_key)
// or the shared GHL secret. Saves the DM, replies 200 right away so GHL doesn't
// retry, then Gogo's Brain writes the answer and it is posted back to GHL.
export async function POST(request: Request) {
  const url = new URL(request.url)
  const provided = request.headers.get('x-webhook-secret') ?? url.searchParams.get('key')
  const accepted = [process.env.GHL_WEBHOOK_SECRET, await getSetting('ig_dm_webhook_key')].filter(Boolean)
  if (!provided || !accepted.includes(provided)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  let body: Record<string, unknown> = {}
  try {
    const parsed = await request.json()
    if (parsed && typeof parsed === 'object') body = parsed as Record<string, unknown>
  } catch {}

  const input = extractDmInput(body)
  const admin = createAdminClient()
  const { data: row, error } = await admin
    .from('dm_replies')
    .insert({
      contact_id: input.contactId,
      name: input.name,
      instagram: input.instagram,
      message: input.message,
      path: input.path,
      topic: input.topic,
      opener: input.opener,
      raw: body,
      status: 'pending',
    })
    .select('id')
    .single()
  if (error || !row) {
    console.error('DM insert failed:', error)
    return NextResponse.json({ error: 'Could not save' }, { status: 500 })
  }

  after(() => generateDmReply(admin, row.id as string))
  return NextResponse.json({ ok: true, id: row.id })
}
