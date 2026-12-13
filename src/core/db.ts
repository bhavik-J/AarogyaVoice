// All records live in IndexedDB on this device. No accounts, no cloud database.
import { openDB, type IDBPDatabase } from 'idb'
import type { TimeSlot } from './rules'
import { demoData } from '../data/demo'

export interface Profile { id: 'me'; name: string; age: number; heightCm?: number; weightKg?: number; conditions: string[]; medicationsText?: string; lastBackupAt?: number }
export interface ProfileMeta { id: string; name: string; createdAt: number }
export interface SymptomEntry { id: string; createdAt: number; complaint: string; since: string; severity: number; other: string; meds: string; medsPhoto?: Blob }
export interface Medicine { id: string; createdAt: number; name: string; dose: number; times: TimeSlot[]; food?: 'after' | 'before' }
export interface DoseLog { id: string; createdAt: number; medId: string; date: string; slot: TimeSlot; status: 'taken' | 'missed' }
export interface LabReport { id: string; createdAt: number; title: string; fileName?: string; file?: Blob }
export interface LabValue { id: string; createdAt: number; reportId: string; name: string; value: number; unit: string; lo?: number; hi?: number }
/** A medicine name this person uses, and the ways they have said it, so it is recognised next time. */
export interface MyMedicine { id: string; createdAt: number; name: string; generic?: string; aliases: string[] }
export interface SaveEvent { id: string; createdAt: number; store: Store; recordIds: string[]; extra?: { store: Store; ids: string[] }[]; restore?: { store: Store; recs: any[] }[] }

export interface Data {
  profile: Profile | undefined
  symptoms: SymptomEntry[]
  medicines: Medicine[]
  doseLogs: DoseLog[]
  labReports: LabReport[]
  labValues: LabValue[]
  vocab: MyMedicine[]
}
export type Store = 'profile' | 'symptoms' | 'medicines' | 'doseLogs' | 'labReports' | 'labValues' | 'events' | 'vocab'
const STORES: Store[] = ['profile', 'symptoms', 'medicines', 'doseLogs', 'labReports', 'labValues', 'events', 'vocab']

// Each person on this phone gets their own database; the demo patient keeps the original one.
export const DEMO_ID = 'demo'
const dbName = (id: string) => (id === DEMO_ID ? 'aarogyavoice' : `aarogyavoice-${id}`)
let current = DEMO_ID
let dbp: Promise<IDBPDatabase> | null = null
const db = () =>
  (dbp ??= openDB(dbName(current), 3, {
    upgrade(d, old, _new, tx) {
      for (const s of STORES) if (!d.objectStoreNames.contains(s)) d.createObjectStore(s, { keyPath: 'id' }) // v2 added 'vocab'
      if (old < 1 && current === DEMO_ID) for (const [store, rows] of Object.entries(demoData())) for (const r of rows as any[]) tx.objectStore(store as Store).put(r)
      // v3: the demo patient was renamed from "Sharma ji" to "Dadi"; rename it in demo data a browser already has
      if (old >= 1 && old < 3 && current === DEMO_ID) {
        const store = tx.objectStore('profile')
        void store.get('me').then((p: any) => { if (p?.name === 'Sharma ji') return store.put({ ...p, name: 'Dadi' }) })
      }
    },
  }))

/** Switches every read and write to this person's records. */
export function useProfile(id: string) {
  if (id === current) return
  dbp?.then((d) => d.close())
  current = id
  dbp = null
}

const index = () => openDB('aarogyavoice-profiles', 1, { upgrade: (d) => { d.createObjectStore('profiles', { keyPath: 'id' }) } })

export async function listProfiles(): Promise<ProfileMeta[]> {
  const saved = ((await (await index()).getAll('profiles')) as ProfileMeta[]).sort((a, b) => b.createdAt - a.createdAt)
  return [...saved, { id: DEMO_ID, name: 'Dadi (demo)', createdAt: 0 }]
}

export async function createProfile(p: Omit<Profile, 'id'>, meds: Omit<Medicine, 'id' | 'createdAt'>[]): Promise<string> {
  const id = uid()
  await (await index()).put('profiles', { id, name: p.name, createdAt: Date.now() })
  useProfile(id)
  const d = await db()
  const tx = d.transaction(['profile', 'medicines', 'vocab'], 'readwrite')
  tx.objectStore('profile').put({ id: 'me', ...p })
  for (const m of meds) {
    tx.objectStore('medicines').put({ id: uid(), createdAt: Date.now(), ...m })
    tx.objectStore('vocab').put({ id: uid(), createdAt: Date.now(), name: m.name, aliases: [] })
  }
  await tx.done
  return id
}

