// The conversation state machine: IDLE → LISTENING → CLARIFYING → CONFIRMING → SAVED (+ RED_FLAG).
// Pure: takes the current flow and one understood utterance, returns what to say and do next.
import { conditionsIn, nameConditions } from './diseases'
import { bothWays, hindiNumber } from './guards'
import { lookup, usualStrengths } from './meddir'
import { saysNoMedicine, saysNoOther, type Parsed, type TimeSlot } from './rules'

export type Lang = 'hi' | 'en'
export type Mode = 'IDLE' | 'LISTENING' | 'CLARIFYING' | 'CONFIRMING' | 'SAVED' | 'RED_FLAG'
export interface Flow {
  intent: 'symptom' | 'medicine'
  slots: Record<string, any>
  ask?: string
  options?: string[]
  confirming?: boolean
}
export type Action =
  | { type: 'save'; flow: Flow }
  | { type: 'undo' }
  | { type: 'history'; topic: string }
  | { type: 'report' }
export interface Step { mode: Mode; flow: Flow | null; say: string; action?: Action }

export const L = (lang: Lang, en: string, hi: string) => (lang === 'en' ? en : hi)

const REQUIRED = { symptom: ['complaint', 'since', 'severity', 'other', 'meds'], medicine: ['name', 'dose', 'times'] }

const QUESTION: Record<string, [string, string]> = {
  complaint: ['What is troubling you?', 'क्या तकलीफ़ है? बताइए।'],
  since: ['Since when have you had this?', 'यह कब से हो रहा है?'],
  severity: ['On a scale of 1 to 10, how bad is it?', 'एक से दस में, तकलीफ़ कितनी है?'],
  other: ['Any other symptoms?', 'कोई और तकलीफ़ भी है?'],
  meds: ['Which medicines have you taken for it? You can say them or type them.', 'इसके लिए कौन सी दवाई ली है? बोलकर या लिखकर बताइए।'],
  name: ['Which medicine? Say the name, or search the list.', 'कौन सी दवाई? नाम बोलिए, या सूची में खोजिए।'],
  dose: ['How many mg?', 'कितने mg की?'],
  times: ['When do you take it: morning, afternoon or night?', 'कब लेनी है: सुबह, दोपहर या रात?'],
}

// Short acknowledgements, varied by question so replies don't all start the same way.
const ACK: Record<string, [string, string]> = {
  complaint: ['Got it', 'समझ गई'], since: ['Okay', 'ठीक है'], severity: ['Got it', 'समझ गई'], other: ['Alright', 'अच्छा'],
  meds: ['Okay', 'ठीक है'], name: ['Okay', 'ठीक है'], dose: ['Got it', 'समझ गई'], times: ['Alright', 'अच्छा'],
}

/** "mujhe kal se pet mein dard hai" → "pet mein dard" (the complaint itself, without "I have" / "hai"). */
// "do din se", "kal se", "3 days", "since Monday": the time goes in "since", not in the complaint
const SINCE_WORDS = /\b((\d+|ek|do|teen|tin|char|chaar|panch|paanch|kal|parson|parso|aaj)\s?(din|dino|dinon|hafte|hafton|mahine|ghante|days?|weeks?|months?|hours?)?\s?se|since\s+\w+|for\s+\d+\s+(days?|weeks?|months?))\b|(दो|तीन|चार|पाँच|कल|परसों|आज|\d+)\s?(दिन|हफ़्ते|हफ्ते|महीने|घंटे)?\s?से/gi
function complaintCore(text: string): string {
  return text.trim()
    .replace(SINCE_WORDS, ' ').replace(/\s+/g, ' ').trim()
    .replace(/^(mujhe|mujhko|mere|meri|mera|मुझे|मुझको|मेरे|मेरी|i have|i've got|i am having|i'm having|i have got)\s+/i, '')
    .replace(/\s*(hai|hain|ho raha hai|ho rahi hai|ho rahe hain|है|हैं|हो रहा है|हो रही है)\s*[.।!]?$/i, '')
    .trim()
}

