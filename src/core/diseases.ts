// Finds the conditions a person names in a spoken or typed answer, by sound, and drops the rest of the sentence:
// "mujhe sugar hai aur thoda BP bhi, thyroid nahi" → Diabetes, High blood pressure.
import { DISEASES } from '../data/diseases'
import { lev, norm, numberize } from './guards'

export interface Disease { name: string; hindi: string }
export interface Found {
  found: Disease[] // conditions the person has, in the order said
  negated: Disease[] // conditions they said they don't have ("thyroid nahi")
  unknown: string[] // parts that name no known condition but aren't filler either (kept, so a rare condition isn't lost)
  family: Disease[] // conditions of someone else ("mere papa ko sugar hai"): not saved as the person's own
  pain: string[] // conditions said with their pain ("pathri ka dard"), with keepRest
}
// Words that are symptoms in themselves: kept next to a condition when reading a symptom ("piliya ke saath ulti").
const SYMPTOM_WORDS = new Set(`dard pain ache bukhar bukhaar fever khansi cough ulti vomit vomiting chakkar dizzy dizziness thakan
  thakaan tired tiredness kamzori weakness jalan burning sujan soojan swelling khujli itching dast diarrhoea diarrhea headache nausea
  ghabrahat jhanjhanahat tingling sardi cold zukam jukam khoon bleeding`.split(/\s+/))
const PAIN = new Set(['dard', 'pain', 'ache'])

/** Sound key, so spellings and pronunciations of one word meet: shugar / sugar, thairoid / thyroid, gathia / gathiya. */
export function soundKey(word: string): string {
  return word.replace(/[^a-z0-9]/g, '')
    .replace(/ph/g, 'f').replace(/ck/g, 'k').replace(/[cq]/g, 'k').replace(/x/g, 'ks').replace(/z/g, 'j').replace(/w/g, 'v')
    .replace(/([kgtdb])h/g, '$1').replace(/sh/g, 's').replace(/ee/g, 'i').replace(/oo/g, 'u').replace(/y/g, 'i')
    .replace(/(.)\1+/g, '$1')
}
// Hindi script adds an "a" between consonants (थायराइड → "thayaraid"): also compare without it.
const dropSchwa = (k: string) => k.replace(/([^aeiou0-9])a(?=[^aeiou0-9])/g, '$1')
const words = (s: string) => numberize(norm(s)).split(' ').filter(Boolean)

// Filler around a condition: "mujhe … hai", "doctor ne bataya", "… ki bimari", "thoda … bhi".
const NOISE = new Set(`mujhe mujhko muje mujh mere meri mera hum hame hamein humein main mai mein me ko ki ka ke kii
  hai hain he h hu hoon hun tha thi the hota hoti hote ho hua hui hue gaya gayi gaye gai raha rahi rahe rehta rehti rahta rahti
  chal chalti chalta bhi aur and or also i im have has had having got my a an the of with from in on for is are was were been
  problem problems issue issues bimari bimaari beemari bimariyan bimariya rog disease diseases condition conditions taklif takleef
  pareshani thoda thodi thode bahut bohot kaafi kafi kuch sa si se pehle pahle purani purana puraani doctor daktar dr ne bola boli
  bataya batayi kaha kahi diagnosed diagnosis detected patient mareez marij wala wali wale ji haan han yes please umm um uh hmm
  like jaise tarah sirf bas abhi kabhi already since saal sal years year mahine month din dawai dawa davai medicine ilaj treatment
  meri mere unko usko apko aapko jo vo woh yeh ye aate aati aata aaye lagta lagti lagte rehti rehte theek thik thiik achha accha
  acha achhi acchi sab normal fine ok okay khaas khas dono only bus bachpan childhood shuru saath sath along
  kal parso parson aaj abhi subah shaam raat hafte hafta hafton week weeks days day dino dinon ghante hours ago
  aa aaya aayi aaye jata jati jate jaata jaati lag lagi laga`.split(/\s+/))
// Small words that may sit inside a condition's name: "heart ka problem" = "heart problem", "BP thoda low" = "BP low".
const LINK = new Set(['ka', 'ki', 'ke', 'kii', 'ko', 'mein', 'me', 'se', 'thoda', 'thodi', 'thode', 'bahut', 'bohot', 'hi', 'bhi', 'mai', 'main'])
// Phrases that contain a condition's word but are not a condition.
const NOT_A_CONDITION = /\b(sugar ?free|sugarless|blood test|bp machine|bp check|sugar check|sugar test)\b/g
// Someone else's condition: family history, not the person's own.
const OTHERS = new Set(`papa pappa pitaji pita father dad daddy mummy mummi mammi mom mother maa mata mataji bhai brother behen behan bahan sister
  dada dadi nana nani grandfather grandmother family gharwale ghar parivar wife patni husband pati beta beti son daughter chacha chachi
  mama mami bua tau tayi uncle aunty aunt relative rishtedar`.split(/\s+/))
