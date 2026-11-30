// The history vault: one timeline over every record, answers to history questions, and the doctor summary.
import { flag } from './guards'
import type { Data, LabValue } from './db'
import { L, foodText, timesText, type Lang } from './turn'

export interface Item { id: string; at: number; kind: 'symptom' | 'medicine' | 'report' | 'dose'; title: string; detail: string }

export const fmtDate = (t: number, lang: Lang) =>
  new Date(t).toLocaleDateString(lang === 'en' ? 'en-IN' : 'hi-IN', { day: 'numeric', month: 'short', year: 'numeric' })

export function timeline(d: Data, lang: Lang): Item[] {
  const items: Item[] = [
    ...d.symptoms.map((s) => ({ id: s.id, at: s.createdAt, kind: 'symptom' as const, title: s.complaint, detail: `${s.since} · ${s.severity}/10` })),
    ...d.medicines.map((m) => ({ id: m.id, at: m.createdAt, kind: 'medicine' as const, title: medLabel(m), detail: medTimes(m, lang) })),
    ...d.labReports.map((r) => {
      const vals = d.labValues.filter((v) => v.reportId === r.id)
      const out = vals.filter((v) => flag(v.value, v.lo, v.hi) !== 'normal').length
      return { id: r.id, at: r.createdAt, kind: 'report' as const, title: r.title, detail: `${vals.map((v) => `${v.name} ${v.value}`).join(', ')}${out ? ` · ${out} ⚠` : ''}` }
    }),
    ...d.doseLogs.filter((l) => l.status === 'missed').map((l) => {
      const m = d.medicines.find((x) => x.id === l.medId)
      return { id: l.id, at: l.createdAt, kind: 'dose' as const, title: L(lang, `Missed: ${m?.name ?? 'medicine'}`, `छूटी: ${m?.name ?? 'दवाई'}`), detail: timesText([l.slot], lang) }
    }),
  ]
  return items.sort((a, b) => b.at - a.at)
}

export const medLabel = (m: { name: string; dose: number }) => (m.dose ? `${m.name} ${m.dose} mg` : m.name)
export const medTimes = (m: { times: any[]; food?: string }, lang: Lang) =>
  m.times.length ? timesText(m.times, lang) + foodText(m.food, lang) : L(lang, 'time not set', 'समय नहीं बताया')

export const reportsNewestFirst = (d: Data) => [...d.labReports].sort((a, b) => b.createdAt - a.createdAt)
export const valuesOf = (d: Data, reportId: string): LabValue[] => d.labValues.filter((v) => v.reportId === reportId)

const SUGAR = /hba1c|glucose|sugar/i
const BP = /blood pressure|bp|systolic|diastolic/i

/** Answers "Meri last sugar report kab thi?" with the date and the record it came from. */
export function answer(topic: string, d: Data, lang: Lang): { say: string; ref?: string } {
  const reports = reportsNewestFirst(d)
  if (topic === 'sugar' || topic === 'bp' || topic === 'report') {
    const re = topic === 'sugar' ? SUGAR : topic === 'bp' ? BP : /./
    const r = reports.find((x) => valuesOf(d, x.id).some((v) => re.test(v.name)))
    if (!r) return { say: L(lang, 'I could not find such a report in your records.', 'आपके रिकॉर्ड में ऐसी कोई रिपोर्ट नहीं मिली।') }
    const vals = valuesOf(d, r.id).filter((v) => re.test(v.name)).map((v) => `${v.name} ${v.value} ${v.unit}`).join(', ')
    return {
      ref: r.id,
      say: L(lang, `Your last ${topic === 'report' ? '' : topic + ' '}report was on ${fmtDate(r.createdAt, lang)}: ${vals}. Source: ${r.title}.`,
        `आपकी पिछली ${topic === 'sugar' ? 'शुगर ' : topic === 'bp' ? 'BP ' : ''}रिपोर्ट ${fmtDate(r.createdAt, lang)} की थी: ${vals}। स्रोत: ${r.title}।`),
    }
  }
  if (topic === 'medicine') {
    if (!d.medicines.length) return { say: L(lang, 'No medicines saved yet.', 'अभी कोई दवाई सेव नहीं है।') }
    const list = d.medicines.map((m) => `${medLabel(m)}, ${medTimes(m, lang)}`).join('; ')
    return { say: L(lang, `Your medicines: ${list}.`, `आपकी दवाइयाँ: ${list}।`) }
  }
  if (topic === 'symptom') {
    const s = [...d.symptoms].sort((a, b) => b.createdAt - a.createdAt)[0]
    if (!s) return { say: L(lang, 'No symptoms recorded yet.', 'अभी कोई तकलीफ़ दर्ज नहीं है।') }
    return { ref: s.id, say: L(lang, `Last symptom on ${fmtDate(s.createdAt, lang)}: ${s.complaint}, ${s.severity}/10.`, `आख़िरी तकलीफ़ ${fmtDate(s.createdAt, lang)} को: ${s.complaint}, ${s.severity}/10।`) }
  }
  if (topic === 'doses') {
    const missed = d.doseLogs.filter((l) => l.status === 'missed' && l.createdAt > Date.now() - 30 * 86_400_000).length
    return { say: L(lang, `${missed} doses missed in the last 30 days.`, `पिछले 30 दिनों में ${missed} खुराक छूटीं।`) }
  }
  return { say: L(lang, 'Here is your one-page summary for the doctor.', 'यह रहा डॉक्टर के लिए आपका एक पेज का सारांश।'), ref: 'summary' }
}

export function summary(d: Data) {
  const since = Date.now() - 30 * 86_400_000
  const [latest, prev] = reportsNewestFirst(d)
  const latestVals = latest ? valuesOf(d, latest.id) : []
  const prevVals = prev ? valuesOf(d, prev.id) : []
  return {
    symptoms: d.symptoms.filter((s) => s.createdAt > Date.now() - 60 * 86_400_000).sort((a, b) => b.createdAt - a.createdAt),
    medicines: d.medicines,
    missed: d.doseLogs.filter((l) => l.status === 'missed' && l.createdAt > since),
    taken: d.doseLogs.filter((l) => l.status === 'taken' && l.createdAt > since).length,
    latest,
    labs: latestVals.map((v) => ({ ...v, prev: prevVals.find((p) => p.name === v.name)?.value, flag: flag(v.value, v.lo, v.hi) })),
  }
}
