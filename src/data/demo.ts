// Demo profile so every flow can be shown immediately: Sharma ji, 64, diabetes + high BP.
const DAY = 86_400_000

export function demoData() {
  const now = Date.now()
  const ago = (d: number, h = 10) => { const t = new Date(now - d * DAY); t.setHours(h, 0, 0, 0); return t.getTime() }
  const iso = (t: number) => new Date(t).toLocaleDateString('en-CA') // local YYYY-MM-DD, same as reminders

  const r1 = 'demo-report-1', r2 = 'demo-report-2'
  const v = (reportId: string, createdAt: number, name: string, value: number, unit: string, lo?: number, hi?: number) =>
    ({ id: `${reportId}-${name}`, createdAt, reportId, name, value, unit, lo, hi })

  const doseLogs = []
  for (let d = 6; d >= 1; d--) {
    doseLogs.push({ id: `dl-${d}-m`, createdAt: ago(d, 8), medId: 'demo-med-1', date: iso(ago(d)), slot: 'morning', status: 'taken' })
    doseLogs.push({ id: `dl-${d}-n`, createdAt: ago(d, 21), medId: 'demo-med-1', date: iso(ago(d)), slot: 'night', status: d === 3 ? 'missed' : 'taken' })
    doseLogs.push({ id: `dl-${d}-a`, createdAt: ago(d, 8), medId: 'demo-med-2', date: iso(ago(d)), slot: 'morning', status: 'taken' })
  }

  return {
    profile: [{ id: 'me', name: 'Sharma ji', age: 64, conditions: ['Type 2 Diabetes', 'High Blood Pressure'] }],
    medicines: [
      { id: 'demo-med-1', createdAt: ago(200), name: 'Metformin', dose: 500, times: ['morning', 'night'], food: 'after' },
      { id: 'demo-med-2', createdAt: ago(150), name: 'Amlodipine', dose: 5, times: ['morning'] },
    ],
    doseLogs,
    symptoms: [
      { id: 'demo-sym-1', createdAt: ago(12, 9), complaint: 'Pairon mein jhanjhanahat', since: '2 hafte se', severity: 4, other: 'Raat ko neend kam', meds: 'None' },
    ],
    labReports: [
      { id: r1, createdAt: ago(190), title: 'Lab report (Metropolis)' },
      { id: r2, createdAt: ago(100), title: 'Lab report (Dr Lal PathLabs)' },
    ],
    labValues: [
      v(r1, ago(190), 'HbA1c', 7.9, '%', 4, 5.6),
      v(r1, ago(190), 'Fasting Glucose', 148, 'mg/dL', 70, 100),
      v(r1, ago(190), 'LDL Cholesterol', 126, 'mg/dL', 0, 100),
      v(r1, ago(190), 'Creatinine', 1.0, 'mg/dL', 0.7, 1.3),
      v(r2, ago(100), 'HbA1c', 7.4, '%', 4, 5.6),
      v(r2, ago(100), 'Fasting Glucose', 128, 'mg/dL', 70, 100),
      v(r2, ago(100), 'LDL Cholesterol', 112, 'mg/dL', 0, 100),
      v(r2, ago(100), 'Creatinine', 1.0, 'mg/dL', 0.7, 1.3),
    ],
    events: [],
    vocab: [
      { id: 'demo-vocab-1', createdAt: ago(200), name: 'Metformin', aliases: ['metformeen'] },
      { id: 'demo-vocab-2', createdAt: ago(150), name: 'Amlodipine', aliases: [] },
    ],
  }
}