/** Deletes this person's records from the phone. The demo patient is only emptied. */
export async function removeProfile(id: string) {
  if (id === DEMO_ID) return deleteAll()
  await (await index()).delete('profiles', id)
  if (current === id) { (await db()).close(); dbp = null; current = DEMO_ID }
  await new Promise((r) => { const req = indexedDB.deleteDatabase(dbName(id)); req.onsuccess = req.onerror = req.onblocked = r })
}

export const uid = () => crypto.randomUUID()

export async function loadAll(): Promise<Data> {
  const d = await db()
  const [profile, symptoms, medicines, doseLogs, labReports, labValues, vocab] = await Promise.all([
    d.get('profile', 'me'), d.getAll('symptoms'), d.getAll('medicines'), d.getAll('doseLogs'), d.getAll('labReports'), d.getAll('labValues'), d.getAll('vocab'),
  ])
  return { profile, symptoms, medicines, doseLogs, labReports, labValues, vocab }
}

/** Adds a name to this person's medicine list, remembering how it was said if that differs. */
export async function learnMedicine(name: string, heard?: string, generic?: string) {
  const change = await medicineListChange(name, heard, generic)
  if (change) await (await db()).put('vocab', change.next)
}

/** What adding this name (and how it was said) changes in the list: the new entry and the one it replaces, if any. */
export async function medicineListChange(name: string, heard?: string, generic?: string): Promise<{ next: MyMedicine; prev?: MyMedicine } | null> {
  const all = (await (await db()).getAll('vocab')) as MyMedicine[]
  const key = (x: string) => x.toLowerCase().replace(/[^a-z0-9\u0900-\u097f]/g, '')
  const prev = all.find((v) => key(v.name) === key(name))
  const alias = heard && key(heard) !== key(name) && !prev?.aliases.some((a) => key(a) === key(heard)) ? [heard] : []
  if (prev && !alias.length) return null
  return { prev, next: prev ? { ...prev, aliases: [...prev.aliases, ...alias] } : { id: uid(), createdAt: Date.now(), name, generic, aliases: alias } }
}

export const forgetMedicine = async (id: string) => (await db()).delete('vocab', id)

export const put = async (store: Store, rec: any) => (await db()).put(store, rec)

/** Saves records and remembers them as one step, so "undo" can remove exactly that step. */
export async function saveUndoable(store: Store, recs: any[], extra: { store: Store; recs: any[] }[] = [], restore: { store: Store; recs: any[] }[] = []) {
  const d = await db()
  const tx = d.transaction(STORES, 'readwrite')
  for (const r of recs) tx.objectStore(store).put(r)
  for (const e of extra) for (const r of e.recs) tx.objectStore(e.store).put(r)
  tx.objectStore('events').put({ id: uid(), createdAt: Date.now(), store, recordIds: recs.map((r) => r.id), extra: extra.map((e) => ({ store: e.store, ids: e.recs.map((r) => r.id) })), restore })
  await tx.done
}

/** Reverses the most recent save. Returns what was removed, or null if there is nothing to undo. */
export async function undoLast(): Promise<Store | null> {
  const d = await db()
  const events = (await d.getAll('events')) as SaveEvent[]
  const last = events.sort((a, b) => b.createdAt - a.createdAt)[0]
  if (!last) return null
  const tx = d.transaction(STORES, 'readwrite')
  for (const id of last.recordIds) tx.objectStore(last.store).delete(id)
  for (const e of last.extra ?? []) for (const id of e.ids) tx.objectStore(e.store).delete(id)
  for (const r of last.restore ?? []) for (const rec of r.recs) tx.objectStore(r.store).put(rec) // records as they were before
  tx.objectStore('events').delete(last.id)
  await tx.done
  return last.store
}

const BLOB_FIELDS = ['file', 'medsPhoto'] // photos and report PDFs travel inside the backup as data URLs

const toDataUrl = (b: Blob) => new Promise<string>((ok, fail) => { const r = new FileReader(); r.onload = () => ok(String(r.result)); r.onerror = fail; r.readAsDataURL(b) })

function fromDataUrl(url: string): Blob {
  const [head, data] = url.split(',')
  const bytes = Uint8Array.from(atob(data), (c) => c.charCodeAt(0))
  return new Blob([bytes], { type: head.slice(5).split(';')[0] })
}

/** The whole profile as one JSON file, including photos and report PDFs. */
export async function exportAll(): Promise<string> {
  const d = await db()
  const out: Record<string, unknown[]> = {}
  for (const s of STORES) {
    out[s] = await Promise.all((await d.getAll(s)).map(async (r: any) => {
      const copy = { ...r }
      for (const f of BLOB_FIELDS) if (copy[f] instanceof Blob) copy[f] = { dataUrl: await toDataUrl(copy[f]) }
      return copy
    }))
  }
  return JSON.stringify({ app: 'AarogyaVoice', version: 2, exportedAt: new Date().toISOString(), ...out })
}

