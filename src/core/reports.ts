// Lab reports: read rows from the PDF's own text (on the device), flag against the report's own ranges, explain.
import { flag } from './guards'
import type { LabValue } from './db'
import { L, type Lang } from './turn'

export interface Row { name: string; value: number; unit: string; lo?: number; hi?: number }

// "HbA1c   8.1   %   4.0 - 5.6"  /  "Fasting Glucose 156 mg/dL 70-100"
const ROW = /^([A-Za-z][A-Za-z0-9 ().,/-]*?)\s+[:]?\s*(\d+(?:\.\d+)?)\s*([A-Za-z%µ/]+(?:\/[A-Za-z0-9.]+)?)?\s+(?:(\d+(?:\.\d+)?)\s*[-–]\s*(\d+(?:\.\d+)?)|<\s*(\d+(?:\.\d+)?)|>\s*(\d+(?:\.\d+)?))/

export function parseRows(lines: string[]): Row[] {
  const rows: Row[] = []
  for (const raw of lines) {
    const m = raw.replace(/\s+/g, ' ').trim().match(ROW)
    if (!m) continue
    const [, name, value, unit, lo, hi, lt, gt] = m
    rows.push({
      name: name.trim(), value: Number(value), unit: unit ?? '',
      lo: lo ? Number(lo) : gt ? Number(gt) : lt ? 0 : undefined,
      hi: hi ? Number(hi) : lt ? Number(lt) : undefined,
    })
  }
  return rows
}

/** Text lines from a PDF, rebuilt from pdf.js items by their vertical position. */
export async function pdfLines(file: Blob): Promise<string[]> {
  const pdfjs = await import('pdfjs-dist')
  pdfjs.GlobalWorkerOptions.workerSrc = (await import('pdfjs-dist/build/pdf.worker.min.mjs?url')).default
  const doc = await pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise
  const lines: string[] = []
  for (let p = 1; p <= doc.numPages; p++) {
    const content = await (await doc.getPage(p)).getTextContent()
    const byY = new Map<number, { x: number; s: string }[]>()
    for (const it of content.items as any[]) {
      if (!it.str?.trim()) continue
      const y = Math.round(it.transform[5] / 3) // items within ~3pt are on the same line
      if (!byY.has(y)) byY.set(y, [])
      byY.get(y)!.push({ x: it.transform[4], s: it.str })
    }
    for (const y of [...byY.keys()].sort((a, b) => b - a)) lines.push(byY.get(y)!.sort((a, b) => a.x - b.x).map((i) => i.s).join(' '))
  }
  return lines
}

const same = (a: string, b: string) => a.toLowerCase().replace(/[^a-z0-9]/g, '') === b.toLowerCase().replace(/[^a-z0-9]/g, '')

/** Plain-language summary of one report against the previous one. Never diagnoses. */
export function explain(current: LabValue[], previous: LabValue[], lang: Lang): string {
  const parts: string[] = []
  const out = current.filter((v) => flag(v.value, v.lo, v.hi) !== 'normal')
  parts.push(out.length
    ? L(lang, `${out.length} of ${current.length} values are outside the report's range.`, `${current.length} में से ${out.length} जाँच रिपोर्ट की रेंज से बाहर हैं।`)
    : L(lang, `All ${current.length} values are within the report's range.`, `सभी ${current.length} जाँच रिपोर्ट की रेंज में हैं।`))
  for (const v of out) {
    const f = flag(v.value, v.lo, v.hi)
    const prev = previous.find((p) => same(p.name, v.name))
    const range = `${v.lo ?? ''}–${v.hi ?? ''}`
    const trend = prev
      ? v.value > prev.value ? L(lang, `up from ${prev.value}`, `पिछली बार ${prev.value} था, बढ़ा है`)
        : v.value < prev.value ? L(lang, `down from ${prev.value}`, `पिछली बार ${prev.value} था, घटा है`)
        : L(lang, `same as last time`, `पिछली बार जितना`)
      : ''
    parts.push(L(lang,
      `${v.name} is ${v.value} ${v.unit}, ${f === 'high' ? 'above' : 'below'} the range ${range}${trend ? ', ' + trend : ''}.`,
      `${v.name} ${v.value} ${v.unit} है, रेंज ${range} से ${f === 'high' ? 'ज़्यादा' : 'कम'}${trend ? ', ' + trend : ''}।`))
  }
  parts.push(L(lang, 'Please talk to your doctor about this.', 'अपने डॉक्टर से बात करें।'))
  return parts.join(' ')
}
