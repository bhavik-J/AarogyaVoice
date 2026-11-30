// Built-in understanding for Hindi / English / Hinglish. Used when no AI key is set or the AI is down.
// Returns the same shape the AI returns, so the rest of the app doesn't care which one answered.
import { firstNumber, isRedFlag, matchMedicine, norm } from './guards'

export type Intent = 'symptom' | 'medicine' | 'report' | 'history' | 'undo' | 'confirm' | 'deny' | 'unclear'
export type TimeSlot = 'morning' | 'afternoon' | 'evening' | 'night'
export interface Parsed {
  intent: Intent
  language: 'hi' | 'en' | 'hinglish'
  slots: Record<string, any>
  red_flag: boolean
}
export interface Ctx {
  intent?: 'symptom' | 'medicine' // flow in progress
  ask?: string // slot we just asked for
  options?: string[] // "Metformin ya Metoprolol?"
  confirming?: boolean
  myMeds: string[]
}

const CONFIRM = ['haan', 'han', 'ha', 'haa', 'haanji', 'hanji', 'ji', 'yes', 'yeah', 'yep', 'sahi', 'theek', 'thik', 'thek', 'ok', 'okay', 'correct', 'right', 'le li', 'le liya', 'li', 'save']
const DENY = ['nahi', 'nahin', 'nai', 'na', 'no', 'nope', 'galat', 'wrong', 'mat', 'cancel', 'rehne do', 'rahane do', 'chhodo', 'stop']
const CANCEL = ['cancel', 'rehne do', 'rahane do', 'chhodo', 'stop', 'band karo']
const UNDO = ['undo', 'galat hai', 'galat', 'wapas', 'vapas', 'hatao', 'mita do', 'delete last']
const HISTORY = ['kab', 'when', 'last', 'pichli', 'pichhli', 'pichhali', 'pichla', 'history', 'summary', 'saransh', 'itihas', 'what was', 'kya tha', 'kya thi', 'kaun', 'kaunsi', 'konsi', 'which', 'kya kya', 'list', 'batao kaun']
const REPORT = ['report', 'riport', 'riport', 'ripot', 'lab', 'test', 'jaanch', 'janch', 'result']
const MED = ['add', 'jodo', 'dawai', 'davai', 'davaiyan', 'dawaiyan', 'davaiyon', 'medicines', 'tablets', 'dawa', 'dava', 'medicine', 'tablet', 'goli', 'capsule', 'mg', 'syrup']
const SYMPTOM = ['dard', 'pain', 'ache', 'bukhar', 'bukhaar', 'fever', 'khansi', 'cough', 'ulti', 'vomit', 'vomiting', 'chakkar',
  'dizzy', 'thakan', 'tired', 'kamzori', 'weak', 'jalan', 'burning', 'sujan', 'swelling', 'khujli', 'itching', 'dast', 'loose',
  'headache', 'pet', 'stomach', 'gas', 'acidity', 'neend', 'jhanjhanahat', 'tingling', 'sardi', 'cold', 'zukam', 'gala', 'throat',
  'nausea', 'ghabrahat', 'takleef', 'taklif', 'problem', 'symptom']
const TIMES: [TimeSlot, string[]][] = [
  ['morning', ['subah', 'subha', 'savere', 'sawere', 'morning', 'nashte', 'breakfast']],
  ['afternoon', ['dopahar', 'dophar', 'dopahr', 'afternoon', 'lunch']],
  ['evening', ['shaam', 'sham', 'evening']],
  ['night', ['raat', 'rat', 'night', 'dinner', 'sone se pahale', 'sote samay', 'bedtime']],
]
const STOP = new Set(['karo', 'kariye', 'kijiye', 'subah', 'raat', 'khane', 'baad', 'pahale', 'pehle', 'tablet', 'medicine', 'dawai',
  'morning', 'night', 'evening', 'after', 'before', 'food', 'daily', 'shaam', 'dopahar', 'meri', 'mera', 'lena', 'leni', 'jodo',
  'roz', 'aur', 'and', 'with', 'goli', 'capsule', 'please', 'mujhe', 'lagta', 'lagti'])

const has = (t: string, words: string[]) => words.some((w) => ` ${t} `.includes(` ${w} `))

export function detectLang(text: string): Parsed['language'] {
  if (/[ऀ-ॿ]/.test(text)) return 'hi'
  return has(norm(text), ['hai', 'hain', 'mein', 'mera', 'meri', 'karo', 'nahi', 'kab', 'kya', 'aur', 'se', 'ka', 'ki', 'ke', 'ho', 'tha', 'thi', 'dard', 'subah', 'raat', 'haan'])
    ? 'hinglish' : 'en'
}

export function extractTimes(t: string): TimeSlot[] {
  if (/\b(teen|tin|three) (baar|bar|times)|thrice/.test(t)) return ['morning', 'afternoon', 'night']
  if (/\b(do|two) (baar|bar|times)|twice/.test(t)) return ['morning', 'night']
  const found = TIMES.filter(([, w]) => has(t, w)).map(([s]) => s)
  if (!found.length && /\b(ek|one) (baar|bar|time)|once/.test(t)) return ['morning']
  return found
}

