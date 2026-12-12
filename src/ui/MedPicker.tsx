// "Which medicine?": the closest names as big buttons, plus search over the whole directory.
// Used when a spoken name is unclear, and to add names to "My medicines".
import { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react'
import { directorySize, findMedicine, searchDirectory, type Med } from '../core/meddir'
import { canListen, listen } from '../core/speech'
import { L, type Lang } from '../core/turn'
import { MicIcon } from './Panels'

interface Props {
  lang: Lang
  options?: Med[]
  heard?: string
  title?: string
  onPick: (m: Med) => void
}

export function MedPicker({ lang, options = [], heard, title, onPick }: Props) {
  const [q, setQ] = useState('')
  const [listening, setListening] = useState(false)
  const stop = useRef<(() => void) | null>(null)
  useEffect(() => () => stop.current?.(), [])
  const size = directorySize()
  // Search only when the text changes, and let typing stay smooth while it runs (a sound-alike search over 178k names).
  const dq = useDeferredValue(q)
  const results = useMemo(() => (dq.trim() ? searchDirectory(dq) : []), [dq, size])

  function speakName() {
    if (listening) { stop.current?.(); setListening(false); return }
    setListening(true)
    stop.current = listen(lang, {
      onInterim: setQ,
      onFinal: (t, _c, alts) => { setListening(false); setQ(alts.find((a) => findMedicine(a).sure) ?? t) },
      onSilence: () => setListening(false),
      onError: () => setListening(false),
    })
  }

  const button = (m: Med, i?: number) => (
    <button key={m.name} className="btn med-option" onClick={() => onPick(m)}>
      {i !== undefined && <span className="num" aria-hidden="true">{i + 1}</span>}
      <span><b>{m.name}</b>{m.generic && <small>{m.generic}</small>}</span>
    </button>
  )

  return (
    <section className="card med-picker" aria-label={L(lang, 'Choose the medicine', 'दवाई चुनिए')}>
      <h2>💊 {title ?? (heard ? L(lang, `You said "${heard}". Which medicine is it?`, `आपने कहा “${heard}”। कौन सी दवाई है?`) : L(lang, 'Which medicine?', 'कौन सी दवाई?'))}</h2>
      {options.length > 0 && (
        <>
          <p className="small muted">{L(lang, 'Tap one, or say "first", "second"…', 'किसी एक पर टैप कीजिए, या "पहली", "दूसरी"… बोलिए')}</p>
          <div className="med-options">{options.map(button)}</div>
        </>
      )}
      <div className="row" style={{ marginTop: 12 }}>
        <input type="search" value={q} onChange={(e) => setQ(e.target.value)} style={{ flex: 1 }}
          placeholder={L(lang, `Search ${size.toLocaleString('en-IN')} medicines…`, `${size.toLocaleString('en-IN')} दवाइयों में खोजें…`)}
          aria-label={L(lang, 'Search medicines', 'दवाई खोजें')} />
        {canListen && (
          <button className={`btn ${listening ? 'primary' : ''}`} onClick={speakName} aria-label={L(lang, 'Say the name', 'नाम बोलिए')}>
            <MicIcon small />
          </button>
        )}
      </div>
      {results.length > 0 && <div className="med-options">{results.map((m) => button(m))}</div>}
      {q.trim() && !results.some((r) => r.name.toLowerCase() === q.trim().toLowerCase()) && (
        <button className="btn" style={{ marginTop: 8 }} onClick={() => onPick({ name: q.trim().replace(/\b[a-z]/g, (c) => c.toUpperCase()), generic: '' })}>
          ✍️ {L(lang, `Not in the list: keep "${q.trim()}"`, `सूची में नहीं है: “${q.trim()}” ही रखें`)}
        </button>
      )}
    </section>
  )
}
