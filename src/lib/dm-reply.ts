import type { SupabaseClient } from '@supabase/supabase-js'
import { getAnthropic, CLAUDE_MODEL } from '@/lib/ai'
import { searchBrain, buildBrainContext, sanitizeBrainText } from '@/lib/brain-search'
import { getSetting } from '@/lib/settings'

// The Circle ⭕ Instagram DM plan. Adriana opens the conversation by hand (a new
// follower, or someone who left a real comment). When they reply, the GHL
// workflow posts here; Gogo's Brain writes the pain-point answer, and it is
// sent back to the GHL inbound-webhook workflow (app_settings.ig_dm_return_webhook),
// which fills the contact's custom field and sends the DM with the two buttons
// ("I'm Ready. Apply" / "Learn More First"). The buttons live in GHL, not here.

type Body = Record<string, unknown>

const asText = (v: unknown, max = 2000): string | null => {
  if (v === null || v === undefined) return null
  if (Array.isArray(v)) return v.map((x) => asText(x, max)).filter(Boolean).join(', ') || null
  if (typeof v === 'object') return null
  const s = String(v).trim()
  // GHL leaves an unfilled merge field as literal "{{…}}".
  if (!s || /^\{\{.*\}\}$/.test(s)) return null
  return s.slice(0, max)
}

const norm = (s: string) => s.toLowerCase().replace(/^(contact|message|customdata)\./, '').replace(/[^a-z0-9]+/g, '')

export interface DmInput {
  contactId: string | null
  name: string | null
  instagram: string | null
  /** What they wrote back (the reply that triggered the workflow). */
  message: string | null
  /** new_follower | comment (anything else is kept as given). */
  path: string | null
  /** The post they commented on, or the topic Adriana asked about. */
  topic: string | null
  /** Adriana's opening DM, if the workflow can pass it. */
  opener: string | null
}

/** Pulls the fields out of whatever shape the GHL webhook sends. */
export function extractDmInput(body: Body): DmInput {
  const flat = new Map<string, unknown>()
  const add = (o: unknown) => {
    if (!o || typeof o !== 'object' || Array.isArray(o)) return
    for (const [k, v] of Object.entries(o as Body)) if (!flat.has(norm(k))) flat.set(norm(k), v)
  }
  add(body)
  add(body.customData)
  add(body.contact)
  add(body.message)
  const get = (...keys: string[]) => {
    for (const k of keys) {
      const v = asText(flat.get(norm(k)))
      if (v) return v
    }
    return null
  }
  const msg = body.message
  const first = get('first_name', 'firstName')
  const last = get('last_name', 'lastName')
  return {
    contactId: get('contact_id', 'contactId', 'id'),
    name: get('full_name', 'name') ?? ([first, last].filter(Boolean).join(' ') || null),
    instagram: get('instagram_username', 'instagram', 'instagram_id', 'ig_username', 'instagram_handle'),
    message: (typeof msg === 'string' ? asText(msg) : null) ?? get('message_body', 'reply', 'their_message', 'body', 'text', 'last_message'),
    path: get('path', 'source', 'dm_path')?.toLowerCase().replace(/[\s-]+/g, '_') ?? null,
    topic: get('topic', 'post_topic', 'post', 'post_caption', 'comment', 'comment_text', 'dm_topic'),
    opener: get('opener', 'first_dm', 'opening_message', 'adriana_message'),
  }
}

const SYSTEM = `You are writing an Instagram DM reply as Gogo Bethke, from her @gogosrealestate account, in her own first-person voice: warm, direct, real, a little playful, never salesy. Gogo is a real estate agent and eXp Realty leader who teaches agents to build time, location and financial freedom.

CONTEXT: Someone either just followed Gogo or left a real comment on one of her posts. Her team opened the conversation by asking about their struggle, and the person replied. Your reply answers the pain point they shared. It is sent with two buttons under it: "I'm Ready. Apply" and "Learn More First" (both about The Circle). Never put a link in the text; the buttons do that.

THE CIRCLE (what the buttons lead to): Gogo's small, handpicked, application-only mastermind for agents who want to run their business like a CEO. Limited capacity. A 12-month commitment. Gogo coaches it personally, with accountability and the systems she built her own business on. Never state a number of seats, members or spots, and never say it opens once a year.

WRITE THE REPLY:
1. Show you heard them: name their exact struggle in their own words (one sentence, no "I hear you", no "great question").
2. Give one real insight from Gogo's Brain excerpts that reframes it: her lens, a short piece of her own story, or one thing to try. Specific, not generic. Only use facts that are in the excerpts.
3. Bridge to The Circle in one or two sentences: this is exactly what she works on with the people in The Circle, and they can apply or learn more below.

RULES:
- 280-550 characters total (an Instagram DM read on a phone). 3-5 short sentences. Plain text. You may use their first name once.
- Sound like a person texting, not a brochure. No headings, no lists, no hashtags, no em dashes (— or --), at most one exclamation point, at most one emoji (or none).
- No income promises or guarantees, no investment, tax or legal advice, no numbers about Gogo's business.
- Never guess gender from a name.
- If their reply is too short or vague to know the struggle ("hi", "yes", "thanks"), use the topic they were asked about if there is one; if there is nothing to go on, write a short warm reply that names the common struggle behind that topic and still bridges to the buttons.
- If the reply is clearly not a fit for this flow (they asked to stop, are hostile, are spam or a bot, are selling something, or are only asking a logistics question like a showing or a listing), set "skip" to true and leave "reply" empty.

OUTPUT: JSON only, no code fence:
{"skip": false, "pain_point": "<3-6 word label of their struggle, e.g. inconsistent income>", "reply": "<the DM text>"}`

