// Medicine-name directory: ~177,000 Indian brand names + ~1,650 generics (public/medicines.tsv),
// plus the person's own medicine list, which is always checked first.
import SHORT from '../data/medicines.json'
import { lev, norm } from './guards'

export interface Med { name: string; generic: string; mg?: number[] } // generic: "Metformin + Glimepiride", or '' for a generic itself; mg: usual strengths
export interface Learned { id: string; name: string; generic?: string; aliases: string[] }
export interface Match { sure?: Med; options: Med[] }

let common = 0 // entries[0..common) are generics, the short list and the most common brands

let entries: Med[] = (SHORT as string[]).map((name) => ({ name, generic: '' }))
common = entries.length
let keys: string[] = entries.map((e) => medKey(e.name))
let byName = new Map(entries.map((e) => [e.name.toLowerCase(), e]))
let learned: { med: Med; keys: string[] }[] = []

/** Sound-alike key, so spellings and Indian pronunciations of one name meet: metformeen / Metformin → "metformin". */
export function medKey(s: string): string {
  return norm(s)
    .replace(/[^a-z]/g, '')
    .replace(/ph/g, 'f').replace(/ck/g, 'k').replace(/[cq]/g, 'k').replace(/x/g, 'ks').replace(/z/g, 'j').replace(/w/g, 'v')
    .replace(/([kgtdb])h/g, '$1').replace(/ee/g, 'i').replace(/oo/g, 'u').replace(/y/g, 'i')
    .replace(/(.)\1+/g, '$1')
    .replace(/(.{4,})e$/, '$1')
}

/** Reads lines of public/medicines.tsv (see scripts/build-medicine-directory.py) into `list`. Generic lines come first in the file. */
function parseLines(lines: string[], generics: string[], list: Med[]) {
  const nums = (s?: string) => (s ? s.split(',').map(Number).filter((n) => n > 0) : [])
  for (const line of lines) {
    if (!line || line[0] === '#') continue
    if (line[0] === '=') {
      const [name, mg] = line.slice(1).split('\t')
      generics.push(name)
      list.push({ name, generic: '', mg: nums(mg) })
      continue
    }
    const [name, ids, mg] = line.split('\t')
    list.push({ name, generic: ids ? ids.split(',').map((i) => generics[Number(i)]).filter(Boolean).join(' + ') : '', mg: nums(mg) })
  }
}

// Generics and the short list first: on equal scores, they win over obscure brands.
const genericsFirst = (list: Med[]) => [...list.filter((m) => !m.generic), ...list.filter((m) => m.generic)]

function parseDirectory(text: string): Med[] {
  const list: Med[] = []
  parseLines(text.split('\n'), [], list)
  return genericsFirst(list)
}

/** Switches matching to the new entries in one step, so a half-built directory is never used. */
function switchDirectory(list: Med[], listKeys: string[]): number {
  const map = new Map<string, Med>()
  for (const e of list) if (!map.has(e.name.toLowerCase())) map.set(e.name.toLowerCase(), e)
  entries = list
  keys = listKeys
  common = list.filter((m) => !m.generic).length + 5000
  byName = map
  return list.length
}

export function loadDirectory(text: string): number {
  const list = parseDirectory(text)
  return switchDirectory(list, list.map((e) => medKey(e.name)))
}

const breathe = () => new Promise((r) => setTimeout(r))

/** Same as loadDirectory, but reads and builds keys in slices so the page never freezes (~0.7 s of work in one go). */
async function loadDirectoryGently(text: string): Promise<number> {
  const lines = text.split('\n')
  const generics: string[] = []
  const raw: Med[] = []
  for (let i = 0; i < lines.length; i += 20000) {
    parseLines(lines.slice(i, i + 20000), generics, raw)
    await breathe()
  }
  const list = genericsFirst(raw)
  const listKeys: string[] = []
  for (let i = 0; i < list.length; i += 20000) {
    for (const e of list.slice(i, i + 20000)) listKeys.push(medKey(e.name))
    await new Promise((r) => setTimeout(r))
  }
  return switchDirectory(list, listKeys)
}

let loading: Promise<number> | null = null
export const fetchDirectory = () =>
  (loading ??= fetch('/medicines.tsv').then((r) => (r.ok ? r.text() : Promise.reject(r.status))).then(loadDirectoryGently)
    .catch(() => { loading = null; return 0 })) // the short built-in list keeps working offline

export const directorySize = () => entries.length
/**
 * Strengths this medicine is usually sold in (mg), most common first; [] when unknown.
 * A single-ingredient brand also accepts its ingredient's strengths (brand names list only some).
 */
