// New-user setup by voice: one question per field, each answer checked before moving on.
import { firstNumber, norm, numberize } from './guards'
import { conditionsFrom } from './diseases'
import { extractMedicine, saysNoMedicine } from './rules'
import type { Medicine } from './db'

export type Field = 'name' | 'age' | 'height' | 'weight' | 'conditions' | 'medications'
export const FIELDS: Field[] = ['name', 'age', 'height', 'weight', 'conditions', 'medications']
export const OPTIONAL = new Set<Field>(['height', 'weight', 'conditions', 'medications'])

export const ASK: Record<Field, [string, string]> = {
  name: ['What is your name?', 'आपका नाम क्या है?'],
  age: ['How old are you?', 'आपकी उम्र कितनी है?'],
  height: ['What is your height? For example, 5 feet 6 inches, or 168 centimetres.', 'आपकी लंबाई कितनी है? जैसे, 5 फ़ुट 6 इंच।'],
  weight: ['What is your weight in kilos?', 'आपका वज़न कितने किलो है?'],
  conditions: ['Do you have any medical conditions, like diabetes or BP? Say "no" if none.', 'क्या आपको कोई बीमारी है, जैसे शुगर या BP? न हो तो "नहीं" बोलिए।'],
  medications: ['Are you taking any medicines? Tell me their names, or say "no".', 'क्या आप कोई दवाई लेते हैं? उनके नाम बताइए, या "नहीं" बोलिए।'],
}
export const LABEL: Record<Field, [string, string]> = {
  name: ['Name', 'नाम'], age: ['Age', 'उम्र'], height: ['Height (cm)', 'लंबाई (cm)'], weight: ['Weight (kg)', 'वज़न (kg)'],
  conditions: ['Medical conditions', 'बीमारियाँ'], medications: ['Current medicines', 'अभी की दवाइयाँ'],
}
export const RETRY: Record<Field, [string, string]> = {
  name: ['Please tell me your name.', 'कृपया अपना नाम बताइए।'],
  age: ['Please say your age as a number, like 64.', 'कृपया उम्र नंबर में बताइए, जैसे 64।'],
  height: ['Please say your height, like 5 feet 6 inches.', 'कृपया लंबाई बताइए, जैसे 5 फ़ुट 6 इंच।'],
  weight: ['Please say your weight in kilos, like 70.', 'कृपया वज़न किलो में बताइए, जैसे 70।'],
  conditions: ['Please tell me your conditions, or say "no".', 'कृपया बीमारी बताइए, या "नहीं" बोलिए।'],
  medications: ['Please tell me the medicine names, or say "no".', 'कृपया दवाइयों के नाम बताइए, या "नहीं" बोलिए।'],
}

const NONE = /^(nahi|nahin|nai|na|no|none|nothing|kuch nahi|kuch nahin|koi nahi|koi nahin|nil)( hai| he| h)?$/

/** Saved when the person takes medicines but doesn't know their names: shown in their language, never matched as a medicine. */
export const MEDS_UNKNOWN = 'Takes medicines; names not known'
// "mujhe pata nahi", "naam yaad nahi", "मालूम नहीं", "bhool gaya", "I don't know", "idk", "not sure"…
const NOT_KNOWN = /\b(pata ?(nahi|nahin|nhi|na)|(nahi|nahin|nhi) ?pata|(malum|maloom|maalum|maaloom) ?(nahi|nahin|nhi)|(nahi|nahin|nhi) ?(malum|maloom|maalum|maaloom)|ya+d ?(nahi|nahin|nhi)|(nahi|nahin|nhi) ?ya+d|(bhul|bhool) ?(gaya|gayi|gai|gaye|jata|jati|jate)|don ?t know|do not know|dont know|didn ?t know|no idea|not sure|idk|i dunno|dunno|don ?t remember|do not remember|can ?t remember|cannot remember|forgot)\b/
/** The answer says they don't know (or can't remember) their medicines' names. */
export const namesNotKnown = (text: string) => NOT_KNOWN.test(numberize(norm(text)))

/** Turns a spoken or typed answer into a clean value, or null if it doesn't make sense for that field. */
export function parseField(f: Field, text: string): string | null {
  const raw = text.trim()
  const t = numberize(norm(raw))
  if (!raw) return null
  switch (f) {
    case 'name': {
      const name = raw
        .replace(/^(mera|meraa|my)\s+(naam|name)\s+(hai|is)?\s*/i, '')
        .replace(/^(i am|i'm|main|mai)\s+/i, '')
        .replace(/^मेरा नाम\s*/, '')
        .replace(/\s*(hai|है)\s*[.।]?$/i, '')
        .replace(/[.।!?]+$/, '')
        .trim()
      if (!/[\p{L}]/u.test(name) || name.length > 60) return null
      return name.replace(/\b[a-z]/g, (c) => c.toUpperCase())
    }
    case 'age': {
      const n = firstNumber(t)
      return n !== undefined && n >= 1 && n <= 120 ? String(Math.round(n)) : null
    }
    case 'height': {
      const ft = t.match(/(\d+(?:\.\d+)?) ?(feet|foot|fit|fut|ft|futa)\b ?(\d+)?/)
      if (ft) {
        const cm = Math.round(Number(ft[1]) * 30.48 + Number(ft[3] ?? 0) * 2.54)
        return cm >= 60 && cm <= 250 ? String(cm) : null
      }
      const n = firstNumber(t)
      if (n === undefined) return null
      if (n >= 60 && n <= 250) return String(Math.round(n)) // centimetres
      if (n >= 3 && n < 8) return String(Math.round(n * 30.48)) // "5.5" → feet
      return null
    }
    case 'weight': {
      const n = firstNumber(t)
      if (n === undefined) return null
      const kg = /\b(pound|pounds|lb|lbs)\b/.test(t) ? n * 0.4536 : n
      return kg >= 2 && kg <= 300 ? String(Math.round(kg)) : null
    }
    case 'conditions': // known conditions by sound ("sugar", "बीपी", "thairoid"), filler dropped; null = nothing usable, ask again
      return NONE.test(t) ? 'None' : conditionsFrom(raw.slice(0, 300))
    default: { // medications
      if (NONE.test(t) || saysNoMedicine(raw)) return 'None' // also "dawai nahi leta", "koi goli nahi"
      if (namesNotKnown(raw)) {
        // "Metformin leta hoon, baaki ke naam yaad nahi": keep the names it did hear, note the rest
        const named = medsFromText(raw).map((m) => m.name)
        return named.length ? `${named.join(', ')}; names of the others not known` : MEDS_UNKNOWN
      }
      return raw.slice(0, 300)
    }
  }
}

/** "Metformin 500 subah aur Amlodipine 5" → medicine records the reminders can use. */
export function medsFromText(text: string): Omit<Medicine, 'id' | 'createdAt'>[] {
  if (!text || text === 'None' || text === MEDS_UNKNOWN) return []
  const out: Omit<Medicine, 'id' | 'createdAt'>[] = []
  for (const part of norm(text).split(/,|;|\.| aur | and | or | tatha /)) {
    const m = extractMedicine(part, [])
    if (m.name && !out.some((x) => x.name === m.name)) out.push({ name: m.name, dose: m.dose ?? 0, times: m.times ?? [], food: m.food })
  }
  return out
}
