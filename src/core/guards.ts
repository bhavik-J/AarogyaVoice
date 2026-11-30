// Deterministic checks that never depend on the AI: safety, numbers, fuzzy names, ranges.
import MEDS from '../data/medicines.json'

export const MEDICINES: string[] = MEDS

// Red-flag phrases (Devanagari, romanised Hindi, English). Checked before anything else.
const RED_FLAGS = [
  'chest pain', 'heart attack', 'breathless', 'can\'t breathe', 'cannot breathe', 'not able to breathe',
  'fainted', 'fainting', 'unconscious', 'passed out', 'stroke',
  'seene mein dard', 'seene me dard', 'sine men dard', 'sine mein dard', 'chhati mein dard', 'chhati men dard',
  'chhaati', 'saans nahi', 'saans nahin', 'sans nahi', 'sans nahin', 'saans lene mein', 'sans lene men',
  'saans phool', 'sans fool', 'behosh', 'behoshi',
  'सीने में दर्द', 'छाती में दर्द', 'सांस नहीं', 'साँस नहीं', 'सांस लेने में', 'साँस लेने में', 'सांस फूल', 'साँस फूल', 'बेहोश',
]

export function isRedFlag(text: string): boolean {
  const t = text.toLowerCase()
  const r = translit(t)
  return RED_FLAGS.some((p) => t.includes(p) || r.includes(p))
}

// --- Devanagari → Latin (rough, good enough for keyword and fuzzy matching) ---
const V: Record<string, string> = { 'अ': 'a', 'आ': 'a', 'इ': 'i', 'ई': 'i', 'उ': 'u', 'ऊ': 'u', 'ए': 'e', 'ऐ': 'ai', 'ओ': 'o', 'औ': 'au', 'ऋ': 'ri', 'ऑ': 'o' }
const M: Record<string, string> = { 'ा': 'a', 'ि': 'i', 'ी': 'i', 'ु': 'u', 'ू': 'u', 'े': 'e', 'ै': 'ai', 'ो': 'o', 'ौ': 'au', 'ॉ': 'o', 'ॅ': 'e', 'ृ': 'ri' }
const C: Record<string, string> = {
  'क': 'k', 'ख': 'kh', 'ग': 'g', 'घ': 'gh', 'ङ': 'n', 'च': 'ch', 'छ': 'chh', 'ज': 'j', 'झ': 'jh', 'ञ': 'n',
  'ट': 't', 'ठ': 'th', 'ड': 'd', 'ढ': 'dh', 'ण': 'n', 'त': 't', 'थ': 'th', 'द': 'd', 'ध': 'dh', 'न': 'n',
  'प': 'p', 'फ': 'f', 'ब': 'b', 'भ': 'bh', 'म': 'm', 'य': 'y', 'र': 'r', 'ल': 'l', 'व': 'v', 'श': 'sh',
  'ष': 'sh', 'स': 's', 'ह': 'h', 'क़': 'q', 'ख़': 'kh', 'ग़': 'g', 'ज़': 'z', 'ड़': 'r', 'ढ़': 'rh', 'फ़': 'f',
}
const NUKTA = '़', VIRAMA = '्'
const NUKTA_SOUND: Record<string, string> = { 'क': 'q', 'ख': 'kh', 'ग': 'g', 'ज': 'z', 'ड': 'r', 'ढ': 'rh', 'फ': 'f' }

export function translit(s: string): string {
  const ch = [...s.normalize('NFC')]
  let out = ''
  for (let i = 0; i < ch.length; i++) {
    const c = ch[i]
    if (c === NUKTA) continue
    if (C[c]) {
      const dotted = ch[i + 1] === NUKTA ? NUKTA_SOUND[c] : undefined // ज़ → z, फ़ → f
      if (dotted !== undefined) i++
      out += dotted ?? C[c]
      const n = ch[i + 1]
      if (n && M[n]) { out += M[n]; i++ }
      else if (n === VIRAMA) i++
      else if (n && (C[n] || V[n] || n === 'ं' || n === 'ँ')) out += 'a' // schwa kept mid-word, dropped at word end
    } else if (V[c]) out += V[c]
    else if (c === 'ं' || c === 'ँ') out += 'n'
    else if (c === 'ः') out += 'h'
    else if (c >= '०' && c <= '९') out += String(c.charCodeAt(0) - 0x0966)
    else if (c === '।') out += '.'
    else if (M[c]) out += M[c]
    else out += c
  }
  return out
}

/** Lower-case, Latin-only version of an utterance used by every keyword match. */
export const norm = (s: string) => translit(s.toLowerCase()).replace(/[^a-z0-9.%\s]/g, ' ').replace(/\s+/g, ' ').trim()