/**
 * Implicit confirmation: says back, in other words, what was understood from a spoken answer
 * ("Okay, so it has been do din se.", "Got it, 7 out of 10."), to put before the next question.
 * Empty when nothing was understood (the question is simply asked again) or for yes/no answers.
 */
export function restate(before: Flow | null, p: Parsed, lang: Lang): string {
  if (p.red_flag) return ''
  const ask = before?.confirming ? undefined : before ? before.ask : p.intent === 'symptom' ? 'complaint' : undefined
  if (!ask) return ''
  const raw = p.slots?.[ask]
  if (raw === undefined || raw === '' || (Array.isArray(raw) && !raw.length)) return ''
  const v = ask === 'complaint' || ask === 'other' ? conditionsIn(nameConditions(raw), lang) : raw
  const ok = L(lang, ...(ACK[ask] ?? ['Okay', 'ठीक है']))
  const none = v === 'None' || (ask === 'other' && saysNoOther(raw)) || (ask === 'meds' && saysNoMedicine(raw))
  switch (ask) {
    case 'complaint': return L(lang, `${ok}, you have ${complaintCore(v)}.`, `${ok}, आपको ${complaintCore(v)} है।`)
    case 'since': return L(lang, `${ok}, so it has been ${v}.`, `${ok}, तो यह ${v} हो रहा है।`)
    case 'severity': return L(lang, `${ok}, ${v} out of 10.`, `${ok}, तकलीफ़ दस में से ${v} (${hindiNumber(v)})।`)
    case 'other': return none ? L(lang, `${ok}, no other symptoms.`, `${ok}, और कोई तकलीफ़ नहीं।`) : L(lang, `${ok}, also ${v}.`, `${ok}, साथ में ${v} भी।`)
    case 'meds': return none ? L(lang, `${ok}, no medicine taken.`, `${ok}, कोई दवाई नहीं ली।`) : L(lang, `${ok}, you took ${v}.`, `${ok}, आपने ${v} ली है।`)
    case 'name': return L(lang, `${ok}, ${v}.`, `${ok}, ${v}।`)
    case 'dose': return L(lang, `${ok}, ${v} milligram.`, `${ok}, ${v} mg (${bothWays(v)})।`)
    case 'times': return L(lang, `${ok}, ${timesText(v, lang)}.`, `${ok}, ${timesText(v, lang)}।`)
    default: return ''
  }
}

export const TIME_LABEL: Record<TimeSlot, [string, string]> = {
  morning: ['morning', 'सुबह'], afternoon: ['afternoon', 'दोपहर'], evening: ['evening', 'शाम'], night: ['night', 'रात'],
}
export const timesText = (times: TimeSlot[], lang: Lang) =>
  times.map((s) => L(lang, ...TIME_LABEL[s])).join(L(lang, ' and ', ' और '))
export const foodText = (food: string | undefined, lang: Lang) =>
  food === 'after' ? L(lang, ', after food', ', खाने के बाद') : food === 'before' ? L(lang, ', before food', ', खाने से पहले') : ''

export const SAY = {
  saved: (l: Lang) => L(l, 'Saved. Say "undo" if it is wrong.', 'सेव हो गया। ग़लत हो तो "undo" बोलिए।'),
  cancelled: (l: Lang) => L(l, 'Okay, nothing was saved.', 'ठीक है, कुछ सेव नहीं किया।'),
  yesNo: (l: Lang) => L(l, 'Please say "yes" or "no".', 'कृपया "हाँ" या "नहीं" बोलिए।'),
  unclear: (l: Lang) => L(l, "Sorry, I didn't get that. Tell me a symptom, add a medicine, or ask about a report or your history.",
    'मैं समझ नहीं पाई। तकलीफ़ बताइए, दवाई जोड़िए, या रिपोर्ट और पुराना रिकॉर्ड पूछिए।'),
  redFlag: (l: Lang) => L(l, 'This could be serious. Please see a doctor now or call 112.',
    'यह गंभीर हो सकता है। अभी डॉक्टर को दिखाइए या 112 पर कॉल कीजिए।'),
}