const NEG = new Set(['nahi', 'nahin', 'nai', 'nahi', 'no', 'not', 'never', 'na', 'none'])
const NEG_BEFORE = new Set(['no', 'not', 'na', 'never'])
const SPLIT = new Set(['aur', 'and', 'or', 'tatha', 'evam', 'plus', 'phir', 'also'])

interface Form { key: string; plain: string; disease: Disease; size: number }
const linkless = (ws: string[]) => ws.filter((w, i) => i === 0 || i === ws.length - 1 || !LINK.has(w))
const forms: Form[] = []
const exact = new Map<string, Form>()
let longest = 1
for (const line of DISEASES.split('\n')) {
  const [name, hindi, spoken] = line.split('|').map((x) => x?.trim())
  if (!name || !spoken) continue
  const disease = { name, hindi }
  for (const said of [name, ...spoken.split(',')]) {
    const ws = words(said)
    const key = ws.map(soundKey).join('')
    if (key.length < 2) continue
    const form = { key, plain: dropSchwa(key), disease, size: ws.length }
    forms.push(form)
    longest = Math.max(longest, ws.length + 2) // +2: a word split in two by the speech engine, or a small word inside
    const short = linkless(ws).map(soundKey).join('')
    for (const k of [form.key, form.plain, short, dropSchwa(short)]) if (!exact.has(k)) exact.set(k, form)
  }
}
export const diseaseCount = () => new Set(forms.map((f) => f.disease.name)).size
export const allDiseases = (): Disease[] => [...new Map(forms.map((f) => [f.disease.name, f.disease])).values()]

const dist = (a: string, b: string) => lev(a, b) / Math.max(a.length, b.length)

/** The best condition starting at token i: an exact sound match first (longest wins), then a close one. */
function matchAt(ws: string[], ks: string[], i: number): { disease: Disease; size: number } | null {
  for (let n = Math.min(longest, ws.length - i); n >= 1; n--) {
    const key = ks.slice(i, i + n).join('')
    const short = linkless(ws.slice(i, i + n)).map(soundKey).join('')
    const hit = exact.get(key) ?? exact.get(dropSchwa(key)) ?? exact.get(short) ?? exact.get(dropSchwa(short))
    if (hit && key.length >= 2) return { disease: hit.disease, size: n }
  }
  // Close matches only for longer words, and never across filler at the edges ("mujhe dama hai" is not one word).
  if (NOISE.has(ws[i]) || NEG.has(ws[i])) return null
  let best: { disease: Disease; size: number; d: number } | null = null
  for (let n = Math.min(longest, ws.length - i); n >= 1; n--) {
    if (NOISE.has(ws[i + n - 1]) || NEG.has(ws[i + n - 1])) continue
    const key = ks.slice(i, i + n).join('')
    if (key.length < 6) continue
    const max = key.length >= 9 ? 0.25 : 0.2
    for (const f of forms) {
      // Same number of words: "bachpan" must not be heard as "back pain"
      if (f.size !== n || f.key.length < 6 || Math.abs(f.key.length - key.length) > Math.max(2, key.length * 0.3)) continue
      const d = Math.min(dist(key, f.key), dist(dropSchwa(key), f.plain))
      if (d <= max && (!best || d < best.d)) best = { disease: f.disease, size: n, d }
    }
  }
  return best
}

/**
 * Every condition named in `text`, the ones denied, and any part that names something unknown. Filler is dropped.
 * `keepRest`: also keep the other words said alongside a condition ("piliya ke saath ulti" → Jaundice + "Ulti"), for symptoms.
 */
