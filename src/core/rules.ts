// Built-in understanding for Hindi / English / Hinglish. Used when no AI key is set or the AI is down.
// Returns the same shape the AI returns, so the rest of the app doesn't care which one answered.
import { findConditions } from './diseases'
import { firstNumber, isRedFlag, norm, numbersIn } from './guards'
import { findMedicine, matchMedicine, medKey } from './meddir'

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
const DENY = ['nahi', 'nahin', 'nai', 'no', 'nope', 'galat', 'wrong', 'mat', 'cancel', 'rehne do', 'rahane do', 'chhodo', 'stop']
const CANCEL = ['cancel', 'rehne do', 'rahane do', 'chhodo', 'stop', 'band karo']
const UNDO = ['undo', 'galat hai', 'galat', 'wapas', 'vapas', 'hatao', 'mita do', 'delete last']
const HISTORY = ['kab', 'when', 'last', 'pichli', 'pichhli', 'pichhali', 'pichla', 'history', 'summary', 'saransh', 'itihas', 'what was', 'kya tha', 'kya thi', 'kaun', 'kaunsi', 'konsi', 'which', 'kya kya', 'list', 'batao kaun', 'kitni', 'kitne', 'how many']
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
// Everyday Hindi/English words that must never be read as a medicine name (the directory has 177,000 brands).
const STOP = new Set(`karo kar kariye kijiye karni karna subah subha raat rat khane khana khaana khake baad bad pahale pehle pahle
  tablet tablets medicine medicines dawai davai dava dawa davaiyan dawaiyan goli capsule syrup morning night evening afternoon
  after before food daily shaam sham dopahar meri mera mere apna apni lena leni lete leti leta liya lo jodo add roz rozana
  aur and with please mujhe lagta lagti hai hain mein men main ko ka ki ke se par pe bhi toh to ye yah wo vah din har baar bar
  wali wala vali vala dena dijiye chahiye abhi kal aaj sugar pressure doctor daktar dard nahi nahin haan han take taking have
  the my for one two three times once twice time day days raha rahi rahe hoon hun tha thi sath saath liye khali pet ek do
  teen char hello okay thik theek naam name list aati aata aate aayi hoti hota hote hui hua back body head leg hand
  since from ago aa ja jaati jata`.split(/\s+/))

const ORDINALS = [
  ['pehli', 'pahali', 'pahli', 'pehla', 'pahala', 'first', '1', 'ek', 'number ek'],
  ['dusri', 'doosri', 'dusra', 'doosra', 'second', '2', 'do'],
  ['teesri', 'tisri', 'tisari', 'teesra', 'third', '3', 'teen', 'tin'],
  ['chauthi', 'chautha', 'fourth', '4', 'char'],
  ['panchvi', 'paanchvi', 'panchva', 'fifth', '5', 'panch'],
]

const COUNT_WORDS = new Set(['goli', 'golian', 'goliyan', 'tablet', 'tablets', 'capsule', 'capsules', 'baar', 'bar', 'times', 'time',
  'chammach', 'spoon', 'drop', 'drops', 'boond'])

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
  const words = t.split(' ')
  let options: string[] | undefined, heard: string | undefined
  for (let i = 0; i < words.length; i++) {
    const w = words[i]
    if (w.length < 3 || STOP.has(w) || SYMPTOM.includes(w) || /\d/.test(w)) continue // symptom words are never medicine names
    // Two-word brands: "glycomet gp" → Glycomet-GP (exact matches only).
    const next = words[i + 1]
    if (next && !STOP.has(next) && !/\d/.test(next)) {
      const pair = findMedicine(`${w} ${next}`, 5, myMeds).sure
      if (pair && medKey(pair.name) === medKey(w + next)) { slots.name = pair.name; slots.heardName = `${w} ${next}`; break }
    }
    const m = findMedicine(w, 5, myMeds)
    if (m.sure) { slots.name = m.sure.name; slots.heardName = w; break }
    if (!options && w.length >= 4 && m.options.length) { options = m.options.map((o) => o.name); heard = w }
  }
  if (!slots.name && options) { slots.nameOptions = options; slots.heardName = heard }
  // The dose is the number next to "mg", else the first number that isn't a count ("2 goli", "do baar").
  const nums = numbersIn(text).filter((n) => !COUNT_WORDS.has(n.next))
  const dose = (nums.find((n) => n.next === 'mg') ?? nums[0])?.value
  if (dose !== undefined) slots.dose = dose
  const times = extractTimes(t)
  if (times.length) slots.times = times
  if (/(khan\w*|food|meal\w*|nashte|bhojan) ?(ke)? ?(baad|bad)|after (food|meal|eating)/.test(t)) slots.food = 'after'
  else if (/(khan\w*|food|meal\w*|nashte|bhojan) ?(ke|se)? ?(pehle|pahale|pahle)|before (food|meal|eating)|empty stomach|khali pet/.test(t)) slots.food = 'before'
  return slots
}