const ingredients = (name: string) => (lookup(name).generic || name).split(' + ').map((g) => g.trim())
const base = (g: string) => g.split(' ')[0].toLowerCase() // "Metoprolol Succinate" ~ "Metoprolol"

/** A fact from the person's own list (never advice): the same medicine or ingredient is already there. */
export function sameIngredientNote(name: string, mine: string[], lang: Lang): string {
  for (const other of mine) {
    if (other.toLowerCase() === name.toLowerCase()) {
      return L(lang, ` Note: ${name} is already in your medicines.`, ` ध्यान दें: ${name} पहले से आपकी दवाइयों में है।`)
    }
    const shared = ingredients(name).find((g) => ingredients(other).some((o) => base(o) === base(g)))
    if (shared && base(other) === base(shared)) {
      return L(lang, ` Note: this has ${shared}, which you already take. Please confirm with your doctor.`,
        ` ध्यान दें: इसमें ${shared} है, जो आप पहले से ले रहे हैं। डॉक्टर से पक्का कर लें।`)
    }
    if (shared) {
      return L(lang, ` Note: this has ${shared}, which is also in ${other}. Please confirm with your doctor.`,
        ` ध्यान दें: इसमें ${shared} है, जो ${other} में भी है। डॉक्टर से पक्का कर लें।`)
    }
  }
  return ''
}

export function readBack(f: Flow, lang: Lang, mine: string[] = []): string {
  const s = f.slots
  if (f.intent === 'medicine') {
    const note = sameIngredientNote(s.name, mine, lang)
    return L(lang,
      `${s.name} ${s.dose} mg (${bothWays(s.dose)}), ${timesText(s.times, lang)}${foodText(s.food, lang)}.${note} Is that right?`,
      `${s.name} ${s.dose} mg (${bothWays(s.dose)}), ${timesText(s.times, lang)}${foodText(s.food, lang)}।${note} सही है?`)
  }
  const said = (v: string) => conditionsIn(v, lang) // condition names in Hindi when speaking Hindi
  return L(lang,
    `${s.complaint}. Since: ${s.since}. Severity ${s.severity} out of 10 (${bothWays(s.severity)}). Other symptoms: ${s.other}. Medicines taken: ${s.meds}. Shall I save this?`,
    `${said(s.complaint)}। कब से: ${s.since}। तकलीफ़ ${s.severity}/10 (${bothWays(s.severity)})। और तकलीफ़: ${s.other === 'None' ? 'कोई नहीं' : said(s.other)}। दवाई: ${s.meds === 'None' ? 'कोई नहीं' : s.meds}। सेव करूँ?`)
}

const empty = (v: any) => v === undefined || v === null || v === '' || (Array.isArray(v) && !v.length)

/** A named condition in a symptom answer is saved by its proper name ("piliya" → Jaundice), from the rules or the AI alike. */
function tidy(intent: string, slots: Record<string, any>): Record<string, any> {
  if (intent !== 'symptom') return slots
  const out = { ...slots }
  for (const k of ['complaint', 'other']) if (typeof out[k] === 'string') out[k] = nameConditions(out[k])
  // The AI may hand back "dawai nahi li" as if it were a medicine: it means none
  if (typeof out.meds === 'string' && out.meds !== 'None' && saysNoMedicine(out.meds)) out.meds = 'None'
  if (typeof out.other === 'string' && out.other !== 'None' && saysNoOther(out.other)) out.other = 'None'
  // Save the complaint itself, as the doctor card shows it: "do din se bukhar hai" → "Bukhar" (the time is in "since").
  if (typeof out.complaint === 'string' && out.complaint !== 'None') {
    const core = complaintCore(out.complaint)
    if (core) out.complaint = core[0].toUpperCase() + core.slice(1)
  }
  return out
}

