import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { forgetMedicine, learnMedicine, type Data, type Medicine } from '../core/db'
import { lookup } from '../core/meddir'
import { MEDS_UNKNOWN } from '../core/profile'
import { MedPicker } from './MedPicker'
import { flag } from '../core/guards'
import { localDate } from '../core/reminders'
import { lastVoice, setSpeakerState, speak } from '../core/speech'
import { L, TIME_LABEL, type Lang } from '../core/turn'
import { fmtDate, medLabel, medTimes, reportsNewestFirst, summary, timeline, valuesOf, type Item } from '../core/vault'

export type Tab = 'symptoms' | 'medicines' | 'reports' | 'timeline'

export const MicIcon = ({ small }: { small?: boolean }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"
    style={small ? { width: 22, height: 22, verticalAlign: 'middle' } : undefined}>
    <rect x="9" y="3" width="6" height="11" rx="3" /><path d="M5 11a7 7 0 0 0 14 0M12 18v3" />
  </svg>
)

const FlagChip = ({ v, lo, hi, lang }: { v: number; lo?: number; hi?: number; lang: Lang }) => {
  const f = flag(v, lo, hi)
  return f === 'normal'
    ? <span className="chip ok">{L(lang, 'In range', 'रेंज में')}</span>
    : <span className={`chip ${f}`}>{f === 'high' ? L(lang, 'High ↑', 'ज़्यादा ↑') : L(lang, 'Low ↓', 'कम ↓')}</span>
}

interface Props {
  tab: Tab; setTab: (t: Tab) => void; data: Data; lang: Lang
  selectedReport: string | null; setSelectedReport: (id: string) => void
  onUpload: (f: File) => void; onSample: () => void; onExplain: (id: string) => void; onRemind: (m: Medicine) => void
  onPrint: (id: string) => void; onSummary: () => void; onExport: () => void; onRestore: (f: File) => void; onDeleteAll: () => void; onLoadDemo?: () => void
  dirSize: number; onRefresh: () => void
}

function BlobImage({ blob, alt }: { blob: Blob; alt: string }) {
  const [url, setUrl] = useState('')
  useEffect(() => { const u = URL.createObjectURL(blob); setUrl(u); return () => URL.revokeObjectURL(u) }, [blob])
  return url ? <img src={url} alt={alt} style={{ maxWidth: '100%', maxHeight: 220, borderRadius: 16, display: 'block' }} /> : null
}

/**
 * A real modal dialog: keyboard focus moves in (to the element with autoFocus), the page behind can't be used,
 * Escape calls onClose (no onClose: Escape does nothing, e.g. a reminder must be answered), focus returns on close.
 */
export function Modal({ alert, labelledBy, onClose, children }: { alert?: boolean; labelledBy: string; onClose?: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const d = ref.current
    if (d && !d.open) d.showModal?.()
    return () => { if (d?.open) d.close() }
  }, [])
  return (
    <dialog ref={ref} className="overlay" role={alert ? 'alertdialog' : undefined} aria-labelledby={labelledBy}
      onCancel={(e) => { e.preventDefault(); onClose?.() }}>
      {children}
    </dialog>
  )
}

export function Panels(p: Props) {
  const { tab, setTab, lang } = p
  const tabs: [Tab, string, string][] = [
    ['symptoms', 'Symptoms', 'तकलीफ़'], ['medicines', 'Medicines', 'दवाइयाँ'], ['reports', 'Reports', 'रिपोर्ट'], ['timeline', 'Timeline', 'टाइमलाइन'],
  ]
  return (
    <>
      <nav className="tabs" aria-label={L(lang, 'Sections', 'हिस्से')}>
        {tabs.map(([id, en, hi]) => (
          <button key={id} aria-pressed={tab === id} onClick={() => setTab(id)}>{L(lang, en, hi)}</button>
        ))}
      </nav>
      {tab === 'symptoms' && <Symptoms {...p} />}
      {tab === 'medicines' && <><Medicines {...p} /><MyMedicines {...p} /></>}
      {tab === 'reports' && <Reports {...p} />}
      {tab === 'timeline' && <Timeline {...p} />}
    </>
  )
}