const SINCE = /((\d+|ek|do|teen|tin|char|panch|kal|parson|aaj) ?(din|dino|dinon|hafte|hafton|mahine|ghante|day|days|week|weeks|month|months|hour|hours)? ?se\b)|(since [a-z0-9 ]+)|(\d+ (day|days|week|weeks|month|months) ?(ago)?)/

// "dawai nahi li hai", "maine koi goli nahi li", "kuch nahi liya", "I haven't taken any medicine", "मैंने कोई दवा नहीं ली"
const NEGATION = ['nahi', 'nahin', 'nhi', 'na', 'no', 'not', 'never', 'nothing', 'none', 'haven t', 'have not', 'hasn t', 'didn t', 'did not', 'don t', 'do not']
const MED_OR_TAKE = ['dawai', 'dawaai', 'dawa', 'davai', 'dava', 'davaai', 'davaa', 'dawaa', 'dawaiyan', 'dawaiyaan', 'medicine', 'medicines', 'meds',
  'tablet', 'tablets', 'goli', 'goliyan', 'pill', 'pills', 'li', 'liya', 'liye', 'lee', 'leta', 'leti', 'lete', 'khayi', 'khaya', 'khai', 'khaai',
  'taken', 'take', 'took', 'taking', 'any']
// Symptom words that make an answer a real symptom even if it has a "no" in it ("sir dard nahi, bas thakan").
const SYMPTOM_WORDS = ['dard', 'pain', 'ache', 'bukhar', 'bukhaar', 'fever', 'khansi', 'cough', 'ulti', 'vomit', 'vomiting', 'chakkar', 'dizzy',
  'thakan', 'tired', 'kamzori', 'weak', 'weakness', 'jalan', 'burning', 'sujan', 'swelling', 'khujli', 'itching', 'dast', 'loose', 'motion',
  'headache', 'nausea', 'ghabrahat', 'jhanjhanahat', 'tingling', 'sardi', 'cold', 'zukam', 'jukam', 'neend', 'sleep', 'gas', 'acidity']
/**
 * "Any other symptoms?" answered with no: "nahi", "नहीं", "nahi ji", "aur kuch nahi", "koi aur takleef nahi hai", "bas", "nothing else".
 * Saved as "None", never as a symptom called "nahi".
 */
export function saysNoOther(text: string): boolean {
  const t = norm(text)
  if (!t) return false
  if (/^(ji |haan |nahi ji |ji nahi )?(nahi|nahin|nhi|nai|na|no|nope|none|nothing|nil|n a|bas|bas itna|bas itna hi|itna hi|bus|kuch nahi|kuch nahin|koi nahi|koi nahin|kuch bhi nahi|kuch bhi nahin|aur kuch nahi|aur kuch nahin|aur koi nahi|aur koi nahin|aur nahi|aur nahin|nothing else|no other|no others|nothing more|that s all|thats all)( hai| he| h| ji| sir| madam| bas)?$/.test(t)) return true
  // "koi aur takleef nahi hai", "no other problem", "aur koi dikkat nahi": a "no" about other symptoms, naming none
  return has(t, NEGATION) && has(t, ['aur', 'other', 'else', 'more', 'takleef', 'taklif', 'problem', 'problems', 'dikkat', 'pareshani', 'symptom', 'symptoms'])
    && !has(t, SYMPTOM_WORDS)
}

/** The answer says no medicine was (or is being) taken, and names none: saved as "None", never as a medicine. */
export function saysNoMedicine(text: string): boolean {
  const t = norm(text)
  if (!t) return false
  if (/^(nahi|nahin|nhi|na|no|none|nothing|kuch nahi|kuch nahin|koi nahi|koi nahin|nil|n a|na hai|nahi hai|nothing yet|not yet|abhi nahi|abhi tak nahi)$/.test(t)) return true
  if (!has(t, NEGATION) || !has(t, MED_OR_TAKE)) return false
  // "pata nahi kaun si dawai", "naam yaad nahi": they take something but don't know what, which is not "none"
  if (/\b(pata|malum|maloom|maalum|yaad|yad|bhool|bhul|know|remember|sure|idea|idk|naam|name|names)\b/.test(t)) return false
  return !extractMedicine(text, []).name // "paracetamol nahi li, crocin li" names a medicine: keep the words
}

