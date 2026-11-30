// All records live in IndexedDB on this device. No accounts, no cloud database.
import { openDB, type IDBPDatabase } from 'idb'
import type { TimeSlot } from './rules'
import type { Lang } from './turn'
import { demoData } from '../data/demo'

export interface Profile { id: 'me'; name: string; age: number; conditions: string[]; lang?: Lang }
export interface SymptomEntry { id: string; createdAt: number; complaint: string; since: string; severity: number; other: string; meds: string }
export interface Medicine { id: string; createdAt: number; name: string; dose: number; times: TimeSlot[]; food?: 'after' | 'before' }
export interface DoseLog { id: string; createdAt: number; medId: string; date: string; slot: TimeSlot; status: 'taken' | 'missed' }
export interface LabReport { id: string; createdAt: number; title: string; fileName?: string; file?: Blob }
export interface LabValue { id: string; createdAt: number; reportId: string; name: string; value: number; unit: string; lo?: number; hi?: number }
export interface SaveEvent { id: string; createdAt: number; store: Store; recordIds: string[]; extra?: { store: Store; ids: string[] }[] }

export interface Data {
  profile: Profile | undefined
  symptoms: SymptomEntry[]
  medicines: Medicine[]
  doseLogs: DoseLog[]
  labReports: LabReport[]
  labValues: LabValue[]
}
export type Store = 'profile' | 'symptoms' | 'medicines' | 'doseLogs' | 'labReports' | 'labValues' | 'events'
const STORES: Store[] = ['profile', 'symptoms', 'medicines', 'doseLogs', 'labReports', 'labValues', 'events']

let dbp: Promise<IDBPDatabase> | null = null
const db = () =>
  (dbp ??= openDB('aarogyavoice', 1, {
    upgrade(d, _old, _new, tx) {
      for (const s of STORES) d.createObjectStore(s, { keyPath: 'id' })
      const seed = demoData()
      for (const [store, rows] of Object.entries(seed)) for (const r of rows as any[]) tx.objectStore(store).put(r)
    },
  }))

export const uid = () => crypto.randomUUID()

export async function loadAll(): Promise<Data> {
  const d = await db()
  const [profile, symptoms, medicines, doseLogs, labReports, labValues] = await Promise.all([
    d.get('profile', 'me'), d.getAll('symptoms'), d.getAll('medicines'), d.getAll('doseLogs'), d.getAll('labReports'), d.getAll('labValues'),
  ])
  return { profile, symptoms, medicines, doseLogs, labReports, labValues }
}

export const put = async (store: Store, rec: any) => (await db()).put(store, rec)

/** Saves records and remembers them as one step, so "undo" can remove exactly that step. */
export async function saveUndoable(store: Store, recs: any[], extra: { store: Store; recs: any[] }[] = []) {
  const d = await db()
  const tx = d.transaction(STORES, 'readwrite')
  for (const r of recs) tx.objectStore(store).put(r)
  for (const e of extra) for (const r of e.recs) tx.objectStore(e.store).put(r)
  tx.objectStore('events').put({ id: uid(), createdAt: Date.now(), store, recordIds: recs.map((r) => r.id), extra: extra.map((e) => ({ store: e.store, ids: e.recs.map((r) => r.id) })) })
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
  tx.objectStore('events').delete(last.id)
  await tx.done
  return last.store
}

export async function exportAll(): Promise<string> {
  const d = await db()
  const out: Record<string, unknown[]> = {}
  for (const s of STORES) out[s] = (await d.getAll(s)).map(({ file, ...r }: any) => r) // original files stay on the device
  return JSON.stringify({ app: 'AarogyaVoice', exportedAt: new Date().toISOString(), ...out }, null, 2)
}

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