/** Records a backup as done. Called only once the person confirms the file was saved (a cancelled download must not count). */
export async function markBackedUp() {
  const d = await db()
  const profile = await d.get('profile', 'me')
  if (profile) await d.put('profile', { ...profile, lastBackupAt: Date.now() })
}

/** Checks a backup file before anything is written. Throws a plain message if it isn't a valid AarogyaVoice backup. */
const str = (v: unknown) => typeof v === 'string'
const num = (v: unknown) => typeof v === 'number' && Number.isFinite(v)
const opt = (check: (v: unknown) => boolean) => (v: unknown) => v === undefined || v === null || check(v)
const strings = (v: unknown) => Array.isArray(v) && v.every(str)
const SLOTS = ['morning', 'afternoon', 'evening', 'night']

/** What each kind of record must look like, so a bad file can't break the screens that show it. */
const SHAPES: Partial<Record<Store, Record<string, (v: unknown) => boolean>>> = {
  profile: { name: str, age: num, conditions: strings, heightCm: opt(num), weightKg: opt(num), medicationsText: opt(str), lastBackupAt: opt(num) },
  symptoms: { createdAt: num, complaint: str, since: str, severity: num, other: str, meds: str },
  medicines: { createdAt: num, name: str, dose: num, times: (v) => Array.isArray(v) && v.every((t) => SLOTS.includes(t)), food: opt((v) => v === 'after' || v === 'before') },
  doseLogs: { createdAt: num, medId: str, date: str, slot: (v) => SLOTS.includes(v as string), status: (v) => v === 'taken' || v === 'missed' },
  labReports: { createdAt: num, title: str, fileName: opt(str) },
  labValues: { createdAt: num, reportId: str, name: str, value: num, unit: str, lo: opt(num), hi: opt(num) },
  vocab: { createdAt: num, name: str, aliases: strings, generic: opt(str) },
}

/** Checks a backup file before anything is written. Throws a plain message if it isn't a valid AarogyaVoice backup. */
export function parseBackup(text: string): Record<Store, any[]> {
  if (text.length > 60_000_000) throw new Error('too large')
  let j: any
  try { j = JSON.parse(text) } catch { throw new Error('not a backup file') }
  if (!j || j.app !== 'AarogyaVoice') throw new Error('not a backup file')
  const out = {} as Record<Store, any[]>
  for (const s of STORES) {
    if (s === 'events') { out[s] = []; continue } // undo history is never imported: it could rewrite records on the next "undo"
    const rows = j[s] ?? []
    if (!Array.isArray(rows)) throw new Error(`bad ${s}`)
    out[s] = rows.map((r: any) => {
      if (!r || typeof r !== 'object' || typeof r.id !== 'string') throw new Error(`bad ${s}`)
      for (const [field, ok] of Object.entries(SHAPES[s] ?? {})) if (!ok(r[field])) throw new Error(`bad ${s}.${field}`)
      const copy = { ...r }
      for (const f of BLOB_FIELDS) {
        const v = copy[f]
        if (v && typeof v.dataUrl === 'string' && v.dataUrl.startsWith('data:')) copy[f] = fromDataUrl(v.dataUrl)
        else delete copy[f]
      }
      return copy
    })
  }
  if (out.profile.some((p) => p.id !== 'me')) throw new Error('bad profile')
  return out
}

/** Replaces this profile's records with a backup (checked first; all or nothing). */
export async function importAll(text: string) {
  const data = parseBackup(text)
  const d = await db()
  const tx = d.transaction(STORES, 'readwrite')
  for (const s of STORES) { tx.objectStore(s).clear(); for (const r of data[s]) tx.objectStore(s).put(r) }
  await tx.done
  const name = data.profile[0]?.name
  if (name && current !== DEMO_ID) await (await index()).put('profiles', { id: current, name, createdAt: Date.now() })
}

/** Asks the browser not to clear this app's storage when space runs low (Safari otherwise may after 7 days unused). */
export const keepStorage = () => navigator.storage?.persist?.().catch(() => false)

export async function deleteAll() {
  const d = await db()
  const tx = d.transaction(STORES, 'readwrite')
  for (const s of STORES) tx.objectStore(s).clear()
  await tx.done
}

export async function loadDemo() {
  const d = await db()
  const tx = d.transaction(STORES, 'readwrite')
  for (const [store, rows] of Object.entries(demoData())) for (const r of rows as any[]) tx.objectStore(store as Store).put(r)
  await tx.done
}