// --- Fuzzy medicine matching ---
export function lev(a: string, b: string): number {
  const d = Array.from({ length: b.length + 1 }, (_, i) => i)
  for (let i = 1; i <= a.length; i++) {
    let prev = d[0]
    d[0] = i
    for (let j = 1; j <= b.length; j++) {
      const tmp = d[j]
      d[j] = Math.min(d[j] + 1, d[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1))
      prev = tmp
    }
  }
  return d[b.length]
}

/** Best medicine names for a spoken word. One name = confident; two = ask "A ya B?". */
export function matchMedicine(word: string, extra: string[] = []): string[] {
  const w = norm(word)
  if (w.length < 4) return []
  const names = [...new Set([...extra, ...MEDICINES])]
  const scored = names
    .map((n) => ({ n, d: lev(w, n.toLowerCase()) / Math.max(n.length, w.length) }))
    .filter((x) => x.d <= 0.34)
    .sort((a, b) => a.d - b.d)
  if (!scored.length) return []
  if (scored[0].d === 0) return [scored[0].n]
  const close = scored.filter((x) => x.d - scored[0].d < 0.1).slice(0, 2)
  return close.map((x) => x.n)
}

// --- Numbers read back both ways ---
const HI_SMALL: Record<number, string> = {
  1: 'एक', 2: 'दो', 3: 'तीन', 4: 'चार', 5: 'पाँच', 6: 'छह', 7: 'सात', 8: 'आठ', 9: 'नौ', 10: 'दस',
  12: 'बारह', 15: 'पंद्रह', 20: 'बीस', 25: 'पच्चीस', 30: 'तीस', 40: 'चालीस', 50: 'पचास', 60: 'साठ',
  70: 'सत्तर', 75: 'पचहत्तर', 80: 'अस्सी', 90: 'नब्बे',
}
const HI_SPECIAL: Record<number, string> = { 100: 'सौ', 150: 'डेढ़ सौ', 250: 'ढाई सौ', 1000: 'एक हज़ार' }

export function hindiNumber(n: number): string {
  if (HI_SPECIAL[n]) return HI_SPECIAL[n]
  if (HI_SMALL[n]) return HI_SMALL[n]
  const h = Math.floor(n / 100), r = n % 100
  if (n < 1000 && HI_SMALL[h] && (r === 0 || HI_SMALL[r])) return `${HI_SMALL[h]} सौ${r ? ' ' + HI_SMALL[r] : ''}`
  return String(n) // shortcut: covers common doses only, extend the table for rarer numbers
}

const ONES = ['', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve',
  'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen']
const TENS = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety']

export function englishNumber(n: number): string {
  if (!Number.isInteger(n) || n < 0 || n >= 10000) return String(n)
  if (n === 0) return 'zero'
  const parts: string[] = []
  if (n >= 1000) { parts.push(ONES[Math.floor(n / 1000)] + ' thousand'); n %= 1000 }
  if (n >= 100) { parts.push(ONES[Math.floor(n / 100)] + ' hundred'); n %= 100 }
  if (n >= 20) { parts.push(TENS[Math.floor(n / 10)] + (n % 10 ? '-' + ONES[n % 10] : '')); n = 0 }
  if (n > 0) parts.push(ONES[n])
  return parts.join(' ')
}

export const bothWays = (n: number) => `${hindiNumber(n)}, ${englishNumber(n)}`

// Spoken number words → digits (for severity and doses said in words).
const WORD_NUM: Record<string, number> = {
  ek: 1, do: 2, teen: 3, tin: 3, char: 4, chaar: 4, panch: 5, paanch: 5, chhah: 6, chhe: 6, chhai: 6, che: 6,
  sat: 7, saat: 7, ath: 8, aath: 8, nau: 9, das: 10, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6,
  seven: 7, eight: 8, nine: 9, ten: 10,
}

/** "panch fut chhah inch" → "5 fut 6 inch" (text must already be normalised). */
export const numberize = (t: string) => t.split(' ').map((w) => (WORD_NUM[w] !== undefined ? String(WORD_NUM[w]) : w)).join(' ')

export function firstNumber(text: string): number | undefined {
  const t = norm(text)
  const m = t.match(/\d+(\.\d+)?/)
  if (m) return Number(m[0])
  const words = t.split(' ')
  for (let i = 0; i < words.length; i++) {
    const w = words[i]
    if (WORD_NUM[w] !== undefined) {
      if (words[i + 1] === 'sau' || words[i + 1] === 'hundred') return WORD_NUM[w] * 100
      return WORD_NUM[w]
    }
  }
  return undefined
}

// --- Lab ranges (from the report itself) ---
export type Flag = 'high' | 'low' | 'normal'
export function flag(value: number, lo?: number, hi?: number): Flag {
  if (hi !== undefined && value > hi) return 'high'
  if (lo !== undefined && value < lo) return 'low'
  return 'normal'
}

/** Speech engines sometimes report 0 when they don't know; treat that as unknown, not low. */
export const lowConfidence = (c: number) => c > 0 && c < 0.7