function Empty({ lang, en, hi }: { lang: Lang; en: string; hi: string }) {
  return <section className="card"><p className="muted">{L(lang, en, hi)}</p></section>
}

function Symptoms({ data, lang, onPrint }: Props) {
  const list = [...data.symptoms].sort((a, b) => b.createdAt - a.createdAt)
  if (!list.length) return <Empty lang={lang} en='No symptoms yet. Tap the mic and say, for example, "I have a headache since yesterday".' hi='अभी कोई तकलीफ़ दर्ज नहीं। माइक दबाकर बोलिए, जैसे "कल से सिर दर्द है"।' />
  return (
    <>
      {list.map((s) => (
        <section className="card" key={s.id} id={`sym-${s.id}`}>
          <div className="row" style={{ justifyContent: 'space-between' }}>
            <h2 style={{ margin: 0, fontSize: '1.15rem' }}>🩺 {L(lang, 'Doctor card', 'डॉक्टर कार्ड')}</h2>
            <span className="muted small">{fmtDate(s.createdAt, lang)}</span>
          </div>
          <dl className="fields">
            <dt>{L(lang, 'Complaint', 'तकलीफ़')}</dt><dd>{s.complaint}</dd>
            <dt>{L(lang, 'Since', 'कब से')}</dt><dd>{s.since}</dd>
            <dt>{L(lang, 'Severity', 'तेज़ी')}</dt><dd>{s.severity}/10</dd>
            <dt>{L(lang, 'Other symptoms', 'और तकलीफ़')}</dt><dd>{s.other === 'None' ? L(lang, 'None', 'कोई नहीं') : s.other}</dd>
            <dt>{L(lang, 'Medicines taken', 'ली गई दवाई')}</dt><dd>{s.meds === 'None' ? L(lang, 'None', 'कोई नहीं') : s.meds}</dd>
          </dl>
          {s.medsPhoto && <BlobImage blob={s.medsPhoto} alt={L(lang, 'Photo of medicines taken', 'ली गई दवाइयों की फ़ोटो')} />}
          <button className="btn no-print" onClick={() => onPrint(`sym-${s.id}`)}>🖨 {L(lang, 'Print / Save PDF', 'प्रिंट / PDF')}</button>
        </section>
      ))}
    </>
  )
}

function Medicines({ data, lang, onRemind }: Props) {
  const today = localDate(new Date())
  const [perm, setPerm] = useState(typeof Notification !== 'undefined' ? Notification.permission : 'denied')
  if (!data.medicines.length) return <Empty lang={lang} en='No medicines yet. Say: "Metformin 500 add karo, subah aur raat khane ke baad".' hi='अभी कोई दवाई नहीं। बोलिए: "Metformin 500 add करो, सुबह और रात खाने के बाद"।' />
  const takenPct = (() => {
    const logs = data.doseLogs.filter((l) => l.createdAt > Date.now() - 30 * 86_400_000)
    return logs.length ? Math.round((100 * logs.filter((l) => l.status === 'taken').length) / logs.length) : null
  })()
  return (
    <section className="card">
      <div className="row" style={{ justifyContent: 'space-between' }}>
        <h2 style={{ margin: 0, fontSize: '1.15rem' }}>💊 {L(lang, 'Today', 'आज')}</h2>
        {takenPct !== null && <span className="muted small">{L(lang, `${takenPct}% doses taken (30 days)`, `30 दिन में ${takenPct}% खुराक ली`)}</span>}
      </div>
      {data.medicines.map((m) => (
        <div className="item" key={m.id}>
          <div className="icon" aria-hidden="true">💊</div>
          <div style={{ flex: 1 }}>
            <h3>{medLabel(m)}</h3>
            {lookup(m.name).generic && <p>{lookup(m.name).generic}</p>}
            <p>{medTimes(m, lang)}</p>
            <div className="row" style={{ marginTop: 6, gap: 6 }}>
              {m.times.map((slot) => {
                const log = data.doseLogs.find((l) => l.medId === m.id && l.date === today && l.slot === slot)
                const cls = log?.status === 'taken' ? 'ok' : log?.status === 'missed' ? 'missed' : 'pending'
                const label = log?.status === 'taken' ? '✓' : log?.status === 'missed' ? '✗' : '…'
                return <span key={slot} className={`chip ${cls}`}>{L(lang, ...TIME_LABEL[slot])} {label}</span>
              })}
            </div>
          </div>
          {m.times.length > 0 && <button className="btn" onClick={() => onRemind(m)} title="Demo: play the reminder now">🔔 {L(lang, 'Remind now', 'अभी याद दिलाएँ')}</button>}
        </div>
      ))}
      {perm === 'default' && (
        <button className="btn" onClick={() => Notification.requestPermission().then(setPerm)}>
          🔔 {L(lang, 'Allow reminder notifications', 'रिमाइंडर नोटिफ़िकेशन चालू करें')}
        </button>
      )}
    </section>
  )
}