/** `mine`: names of the medicines already in the person's schedule. */
export function advance(flow: Flow, lang: Lang, mine: string[] = []): Step {
  const { slots } = flow
  if (flow.intent === 'medicine' && slots.nameOptions?.length > 1 && !slots.name) {
    const opts: string[] = slots.nameOptions
    const spoken = opts.slice(0, 3)
    const list = L(lang, `${spoken.slice(0, -1).join(', ')} or ${spoken.at(-1)}`, `${spoken.slice(0, -1).join(', ')} या ${spoken.at(-1)}`)
    return {
      mode: 'CLARIFYING', flow: { ...flow, ask: 'name', options: opts },
      say: L(lang, `Which medicine: ${list}? Or choose from the list.`, `कौन सी दवाई: ${list}? या नीचे की सूची से चुनिए।`),
    }
  }
  const missing = REQUIRED[flow.intent].find((k) => empty(slots[k]))
  if (missing) {
    const [en, hi] = QUESTION[missing]
    return { mode: 'CLARIFYING', flow: { ...flow, ask: missing, options: undefined, confirming: false }, say: L(lang, en, hi) }
  }
  // A dose the medicine isn't sold in is most likely misheard ("pachaas" for "paanch sau"): ask once.
  const usual = flow.intent === 'medicine' && !slots.doseChecked ? usualStrengths(slots.name) : []
  if (usual.length && !usual.includes(Number(slots.dose))) {
    const shown = usual.slice(0, 4).sort((a, b) => a - b)
    const list = L(lang, `${shown.slice(0, -1).join(', ')} or ${shown.at(-1)}`, `${shown.slice(0, -1).join(', ')} या ${shown.at(-1)}`)
    return {
      mode: 'CLARIFYING',
      flow: { ...flow, slots: { ...slots, doseChecked: true }, ask: 'dose', options: shown.map(String), confirming: false },
      say: L(lang, `${slots.name} usually comes in ${list} mg. You said ${slots.dose}. Which one is yours?`,
        `${slots.name} आम तौर पर ${list} mg में आती है। आपने ${slots.dose} बोला। आपकी कितने mg की है?`),
    }
  }
  const done = { ...flow, ask: undefined, options: undefined, confirming: true }
  return { mode: 'CONFIRMING', flow: done, say: readBack(done, lang, mine) }
}

export function step(flow: Flow | null, p: Parsed, lang: Lang, mine: string[] = []): Step {
  if (p.red_flag) return { mode: 'RED_FLAG', flow: null, say: SAY.redFlag(lang) }

  if (flow?.confirming) {
    if (p.intent === 'confirm') return { mode: 'SAVED', flow: null, say: SAY.saved(lang), action: { type: 'save', flow } }
    if (p.intent === 'deny') return { mode: 'IDLE', flow: null, say: SAY.cancelled(lang) }
    return { mode: 'CONFIRMING', flow, say: SAY.yesNo(lang) }
  }

  if (flow) {
    if (p.intent === 'deny') return { mode: 'IDLE', flow: null, say: SAY.cancelled(lang) }
    const slots = { ...flow.slots }
    for (const [k, v] of Object.entries(tidy(flow.intent, p.slots ?? {}))) if (!empty(v)) slots[k] = v
    if (p.slots?.name) delete slots.nameOptions
    return advance({ intent: flow.intent, slots }, lang, mine)
  }

  switch (p.intent) {
    case 'undo': return { mode: 'IDLE', flow: null, say: '', action: { type: 'undo' } }
    case 'history': return { mode: 'IDLE', flow: null, say: '', action: { type: 'history', topic: p.slots?.topic ?? 'summary' } }
    case 'report': return { mode: 'IDLE', flow: null, say: '', action: { type: 'report' } }
    case 'symptom':
    case 'medicine': return advance({ intent: p.intent, slots: tidy(p.intent, p.slots ?? {}) }, lang, mine)
    default: return { mode: 'IDLE', flow: null, say: SAY.unclear(lang) }
  }
}
