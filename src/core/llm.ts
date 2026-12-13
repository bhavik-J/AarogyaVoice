// Understanding one turn: the AI when a key is set on the server, the built-in rules otherwise.
// Only this turn's sentence (and which question it answers) is sent. No records leave the device.
import { matchMedicine } from './meddir'
import { parseRules, saysNoMedicine, saysNoOther, type Ctx, type Intent, type Parsed, type TimeSlot } from './rules'

const INTENTS: Intent[] = ['symptom', 'medicine', 'report', 'history', 'undo', 'confirm', 'deny', 'unclear']
const SLOTS: TimeSlot[] = ['morning', 'afternoon', 'evening', 'night']

/**
 * What the server offers, each only if its key is set: AI understanding, speech-to-text (`stt` = its name: Sarvam or Wispr Flow)
 * and a voice for the replies (`tts`: Sarvam). Asked once per page load.
 */
let offer: Promise<{ ai: boolean; stt: string; tts: string }> | undefined
export function checkServer(): Promise<{ ai: boolean; stt: string; tts: string }> {
  return (offer ??= fetch('/api/health').then((r) => r.json())
    .then((j) => ({ ai: !!j.ai, stt: j.stt ? String(j.sttName || 'Wispr Flow') : '', tts: j.tts ? 'Sarvam' : '' }))
    .catch(() => ({ ai: false, stt: '', tts: '' })))
}

/** AI output is untrusted: keep only known intents and well-formed slots, and re-check medicine names locally. */
export function sanitize(j: any, ctx: Ctx): Pick<Parsed, 'intent' | 'slots'> | null {
  if (!j || !INTENTS.includes(j.intent)) return null
  const s = typeof j.slots === 'object' && j.slots ? j.slots : {}
  const out: Record<string, any> = {}
  for (const k of ['complaint', 'since', 'other', 'meds', 'topic']) if (typeof s[k] === 'string' && s[k].trim()) out[k] = s[k].trim().slice(0, 200)
  // The AI sometimes hands back the word itself ("nahi") as the symptom or medicine: a no means none
  if (out.other && out.other !== 'None' && saysNoOther(out.other)) out.other = 'None'
  if (out.meds && out.meds !== 'None' && saysNoMedicine(out.meds)) out.meds = 'None'
  const sev = Number(s.severity)
  if (sev >= 1 && sev <= 10) out.severity = Math.round(sev)
  const dose = Number(s.dose)
  if (dose > 0 && dose < 100000) out.dose = dose
  if (Array.isArray(s.times)) { const t = s.times.filter((x: any) => SLOTS.includes(x)); if (t.length) out.times = t }
  if (s.food === 'after' || s.food === 'before') out.food = s.food
  if (typeof s.name === 'string' && s.name.trim()) {
    const m = matchMedicine(s.name, [...(ctx.options ?? []), ...ctx.myMeds])
    if (m.length > 1 && !ctx.options) out.nameOptions = m
    else out.name = m[0] ?? s.name.trim()
  }
  return { intent: j.intent, slots: out }
}

export async function understand(text: string, ctx: Ctx, ai: boolean): Promise<Parsed & { source: 'ai' | 'rules' }> {
  const rules = parseRules(text, ctx)
  // Yes/no and red flags stay deterministic; the AI is only asked to understand free speech.
  if (!ai || rules.red_flag || ctx.confirming) return { ...rules, source: 'rules' }
  try {
    const r = await fetch('/api/turn', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text, ctx: { intent: ctx.intent, ask: ctx.ask, options: ctx.options } }),
      signal: AbortSignal.timeout(8000),
    })
    if (!r.ok) throw new Error(String(r.status))
    const j = await r.json()
    const clean = sanitize(j, ctx)
    if (!clean) throw new Error('bad shape')
    return { ...clean, language: rules.language, red_flag: rules.red_flag || j.red_flag === true, source: 'ai' }
  } catch {
    return { ...rules, source: 'rules' }
  }
}