/** The person's own medicine names: matched first, so the app does not confuse them next time. */
function MyMedicines({ data, lang, dirSize, onRefresh }: Props) {
  const [adding, setAdding] = useState(false)
  const [note, setNote] = useState('')
  const list = [...data.vocab].sort((a, b) => a.name.localeCompare(b.name))
  async function add(name: string, generic: string) {
    await learnMedicine(name, undefined, generic || undefined)
    setNote(L(lang, `${name} added to your list.`, `${name} आपकी सूची में जुड़ गई।`))
    setAdding(false)
    onRefresh()
  }
  return (
    <section className="card">
      <h2 style={{ margin: 0, fontSize: '1.15rem' }}>📒 {L(lang, 'My medicines', 'मेरी दवाइयों की सूची')}</h2>
      <p className="small muted">{L(lang,
        `Medicines you take are recognised first, including the way you say them. The app also knows ${dirSize ? dirSize.toLocaleString('en-IN') : 'many'} medicines sold in India.`,
        `आपकी दवाइयाँ सबसे पहले पहचानी जाती हैं, आप उन्हें जैसे भी बोलें। ऐप भारत में बिकने वाली ${dirSize ? dirSize.toLocaleString('en-IN') : 'हज़ारों'} दवाइयाँ भी जानता है।`)}</p>
      {list.map((v) => (
        <div className="item" key={v.id}>
          <div className="icon" aria-hidden="true">💊</div>
          <div style={{ flex: 1 }}>
            <h3>{v.name}</h3>
            {(v.generic || lookup(v.name).generic) && <p>{v.generic || lookup(v.name).generic}</p>}
            {v.aliases.length > 0 && <p className="vocab-aliases">{L(lang, 'Also understood as: ', 'ऐसे बोलने पर भी समझेगा: ')}{v.aliases.join(', ')}</p>}
          </div>
          <button className="btn" aria-label={L(lang, `Remove ${v.name}`, `${v.name} हटाएँ`)} onClick={async () => { await forgetMedicine(v.id); onRefresh() }}>✕</button>
        </div>
      ))}
      {!list.length && <p className="muted">{L(lang, 'No medicines in your list yet.', 'अभी आपकी सूची में कोई दवाई नहीं।')}</p>}
      {note && <p className="small" role="status">{note}</p>}
      {adding
        ? <MedPicker lang={lang} title={L(lang, 'Add a medicine you take', 'जो दवाई आप लेते हैं, जोड़िए')} onPick={(m) => add(m.name, m.generic)} />
        : <button className="btn primary" onClick={() => { setNote(''); setAdding(true) }}>＋ {L(lang, 'Add a medicine I take', 'मेरी दवाई जोड़ें')}</button>}
    </section>
  )
}

