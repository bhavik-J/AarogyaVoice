// Voice self-test (open /?voicetest): speaks 6 typical lines with the app's real speech code, records what
// the browser reports for each, asks what the person actually heard, and sends the report to the local server.
import { useEffect, useState } from 'react'
import { lastVoice, setSpeakerState, speak } from '../core/speech'
import type { Lang } from '../core/turn'

const LINES: [Lang, string][] = [
  ['hi', 'नमस्ते! मैं AarogyaVoice हूँ।'],
  ['hi', 'यह कब से हो रहा है?'],
  ['hi', 'आपने कहा: do din se'],
  ['hi', 'Metformin 500 mg (पाँच सौ, five hundred), सुबह और रात, खाने के बाद। सही है?'],
  ['en', 'This is an English sentence. Can you hear it clearly?'],
  ['hi', 'पेट में दर्द है। कब से: दो दिन से। तकलीफ़ सात में से दस। और तकलीफ़: उल्टी। दवाई: कोई नहीं। क्या मैं इसे सेव करूँ? अपने डॉक्टर से बात करें।'],
]

interface Row { n: number; text: string; voice: string; backup: boolean; problems: string[]; ms: number; tooFast: boolean }

export function VoiceSelfTest() {
  const [voices, setVoices] = useState<{ name: string; lang: string; local: boolean }[]>([])
  const [rows, setRows] = useState<Row[]>([])
  const [running, setRunning] = useState(false)
  const [heard, setHeard] = useState('')
  const [missing, setMissing] = useState('')
  const [sent, setSent] = useState('')

  useEffect(() => {
    if (typeof speechSynthesis === 'undefined') return
    const load = () => setVoices(speechSynthesis.getVoices().map((v) => ({ name: v.name, lang: v.lang, local: v.localService })))
    load()
    speechSynthesis.addEventListener('voiceschanged', load)
    return () => speechSynthesis.removeEventListener('voiceschanged', load)
  }, [])

  async function run() {
    setRunning(true)
    setRows([])
    setHeard('')
    setSent('')
    const out: Row[] = []
    for (const [i, [lang, text]] of LINES.entries()) {
      const t0 = performance.now()
      await speak(text, lang, true)
      const ms = Math.round(performance.now() - t0)
      // A sentence "finishing" much faster than it can be said means no sound actually played.
      out.push({ n: i + 1, text, voice: lastVoice.name, backup: lastVoice.fallback, problems: lastVoice.log.slice(1), ms, tooFast: ms < text.length * 25 })
      setRows([...out])
    }
    setRunning(false)
  }

  async function report(answer: string) {
    setHeard(answer)
    // Heard everything: make sure the app talks in conversations too (it stays silent in text-only mode).
    if (answer === 'all') setSpeakerState('ok')
    const body = { userAgent: navigator.userAgent, voices, lines: rows, heard: answer, missing }
    try {
      const r = await fetch('/api/voicetest', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
      setSent(r.ok ? 'Report sent ✓' : `Report not sent (${r.status})`)
    } catch { setSent('Report not sent (no server)') }
  }

  const hindi = voices.filter((v) => v.lang.toLowerCase().startsWith('hi'))
  return (
    <main className="app">
      <section className="card">
        <h1 style={{ marginTop: 0 }}>🔊 आवाज़ टेस्ट · Voice test</h1>
        <p className="small muted">{navigator.userAgent}</p>
        <p><b>{voices.length}</b> voices · Hindi: {hindi.length ? hindi.map((v) => `${v.name}${v.local === false ? ' (online)' : ''}`).join(', ') : <b>none installed</b>}</p>
        <button className="btn primary" disabled={running} onClick={run} style={{ fontSize: '1.2rem' }}>
          ▶ {running ? 'बोल रही हूँ… · Speaking…' : 'आवाज़ टेस्ट शुरू करें · Start voice test'}
        </button>
      </section>

      {rows.length > 0 && (
        <section className="card">
          <table>
            <thead><tr><th>#</th><th>Line</th><th>Voice</th><th>Result</th></tr></thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.n} className={r.problems.length || r.tooFast ? 'out' : ''}>
                  <td>{r.n}</td><td>{r.text}</td><td>{r.voice}{r.backup ? ' (backup)' : ''}</td>
                  <td>{r.problems.length ? r.problems.join('; ') : r.tooFast ? `ended in ${r.ms} ms (no sound?)` : `${(r.ms / 1000).toFixed(1)} s ✓`}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}

      {rows.length === LINES.length && !running && (
        <section className="card">
          <h2 style={{ marginTop: 0 }}>क्या आपने सभी 6 वाक्य पूरे सुने? · Did you hear all 6 in full?</h2>
          <label className="small muted">If some were missing, which numbers? (e.g. 2, 6)
            <input type="text" value={missing} onChange={(e) => setMissing(e.target.value)} />
          </label>
          <div className="row" style={{ marginTop: 12 }}>
            <button className="btn primary" onClick={() => report('all')}>हाँ, सब · Yes, all</button>
            <button className="btn" onClick={() => report('some')}>कुछ · Some</button>
            <button className="btn" onClick={() => report('none')}>कोई नहीं · None</button>
          </div>
          {heard && <p role="status">{sent}</p>}
        </section>
      )}
    </main>
  )
}