export function usualStrengths(name: string): number[] {
  const m = lookup(name)
  const own = m.mg ?? []
  const single = m.generic && !m.generic.includes(' + ') ? lookup(m.generic).mg ?? [] : []
  return [...new Set([...own, ...single])]
}

export const lookup = (name: string): Med => byName.get(name.toLowerCase()) ?? { name, generic: '' }

/** The person's own medicines (and how they said them) are matched before the directory. */
export function setLearned(list: { name: string; generic?: string; aliases?: string[] }[]) {
  learned = list.map((l) => ({
    med: { name: l.name, generic: l.generic ?? lookup(l.name).generic },
    keys: [l.name, ...(l.aliases ?? [])].map(medKey).filter((k) => k.length >= 3),
  }))
}

/** A brand named like a misspelling of its own single ingredient ("Glimepride" → Glimepiride) means the ingredient. */
function asGeneric(m: Med): Med {
  if (!m.generic || m.generic.includes(' + ') || m.generic === m.name) return m
  return dist(medKey(m.name), medKey(m.generic)) <= 0.2 ? lookup(m.generic) : m
}

const dist = (a: string, b: string) => lev(a, b) / Math.max(a.length, b.length)

/** Finds a spoken or typed medicine name. `sure` when confident; otherwise up to `limit` options to choose from. */
export function findMedicine(heard: string, limit = 5, extra: string[] = []): Match {
  const k = medKey(heard)
  if (k.length < 3) return { options: [] }
  const mine = [...learned, ...extra.map((n) => ({ med: lookup(n), keys: [medKey(n)] }))]

  // 1 · The person's own list: exact, then close (it is short, so a looser match is safe).
  const own = mine.map((l) => ({ med: l.med, d: Math.min(...l.keys.map((x) => dist(k, x))) })).filter((x) => x.d <= 0.4).sort((a, b) => a.d - b.d)
  if (own.length && (own[0].d === 0 || own.length === 1 || own[1].d - own[0].d >= 0.1)) return { sure: own[0].med, options: [own[0].med] }

  // 2 · The directory. Only names of similar length that share the first or second sound are compared.
  const max = k.length <= 5 ? 0.2 : 0.34
  // Hindi script adds an "a" between consonants (मेटफॉर्मिन → "metaformin"): also try without it.
  const k2 = k.replace(/([^aeiou])a(?=[^aeiou])/g, '$1')
  const found: { med: Med; d: number; score: number }[] = []
  const seen = new Set<string>()
  for (let i = 0; i < entries.length; i++) {
    const key = keys[i]
    if (Math.abs(key.length - k.length) > Math.max(2, k.length * 0.3)) continue
    if (key[0] !== k[0] && key[1] !== k[1]) continue
    const d = key === k || key === k2 ? 0 : dist(k, key)
    if (d > max || seen.has(key)) continue
    seen.add(key)
    // Well-known names rank a little higher than obscure brands at a similar distance.
    found.push({ med: entries[i], d, score: d - (i < common ? 0.08 : 0) + i * 1e-9 })
  }
  found.sort((a, b) => (a.d === 0 ? -1 : 0) - (b.d === 0 ? -1 : 0) || a.score - b.score)
  const options = [...own.map((o) => o.med), ...found.map((f) => f.med)].filter((m, i, all) => all.findIndex((x) => x.name === m.name) === i).slice(0, limit)
  // Sure only on an exact match, or a clear winner for a longer word (short everyday words must not become medicines).
  if (!own.length && found.length && (found[0].d === 0 || (k.length > 5 && found[0].d <= 0.2 && (found[1]?.d ?? 1) - found[0].d >= 0.12))) {
    return { sure: asGeneric(found[0].med), options }
  }
  return { options }
}

/** Typing in the directory search box: names starting with what was typed, then sound-alikes. */
export function searchDirectory(q: string, limit = 8): Med[] {
  const k = medKey(q)
  if (k.length < 2) return []
  const own = learned.filter((l) => l.keys.some((x) => x.startsWith(k))).map((l) => l.med)
  const starts: Med[] = []
  for (let i = 0; i < entries.length && starts.length < limit; i++) if (keys[i].startsWith(k)) starts.push(entries[i])
  const fuzzy = starts.length < limit && k.length >= 4 ? findMedicine(q, limit).options : []
  return [...own, ...starts, ...fuzzy].filter((m, i, all) => all.findIndex((x) => x.name === m.name) === i).slice(0, limit)
}

/** Kept for the rest of the app: one name = confident, several = ask the person to choose. */
export function matchMedicine(word: string, extra: string[] = []): string[] {
  const m = findMedicine(word, 5, extra)
  return m.sure ? [m.sure.name] : m.options.map((o) => o.name)
}