function Reports({ data, lang, selectedReport, setSelectedReport, onUpload, onSample, onExplain }: Props) {
  const reports = reportsNewestFirst(data)
  const current = reports.find((r) => r.id === selectedReport) ?? reports[0]
  const prev = current ? reports[reports.indexOf(current) + 1] : undefined
  const prevVals = prev ? valuesOf(data, prev.id) : []
  return (
    <>
      <section className="card">
        <h2 style={{ marginTop: 0, fontSize: '1.15rem' }}>🧪 {L(lang, 'Add a lab report', 'लैब रिपोर्ट जोड़ें')}</h2>
        <div className="row">
          <label className="btn primary" style={{ display: 'inline-flex', alignItems: 'center' }}>
            📄 {L(lang, 'Upload PDF', 'PDF अपलोड करें')}
            <input type="file" accept="application/pdf" className="sr-only" onChange={(e) => { const f = e.target.files?.[0]; if (f) onUpload(f); e.target.value = '' }} />
          </label>
          <button className="btn" onClick={onSample}>{L(lang, 'Try sample report', 'नमूना रिपोर्ट आज़माएँ')}</button>
        </div>
        <p className="small muted">{L(lang, 'The report is read on this device. Values are compared only with the ranges printed on the report.', 'रिपोर्ट इसी फ़ोन पर पढ़ी जाती है। वैल्यू सिर्फ़ रिपोर्ट में छपी रेंज से मिलाई जाती हैं।')}</p>
      </section>
      {reports.length > 1 && (
        <div className="row">
          {reports.map((r) => (
            <button key={r.id} className="btn" aria-pressed={r.id === current?.id} onClick={() => setSelectedReport(r.id)}>{fmtDate(r.createdAt, lang)}</button>
          ))}
        </div>
      )}
      {current && (
        <section className="card">
          <div className="row" style={{ justifyContent: 'space-between' }}>
            <div>
              <h2 style={{ margin: 0, fontSize: '1.15rem' }}>{current.title}</h2>
              <span className="muted small">{fmtDate(current.createdAt, lang)}{prev ? L(lang, ` · compared with ${fmtDate(prev.createdAt, lang)}`, ` · ${fmtDate(prev.createdAt, lang)} से तुलना`) : ''}</span>
            </div>
            <button className="btn primary" onClick={() => onExplain(current.id)}>🔊 {L(lang, 'Explain aloud', 'सुनकर समझें')}</button>
          </div>
          <div className="table-wrap"><table>
            <thead><tr><th>{L(lang, 'Test', 'जाँच')}</th><th>{L(lang, 'Value', 'वैल्यू')}</th><th>{L(lang, 'Range', 'रेंज')}</th><th>{L(lang, 'Last', 'पिछली')}</th></tr></thead>
            <tbody>
              {valuesOf(data, current.id).map((v) => (
                <tr key={v.id} className={flag(v.value, v.lo, v.hi) !== 'normal' ? 'out' : ''}>
                  <td>{v.name}<br /><FlagChip v={v.value} lo={v.lo} hi={v.hi} lang={lang} /></td><td>{v.value} {v.unit}</td><td>{v.lo ?? ''}–{v.hi ?? ''}</td>
                  <td>{prevVals.find((x) => x.name.toLowerCase() === v.name.toLowerCase())?.value ?? '—'}</td>
                </tr>
              ))}
            </tbody>
          </table></div>
          <p className="small muted">{L(lang, 'Please talk to your doctor about these results.', 'इन नतीजों के बारे में अपने डॉक्टर से बात करें।')}</p>
        </section>
      )}
    </>
  )
}

const ICON: Record<Item['kind'], string> = { symptom: '🤒', medicine: '💊', report: '🧪', dose: '⏰' }