export function extractMedicine(text: string, myMeds: string[]) {
  const t = norm(text)
  const slots: Record<string, any> = {}
  for (const w of t.split(' ')) {
    if (w.length < 4 || STOP.has(w) || /\d/.test(w)) continue
    const m = matchMedicine(w, myMeds)
    if (m.length === 1) { slots.name = m[0]; break }
    if (m.length > 1) { slots.nameOptions = m; break }
  }
  const dose = firstNumber(text)
  if (dose !== undefined) slots.dose = dose
  const times = extractTimes(t)
  if (times.length) slots.times = times
  if (/(khan\w*|food|meal\w*|nashte|bhojan) ?(ke)? ?(baad|bad)|after (food|meal|eating)/.test(t)) slots.food = 'after'
  else if (/(khan\w*|food|meal\w*|nashte|bhojan) ?(ke|se)? ?(pehle|pahale|pahle)|before (food|meal|eating)|empty stomach|khali pet/.test(t)) slots.food = 'before'
  return slots
}

const SINCE = /((\d+|ek|do|teen|tin|char|panch|kal|parson|aaj) ?(din|dino|dinon|hafte|hafton|mahine|ghante|day|days|week|weeks|month|months|hour|hours)? ?se\b)|(since [a-z0-9 ]+)|(\d+ (day|days|week|weeks|month|months) ?(ago)?)/

function answerSlot(slot: string, text: string, t: string, ctx: Ctx): Record<string, any> {
  const none = has(t, ['nahi', 'nahin', 'no', 'none', 'nothing', 'kuch nahi', 'koi nahi']) && t.split(' ').length <= 4
  switch (slot) {
    case 'severity': {
      const n = firstNumber(text)
      return n !== undefined && n >= 1 && n <= 10 ? { severity: Math.round(n) } : {}
    }
    case 'other':
    case 'meds':
      return { [slot]: none ? 'None' : text.trim() }
    case 'name': {
      if (ctx.options?.length) {
        if (has(t, ['pehli', 'pahali', 'pahli', 'first', 'pehla', 'pahala'])) return { name: ctx.options[0] }
        if (has(t, ['dusri', 'doosri', 'second', 'dusra'])) return { name: ctx.options[1] }
        const pick = matchMedicine(t.split(' ')[0], ctx.options).filter((o) => ctx.options!.includes(o))
        if (pick.length === 1) return { name: pick[0] }
      }
      return extractMedicine(text, ctx.myMeds)
    }
    case 'dose':
    case 'times':
      return extractMedicine(text, ctx.myMeds)
    default: // complaint, since
      return { [slot]: text.trim() }
  }
}

export function parseRules(text: string, ctx: Ctx): Parsed {
  const t = norm(text)
  const base = { language: detectLang(text), red_flag: isRedFlag(text), slots: {} as Record<string, any> }

  if (ctx.confirming) {
    if (has(t, DENY)) return { ...base, intent: 'deny' }
    if (has(t, CONFIRM)) return { ...base, intent: 'confirm' }
    return { ...base, intent: 'unclear' }
  }
  if (ctx.intent && ctx.ask) {
    if (has(t, CANCEL)) return { ...base, intent: 'deny' }
    return { ...base, intent: ctx.intent, slots: answerSlot(ctx.ask, text, t, ctx) }
  }

  if (has(t, UNDO)) return { ...base, intent: 'undo' }
  if (has(t, HISTORY)) {
    const topic = has(t, ['sugar', 'shugar', 'sugr', 'glucose', 'hba1c', 'diabetes', 'madhumeh']) ? 'sugar'
      : has(t, ['bp', 'bi pi', 'pressure']) ? 'bp'
      : has(t, ['summary', 'saransh', 'doctor', 'sab']) ? 'summary'
      : has(t, MED) ? 'medicine'
      : has(t, SYMPTOM) ? 'symptom'
      : has(t, ['dose', 'missed', 'chhooti', 'chhuti', 'bhool']) ? 'doses'
      : 'report'
    return { ...base, intent: 'history', slots: { topic } }
  }
  if (has(t, REPORT)) return { ...base, intent: 'report' }

  const med = extractMedicine(text, ctx.myMeds)
  if ((med.name || med.nameOptions) && (has(t, MED) || med.dose !== undefined || med.times)) return { ...base, intent: 'medicine', slots: med }
  if (has(t, MED)) return { ...base, intent: 'medicine', slots: med }

  if (has(t, SYMPTOM)) {
    const slots: Record<string, any> = { complaint: text.trim() }
    const since = t.match(SINCE)
    if (since) slots.since = since[0].trim()
    return { ...base, intent: 'symptom', slots }
  }
  return { ...base, intent: 'unclear' }
}