export interface DmResult { skip: boolean; pain_point: string; reply: string }

export async function writeDmReply(input: DmInput): Promise<DmResult> {
  const first = (input.name ?? '').trim().split(/\s+/)[0] || null
  const query = [input.message, input.topic].filter(Boolean).join(' ').slice(0, 500) || 'agent burnout inconsistent income time freedom'
  // The brain search sometimes times out; one retry with a shorter query.
  let chunks = await searchBrain(query, 6).catch(() => [])
  if (!chunks.length) chunks = await searchBrain(query.slice(0, 160), 5).catch(() => [])
  const how = input.path === 'comment' ? 'They left a real comment on one of Gogo\'s posts.' : input.path === 'new_follower' ? 'They just followed Gogo.' : 'They followed Gogo or commented on a post.'

  const msg = await getAnthropic().messages.create({
    model: CLAUDE_MODEL,
    max_tokens: 700,
    system: SYSTEM,
    messages: [{
      role: 'user',
      content: [
        `HOW THIS STARTED: ${how}`,
        `FIRST NAME: ${first ?? '(unknown)'}`,
        input.topic ? `THE POST / TOPIC THEY WERE ASKED ABOUT: ${input.topic}` : null,
        input.opener ? `THE OPENING DM THEY GOT: ${input.opener}` : null,
        `THEIR REPLY: ${input.message ?? '(empty)'}`,
        `\nGOGO'S BRAIN, RELEVANT EXCERPTS:\n${chunks.length ? sanitizeBrainText(buildBrainContext(chunks)) : '(nothing relevant found)'}`,
      ].filter(Boolean).join('\n'),
    }],
  })
  const raw = msg.content.map((b) => (b.type === 'text' ? b.text : '')).join('').trim()
  const json = raw.slice(raw.indexOf('{'), raw.lastIndexOf('}') + 1)
  let parsed: Partial<DmResult>
  try { parsed = JSON.parse(json) } catch { throw new Error('The reply came back malformed') }
  const reply = String(parsed.reply ?? '')
    .replace(/ *— */g, ', ').replace(/ *(?<!-)--(?!-) */g, ', ')
    .replace(/https?:\/\/\S+/g, '').replace(/\s*\n+\s*/g, ' ').trim()
    .slice(0, 950) // Instagram caps a DM at 1000 characters
  const skip = !!parsed.skip || !reply
  return { skip, pain_point: String(parsed.pain_point ?? '').slice(0, 80), reply: skip ? '' : reply }
}

/** Writes the reply for one stored DM and sends it to GHL (runs after the webhook replies). */
export async function generateDmReply(admin: SupabaseClient, id: string): Promise<void> {
  const { data: row } = await admin.from('dm_replies').select('*').eq('id', id).maybeSingle()
  if (!row) return
  const input: DmInput = {
    contactId: row.contact_id, name: row.name, instagram: row.instagram,
    message: row.message, path: row.path, topic: row.topic, opener: row.opener,
  }
  let result: DmResult
  try {
    result = await writeDmReply(input)
    await admin.from('dm_replies').update({ reply: result.reply, pain_point: result.pain_point, skip: result.skip, status: 'ready', error: null }).eq('id', id)
  } catch (e) {
    console.error('DM reply failed:', e)
    await admin.from('dm_replies').update({ status: 'error', error: String(e).slice(0, 500) }).eq('id', id)
    return
  }
  const res = await sendDmToGhl(dmPayload(input, result))
  await admin.from('dm_replies').update(res.ok ? { ghl_sent_at: new Date().toISOString(), ghl_error: null } : { ghl_error: res.error }).eq('id', id)
}

export function dmPayload(input: DmInput, result: DmResult) {
  return {
    contact_id: input.contactId,
    name: input.name,
    instagram_username: input.instagram,
    path: input.path,
    their_message: input.message,
    pain_point: result.pain_point,
    dm_reply: result.reply,
    // "yes" = send the DM; "no" = the brain judged it not a fit (stop request, spam, logistics).
    send_reply: result.skip ? 'no' : 'yes',
  }
}

/** POSTs to the GHL inbound-webhook workflow that fills the custom field and sends the DM. */
export async function sendDmToGhl(payload: Record<string, unknown>, url?: string | null): Promise<{ ok: boolean; error?: string }> {
  const target = url ?? (await getSetting('ig_dm_return_webhook'))
  if (!target) return { ok: false, error: 'No return webhook set' }
  try {
    const res = await fetch(target, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) })
    return res.ok ? { ok: true } : { ok: false, error: `GHL replied ${res.status}` }
  } catch (e) {
    return { ok: false, error: String(e).slice(0, 300) }
  }
}