function Timeline({ data, lang, onRefresh, onSummary, onExport, onRestore, onDeleteAll, onLoadDemo, setTab, setSelectedReport }: Props) {
  const [q, setQ] = useState('')
  const all = useMemo(() => timeline(data, lang), [data, lang]) // not rebuilt on every keystroke
  const items = all.filter((i) => `${i.title} ${i.detail}`.toLowerCase().includes(q.toLowerCase()))
  const open = (i: Item) => {
    if (i.kind === 'report') { setSelectedReport(i.id); setTab('reports') } else setTab(i.kind === 'symptom' ? 'symptoms' : 'medicines')
  }
  return (
    <section className="card">
      <div className="row">
        <button className="btn primary" onClick={onSummary}>📋 {L(lang, 'Doctor summary', 'डॉक्टर सारांश')}</button>
        <button className="btn" onClick={onExport}>⬇️ {L(lang, 'Export', 'एक्सपोर्ट')}</button>
        <label className="btn" style={{ display: 'inline-flex', alignItems: 'center' }}>
          ⬆️ {L(lang, 'Restore backup', 'बैकअप वापस लाएँ')}
          <input type="file" accept="application/json,.json" className="sr-only" onChange={(e) => { const f = e.target.files?.[0]; if (f) onRestore(f); e.target.value = '' }} />
        </label>
        <button className="btn danger" onClick={onDeleteAll}>🗑 {L(lang, 'Delete all', 'सब मिटाएँ')}</button>
      </div>
      <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={L(lang, 'Search: sugar, Metformin, dard…', 'खोजें: sugar, Metformin, दर्द…')} style={{ marginTop: 16 }} aria-label={L(lang, 'Search records', 'रिकॉर्ड खोजें')} />
      {items.map((i) => (
        <button className="item" key={i.id} onClick={() => open(i)} style={{ width: '100%', background: 'none', border: 0, textAlign: 'left', cursor: 'pointer' }}>
          <div className="icon" aria-hidden="true">{ICON[i.kind]}</div>
          <div><h3>{i.title}</h3><p>{fmtDate(i.at, lang)} · {i.detail}</p></div>
        </button>
      ))}
      {!items.length && <p className="muted">{q ? L(lang, 'Nothing found.', 'कुछ नहीं मिला।') : L(lang, 'No records on this device.', 'इस फ़ोन में कोई रिकॉर्ड नहीं।')}</p>}
      <VoiceTest lang={lang} onRefresh={onRefresh} />
      {onLoadDemo && !data.medicines.length && !data.labReports.length && <button className="btn" onClick={onLoadDemo}>{L(lang, 'Load demo data', 'डेमो डेटा लोड करें')}</button>}
    </section>
  )
}

function VoiceTest({ lang, onRefresh }: { lang: Lang; onRefresh: () => void }) {
  const [info, setInfo] = useState('')
  const [asked, setAsked] = useState(false)
  const test = async () => {
    setInfo(L(lang, 'Speaking…', 'बोल रही हूँ…'))
    await speak(L(lang, 'This is a voice test. Can you hear this whole sentence?', 'यह आवाज़ की जाँच है। क्या आपको यह पूरा वाक्य सुनाई दिया?'), lang, true)
    setInfo(`${L(lang, 'Voice used', 'इस्तेमाल हुई आवाज़')}: ${lastVoice.name}${lastVoice.fallback ? L(lang, ' (backup voice)', ' (बैकअप आवाज़)') : ''} · ${lastVoice.log.join(' · ')}`)
    setAsked(true)
  }
  const answer = (ok: boolean) => { setSpeakerState(ok ? 'ok' : 'off'); setAsked(false); onRefresh() }
  return (
    <div className="row" style={{ marginTop: 16 }}>
      <button className="btn" onClick={test}>🔊 {L(lang, 'Test voice', 'आवाज़ जाँचें')}</button>
      {asked && <>
        <button className="btn primary" onClick={() => answer(true)}>{L(lang, 'I heard it', 'सुनाई दिया')}</button>
        <button className="btn" onClick={() => answer(false)}>{L(lang, 'No sound', 'आवाज़ नहीं आई')}</button>
      </>}
      {info && <span className="small muted" role="status">{info}</span>}
    </div>
  )
}

