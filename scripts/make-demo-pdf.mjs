// Writes public/demo/lab-report-nov-2026.pdf: a plain text-layer lab report used by "Try sample report".
import { writeFileSync, mkdirSync } from 'node:fs'

const lines = [
  [16, 'City Diagnostics Lab - Pathology Report'],
  [11, 'Patient: Sharma ji   Age: 64   Sex: M'],
  [11, 'Report date: 22 Nov 2026'],
  [11, ' '],
  [11, 'Test   Result   Unit   Reference range'],
  [11, 'HbA1c 8.1 % 4.0 - 5.6'],
  [11, 'Fasting Glucose 156 mg/dL 70 - 100'],
  [11, 'LDL Cholesterol 124 mg/dL 0 - 100'],
  [11, 'Creatinine 1.1 mg/dL 0.7 - 1.3'],
  [11, 'Hemoglobin 13.8 g/dL 13.0 - 17.0'],
  [11, ' '],
  [9, 'This is a sample report for the AarogyaVoice demo. Not a real patient.'],
]
const esc = (s) => s.replace(/[\\()]/g, (c) => '\\' + c)
let y = 790
const stream = lines.map(([size, text]) => { const s = `BT /F1 ${size} Tf 50 ${y} Td (${esc(text)}) Tj ET`; y -= size + 12; return s }).join('\n')
const objs = [
  '<< /Type /Catalog /Pages 2 0 R >>',
  '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
  '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>',
  '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  `<< /Length ${Buffer.byteLength(stream)} >>\nstream\n${stream}\nendstream`,
]
let pdf = '%PDF-1.4\n'
const offsets = objs.map((o, i) => { const at = Buffer.byteLength(pdf); pdf += `${i + 1} 0 obj\n${o}\nendobj\n`; return at })
const xref = Buffer.byteLength(pdf)
pdf += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${offsets.map((o) => String(o).padStart(10, '0') + ' 00000 n \n').join('')}`
pdf += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`
mkdirSync('public/demo', { recursive: true })
writeFileSync('public/demo/lab-report-nov-2026.pdf', pdf)
console.log('wrote public/demo/lab-report-nov-2026.pdf')