function answerSlot(slot: string, text: string, t: string, ctx: Ctx): Record<string, any> {
  const none = has(t, ['nahi', 'nahin', 'no', 'none', 'nothing', 'kuch nahi', 'koi nahi']) && t.split(' ').length <= 4
  switch (slot) {
    case 'severity': {
      // "das mein se saat" / "7 out of 10": the scale is not the answer.
      const n = firstNumber(t.replace(/\b(das|10|ten) (mein|men|me) se\b|\bout of (10|ten)\b|\b(10|das) mein\b/g, ' '))
      return n !== undefined && n >= 1 && n <= 10 ? { severity: Math.round(n) } : {}
    }
    case 'other':
      return { other: none || saysNoOther(text) ? 'None' : text.trim() }
    case 'meds':
      return { meds: none || saysNoMedicine(text) ? 'None' : text.trim() }
    case 'name': {
      if (ctx.options?.length) {
        const nth = ORDINALS.findIndex((words) => has(t, words))
        if (nth >= 0 && ctx.options[nth]) return { name: ctx.options[nth] }
        const pick = matchMedicine(t.split(' ')[0], ctx.options).filter((o) => ctx.options!.includes(o))
        if (pick.length === 1) return { name: pick[0] }
      }
      return extractMedicine(text, ctx.myMeds)
    }
    case 'dose': {
      // Choosing from the usual strengths: "pehli" / "500".
      // An ordinal only when that is the whole reply ("pehli", "do wali"); "ek hazaar" / "do sau" are amounts.
      const bare = t.replace(/\b(wali|wala|vali|vala|number)\b/g, '').trim()
      const nth = ORDINALS.findIndex((words) => words.includes(bare))
      if (ctx.options?.length && nth >= 0 && ctx.options[nth]) return { dose: Number(ctx.options[nth]) }
      const n = firstNumber(text)
      return n !== undefined ? { dose: n } : {}
    }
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
    if (has(t, DENY) || t === 'na') return { ...base, intent: 'deny' }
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
  // A medicine needs a name we are sure of, or a medicine word ("dawai", "tablet", "add"). A mere sound-alike in a
  // symptom sentence ("do din se bukhar") must not turn it into a medicine.
  if (med.name && (has(t, MED) || med.dose !== undefined || med.times)) return { ...base, intent: 'medicine', slots: med }
  if (has(t, MED)) return { ...base, intent: 'medicine', slots: med }
  if (med.nameOptions && !has(t, SYMPTOM) && (med.dose !== undefined || med.times)) return { ...base, intent: 'medicine', slots: med }

  // A symptom word, or a known condition ("mujhe piliya ho gaya hai", "dama ki takleef").
  if (has(t, SYMPTOM) || findConditions(text).found.length) {
    const slots: Record<string, any> = { complaint: text.trim() }
    const since = t.match(SINCE)
    if (since) slots.since = since[0].trim()
    return { ...base, intent: 'symptom', slots }
  }
  return { ...base, intent: 'unclear' }
}

/**
 * The speech engine returns up to 3 guesses. Prefer, in order: one with a red flag (safety first),
 * one that names a medicine for certain, one that makes sense here; otherwise its first guess.
 */
export function pickBestHearing(alternatives: string[], ctx: Ctx): string {
  const list = alternatives.filter((a) => a && a.trim())
  if (list.length <= 1) return list[0] ?? ''
  const parsed = list.map((a) => ({ a, p: parseRules(a, ctx) }))
  // Several guesses with a medicine: the longest heard name is the most specific ("metformin" over "met").
  const named = parsed.filter(({ p }) => p.intent === 'medicine' && p.slots.name)
    .sort((x, y) => (y.p.slots.heardName ?? '').length - (x.p.slots.heardName ?? '').length)
  const pick = parsed.find(({ p }) => p.red_flag) ?? named[0] ?? parsed.find(({ p }) => p.intent !== 'unclear')
  return (pick ?? parsed[0]).a
}