export function findConditions(text: string, keepRest = false): Found {
  const ws = words(text.replace(/[,;।|/]|\.(?=\s|$)/g, ' aur ')).join(' ').replace(NOT_A_CONDITION, ' ').split(' ').filter(Boolean)
  const ks = ws.map(soundKey)
  const hits: { disease: Disease; start: number; end: number }[] = []
  for (let i = 0; i < ws.length;) {
    const m = SPLIT.has(ws[i]) ? null : matchAt(ws, ks, i)
    if (m) { hits.push({ disease: m.disease, start: i, end: i + m.size }); i += m.size } else i++
  }
  const out: Found = { found: [], negated: [], unknown: [], family: [], pain: [] }
  // The part of the sentence each word belongs to (parts are separated by "aur", "and", commas…).
  const partOf: number[] = []
  ws.reduce((p, w, i) => (partOf[i] = SPLIT.has(w) ? p + 1 : p, partOf[i]), 0)
  const othersIn = new Set(ws.map((w, i) => (OTHERS.has(w) ? partOf[i] : -1)).filter((p) => p >= 0))
  hits.forEach((h, n) => {
    const nextStart = hits[n + 1]?.start ?? ws.length
    const after = ws.slice(h.end, Math.min(nextStart, h.end + 3))
    const until = after.findIndex((w) => SPLIT.has(w))
    const near = until < 0 ? after : after.slice(0, until)
    const denied = near.some((w) => NEG.has(w)) || NEG_BEFORE.has(ws[h.start - 1] ?? '')
    const list = othersIn.has(partOf[h.start]) ? out.family : denied ? out.negated : out.found
    if (!list.some((d) => d.name === h.disease.name)) list.push(h.disease)
  })
  // A part of the sentence (between "aur", commas…) with no known condition: keep its real words, drop the filler.
  // A part with a condition: nothing else, or (keepRest) only the symptom words said with it.
  let part: string[] = [], partHasHit = false
  const flush = () => {
    const kept = partHasHit ? (keepRest ? part.filter((w) => SYMPTOM_WORDS.has(w)) : []) : part
    const phrase = kept.join(' ')
    if (phrase.replace(/[^a-z]/g, '').length >= 3) out.unknown.push(phrase[0].toUpperCase() + phrase.slice(1))
    part = []; partHasHit = false
  }
  for (let i = 0; i < ws.length; i++) {
    if (SPLIT.has(ws[i])) { flush(); continue }
    if (hits.some((h) => i >= h.start && i < h.end)) { partHasHit = true; continue }
    if (NEG.has(ws[i]) || OTHERS.has(ws[i])) { partHasHit = true; continue } // a denial, or someone else's: not a condition
    if (keepRest && PAIN.has(ws[i])) {
      // "pathri ka dard", "migraine ka dard": the condition's own pain, not a separate symptom
      let j = i - 1
      while (j >= 0 && LINK.has(ws[j])) j--
      const owner = hits.find((h) => h.end - 1 === j && out.found.includes(h.disease))
      if (owner) { if (!out.pain.includes(owner.disease.name)) out.pain.push(owner.disease.name); continue }
    }
    if (!NOISE.has(ws[i])) part.push(ws[i])
  }
  flush()
  return out
}

/** The conditions answer as it is saved: "Diabetes, High blood pressure"; 'None' if they named none; null if nothing usable. */
export function conditionsFrom(text: string): string | null {
  const c = findConditions(text)
  if (!c.found.length && c.negated.length) return 'None' // "sugar nahi hai"
  const all = [...c.found.map((d) => d.name), ...c.unknown]
  return all.length ? all.join(', ') : null
}

/**
 * A symptom answer with any condition it names put by its proper name, the person's other words kept:
 * "mujhe do din se piliya hai aur pet mein dard" → "Jaundice, Pet dard". Unchanged when it names no condition
 * (or only denies one, or names someone else's), so ordinary symptoms keep the person's own words.
 */
export function nameConditions(text: string): string {
  if (typeof text !== 'string' || !text.trim() || text === 'None') return text
  const c = findConditions(text, true)
  if (!c.found.length) return text
  return [...c.found.map((d) => (c.pain.includes(d.name) ? `${d.name} (pain)` : d.name)), ...c.unknown].join(', ')
}

const HINDI = new Map(allDiseases().map((d) => [d.name, d.hindi]))
/** For saying back: condition names in Hindi when speaking Hindi ("Jaundice, Ulti" → "पीलिया, Ulti"); other words as they are. */
export function conditionsIn(text: string, lang: 'hi' | 'en'): string {
  if (lang === 'en' || typeof text !== 'string') return text
  return text.split(', ').map((part) => {
    const pain = part.endsWith(' (pain)')
    const name = pain ? part.slice(0, -7) : part
    const hindi = HINDI.get(name)
    return hindi ? `${hindi}${pain ? ' (दर्द)' : ''}` : part
  }).join(', ')
}