export function Summary({ data, lang, onClose, onPrint }: { data: Data; lang: Lang; onClose: () => void; onPrint: () => void }) {
  const s = summary(data)
  const p = data.profile
  return (
    <Modal labelledBy="sum" onClose={onClose}>
      <div className="card" id="summary">
        <h2 id="sum" style={{ marginTop: 0 }}>📋 {L(lang, 'Summary for the doctor', 'डॉक्टर के लिए सारांश')}</h2>
        <p className="muted small">{p?.name}{p?.age ? `, ${p.age}` : ''}{p?.heightCm ? ` · ${p.heightCm} cm` : ''}{p?.weightKg ? ` · ${p.weightKg} kg` : ''}{p?.conditions.length ? ` · ${p.conditions.join(', ')}` : ''} · {fmtDate(Date.now(), lang)}</p>

        <h3>{L(lang, 'Current medicines', 'अभी की दवाइयाँ')}</h3>
        <ul>{s.medicines.map((m) => <li key={m.id}>{medLabel(m)}: {medTimes(m, lang)}</li>)}</ul>
        {p?.medicationsText && <p className="small muted">{L(lang, 'Patient said: ', 'मरीज़ ने बताया: ')}{p.medicationsText === MEDS_UNKNOWN ? L(lang, 'takes medicines, names not known', 'दवाइयाँ लेते हैं, नाम नहीं पता') : p.medicationsText}</p>}

        <h3>{L(lang, 'Doses (last 30 days)', 'खुराक (पिछले 30 दिन)')}</h3>
        <p>{L(lang, `${s.taken} taken, ${s.missed.length} missed`, `${s.taken} ली, ${s.missed.length} छूटीं`)}
          {s.missed.length > 0 && `: ${s.missed.map((l) => `${data.medicines.find((m) => m.id === l.medId)?.name ?? '?'} (${fmtDate(l.createdAt, lang)}, ${L(lang, ...TIME_LABEL[l.slot])})`).join('; ')}`}</p>

        <h3>{L(lang, 'Recent symptoms', 'हाल की तकलीफ़ें')}</h3>
        {s.symptoms.length
          ? <ul>{s.symptoms.map((x) => <li key={x.id}>{fmtDate(x.createdAt, lang)}: {x.complaint}, {x.since}, {x.severity}/10{x.other !== 'None' ? `; ${x.other}` : ''}</li>)}</ul>
          : <p className="muted">{L(lang, 'None recorded.', 'कोई दर्ज नहीं।')}</p>}

        <h3>{L(lang, 'Latest lab values', 'ताज़ा लैब वैल्यू')}{s.latest ? ` (${fmtDate(s.latest.createdAt, lang)})` : ''}</h3>
        {s.labs.length ? (
          <table>
            <thead><tr><th>{L(lang, 'Test', 'जाँच')}</th><th>{L(lang, 'Now', 'अभी')}</th><th>{L(lang, 'Before', 'पहले')}</th><th>{L(lang, 'Range', 'रेंज')}</th></tr></thead>
            <tbody>{s.labs.map((v) => (
              <tr key={v.id} className={v.flag !== 'normal' ? 'out' : ''}><td>{v.name}</td><td>{v.value} {v.unit}{v.flag === 'high' ? ' ↑' : v.flag === 'low' ? ' ↓' : ''}</td><td>{v.prev ?? '—'}</td><td>{v.lo ?? ''}–{v.hi ?? ''}</td></tr>
            ))}</tbody>
          </table>
        ) : <p className="muted">{L(lang, 'No reports.', 'कोई रिपोर्ट नहीं।')}</p>}

        <p className="small muted">{L(lang, 'Made by AarogyaVoice from the patient\'s own records. Not a diagnosis.', 'मरीज़ के अपने रिकॉर्ड से AarogyaVoice ने बनाया। यह निदान नहीं है।')}</p>
        <div className="row no-print">
          <button className="btn primary" onClick={onPrint}>🖨 {L(lang, 'Print / Save PDF', 'प्रिंट / PDF')}</button>
          <button className="btn" onClick={onClose} autoFocus>{L(lang, 'Close', 'बंद करें')}</button>
        </div>
      </div>
    </Modal>
  )
}
