// First screen: language → "new user or existing profile?" → pick a profile, or set one up by voice.
// Every question is spoken and shown; every answer can be spoken or typed.
import { useEffect, useRef, useState } from 'react'
import * as db from '../core/db'
import { lev, lowConfidence, norm } from '../core/guards'
import { ASK, FIELDS, LABEL, MEDS_UNKNOWN, OPTIONAL, RETRY, medsFromText, namesNotKnown, parseField, type Field } from '../core/profile'
import { conditionsFrom } from '../core/diseases'
import { canListen, listen, READ_PAUSE_MS, setSpeakerState, speak, speakerState, stopSpeaking } from '../core/speech'
import { L, type Lang } from '../core/turn'
import { MicIcon } from './Panels'

type Stage = 'lang' | 'speaker' | 'choose' | 'pick' | 'new' | 'review'
interface Props { lang: Lang | null; setLang: (l: Lang) => void; onReady: (profileId: string, isNew: boolean) => void }

const has = (t: string, w: string[]) => w.some((x) => ` ${t} `.includes(` ${x} `))

export function Welcome({ lang: chosen, setLang, onReady }: Props) {
  const lang: Lang = chosen ?? 'hi'
  const [stage, setStage] = useState<Stage>(!chosen ? 'lang' : speakerState() ? 'choose' : 'speaker')
  const [profiles, setProfiles] = useState<db.ProfileMeta[]>([])
  const [field, setField] = useState(0)
  const [answers, setAnswers] = useState<Partial<Record<Field, string>>>({})
  const [msg, setMsg] = useState('')
  const [heard, setHeard] = useState('')
  const [typed, setTyped] = useState('')
  const [listening, setListening] = useState(false)
  const [saving, setSaving] = useState(false)
  const stop = useRef<(() => void) | null>(null)
  const fails = useRef(0)
  const inputRef = useRef<HTMLInputElement>(null)
  // Speech callbacks run later; they read the latest values from here.
  const S = useRef({ stage, field, answers, lang, profiles })
  S.current = { stage, field, answers, lang, profiles }

  useEffect(() => { db.listProfiles().then(setProfiles) }, [])
  // Each new step puts focus on its heading, so keyboard and screen-reader users aren't left on a removed button.
  useEffect(() => {
    const h = document.querySelector<HTMLElement>('main h2')
    if (h) { h.tabIndex = -1; h.focus({ preventScroll: true }) }
  }, [stage, field])
  const alive = useRef(true)
  useEffect(() => () => { alive.current = false; stop.current?.(); stopSpeaking() }, [])

  const typeHint = () => L(S.current.lang, 'You can also type your answer below.', 'आप नीचे लिखकर भी जवाब दे सकते हैं।')

  async function ask(text: string, listenAfter = true) {
    stop.current?.()
    setListening(false)
    setMsg(text)
    await speak(text, S.current.lang)
    if (listenAfter && canListen && fails.current < 2) startListening()
    else inputRef.current?.focus()
  }

  function startListening() {
    if (!canListen) { setMsg((m) => (m.endsWith(typeHint()) ? m : `${m} ${typeHint()}`)); inputRef.current?.focus(); return }
    stop.current?.()
    stopSpeaking()
    setListening(true)
    setHeard('')
    stop.current = listen(S.current.lang, {
      onInterim: setHeard,
      onFinal: async (text, conf) => {
        stop.current = null
        setListening(false)
        setHeard(text)
        // Say back what was heard (unclear hearing gets "please repeat" instead).
        await new Promise((r) => setTimeout(r, READ_PAUSE_MS)) // show what was heard; the reply says it back
        if (!alive.current) return
        if (lowConfidence(conf)) return failed(L(S.current.lang, 'Sorry, I did not catch that clearly.', 'माफ़ कीजिए, ठीक से सुनाई नहीं दिया।'))
        answer(text)
      },
      onSilence: () => { stop.current = null; setListening(false); setMsg((m) => `${m} ${L(S.current.lang, 'Tap the mic to speak, or type below.', 'बोलने के लिए माइक दबाइए, या नीचे लिखिए।')}`); inputRef.current?.focus() },
      onError: () => { stop.current = null; setListening(false); setMsg((m) => `${m} ${typeHint()}`); inputRef.current?.focus() },
    })
  }

  /** Wrong or unclear answer: ask again, and after two tries stop listening and offer typing. */
  function failed(why: string) {
    fails.current++
    if (fails.current >= 2) {
      setMsg(`${why} ${L(S.current.lang, 'Please type your answer below.', 'कृपया नीचे लिखकर जवाब दीजिए।')}`)
      speak(`${why} ${L(S.current.lang, 'Please type your answer below.', 'कृपया नीचे लिखकर जवाब दीजिए।')}`, S.current.lang)
      inputRef.current?.focus()
      return
    }
    const { stage, field } = S.current
    const again = stage === 'new' ? L(S.current.lang, ...RETRY[FIELDS[field]]) : L(S.current.lang, 'Please say it again.', 'कृपया दोबारा बोलिए।')
    ask(`${why} ${again}`)
  }

  function answer(text: string) {
    const { stage, field, answers, lang, profiles } = S.current
    const t = norm(text)
    if (stage === 'lang') return chooseLang(/engl|inglish|angrezi|अंग्रेज़ी|इंग्लिश/i.test(text) || has(t, ['english']) ? 'en' : 'hi')
    if (stage === 'choose' || stage === 'pick') {
      if (stage === 'choose' && has(t, ['naya', 'nayi', 'naye', 'new', 'pehli baar', 'pahali bar', 'pahli bar', 'first time', 'register', 'sign up'])) return startNew()
      const match = findProfile(t, profiles)
      if (match) return onReady(match.id, false)
      if (stage === 'choose' && has(t, ['purana', 'purani', 'existing', 'old', 'pahale se', 'pehle se', 'already', 'login', 'log in', 'hai'])) return startPick()
      return failed(L(lang, "I couldn't find that.", 'मुझे यह नहीं मिला।'))
    }
    if (stage === 'new') {
      const f = FIELDS[field]
      const value = parseField(f, text)
      if (value === null) return failed(L(lang, 'Sorry, that did not look right.', 'माफ़ कीजिए, यह सही नहीं लगा।'))
      const next = { ...answers, [f]: value }
      setAnswers(next)
      // Implicit confirmation, before the next question: "ठीक है, उम्र: 64।"
      if (value === MEDS_UNKNOWN) {
        // Not a medicine: say what was understood, and that it's fine
        return nextField(field + 1, next, L(lang, 'Okay, you take medicines but don\'t know their names. That\'s fine: you can add them later in the Medicines tab.',
          'ठीक है, आप दवाइयाँ लेते हैं पर उनके नाम नहीं पता। कोई बात नहीं, बाद में दवाइयाँ टैब में जोड़ सकते हैं।'))
      }
      const shown = value === 'None' ? L(lang, 'none', 'कोई नहीं') : f === 'height' ? `${value} cm` : f === 'weight' ? `${value} kg` : value
      return nextField(field + 1, next, L(lang, `Okay, ${L('en', ...LABEL[f]).replace(/ \(.*\)/, '').toLowerCase()}: ${shown}.`, `ठीक है, ${L('hi', ...LABEL[f]).replace(/ \(.*\)/, '')}: ${shown}।`))
    }
    if (stage === 'review') {
      if (has(t, ['haan', 'han', 'ha', 'haa', 'ji', 'yes', 'sahi', 'theek', 'thik', 'ok', 'okay', 'correct', 'banao', 'save'])) return save(answers)
      setMsg(L(lang, 'Fix anything in the boxes above, then tap "Create profile".', 'ऊपर के खानों में जो बदलना हो बदलिए, फिर "प्रोफ़ाइल बनाएँ" दबाइए।'))
    }
  }

  function chooseLang(l: Lang) {
    setLang(l)
    S.current.lang = l
    if (!speakerState()) return testSpeaker(l)
    goChoose(l)
  }

  /** Plays a test line once per device: if nobody hears it, the app shows its replies as text instead. */
  function testSpeaker(l: Lang) {
    setStage('speaker')
    S.current.stage = 'speaker'
    const line = L(l, 'This is a sound test. Can you hear me?', 'यह आवाज़ की जाँच है। क्या आपको मेरी आवाज़ सुनाई दे रही है?')
    setMsg(line)
    speak(line, l, true)
  }

  function speakerAnswer(heardIt: boolean) {
    setSpeakerState(heardIt ? 'ok' : 'off')
    goChoose(S.current.lang)
  }

  function goChoose(l: Lang) {
    setStage('choose')
    S.current.stage = 'choose'
    fails.current = 0
    ask(L(l, 'Are you a new user, or do you already have a profile on this app?', 'क्या आप नए यूज़र हैं, या इस ऐप पर आपकी प्रोफ़ाइल पहले से है?'))
  }

  function startNew() {
    setStage('new')
    S.current.stage = 'new'
    setAnswers({})
    nextField(0, {})
  }

  function startPick() {
    setStage('pick')
    S.current.stage = 'pick'
    fails.current = 0
    ask(L(S.current.lang, 'Please say your name, or tap it.', 'अपना नाम बोलिए, या उस पर टैप कीजिए।'))
  }

  function nextField(i: number, ans: Partial<Record<Field, string>>, heardBack = '') {
    fails.current = 0
    setTyped('')
    setHeard('')
    if (i >= FIELDS.length) {
      setStage('review')
      S.current.stage = 'review'
      const l = S.current.lang
      const summary = FIELDS.filter((f) => ans[f]).map((f) => `${L(l, ...LABEL[f])}: ${ans[f] === 'None' ? L(l, 'none', 'कोई नहीं') : ans[f] === MEDS_UNKNOWN ? L(l, 'takes medicines, names not known', 'दवाइयाँ लेते हैं, नाम नहीं पता') : ans[f]}`).join('। ')
      return ask(`${heardBack} ${summary}। ${L(l, 'Is this correct? Say "yes" to create your profile.', 'क्या यह सही है? प्रोफ़ाइल बनाने के लिए "हाँ" बोलिए।')}`.trim())
    }
    setField(i)
    S.current.field = i
    ask(`${heardBack} ${L(S.current.lang, ...ASK[FIELDS[i]])}`.trim())
  }

  async function save(ans: Partial<Record<Field, string>>) {
    if (saving) return
    const l = S.current.lang
    if (!ans.name?.trim() || !parseField('age', ans.age ?? '')) {
      return ask(L(l, 'Name and age are needed. Please fill them in above.', 'नाम और उम्र ज़रूरी हैं। कृपया ऊपर भरिए।'), false)
    }
    setSaving(true)
    stop.current?.()
    const list = (v?: string) => (v && v !== 'None' ? v.split(/,|;| aur | and |और/).map((x) => x.trim()).filter(Boolean) : [])
    const id = await db.createProfile({
      name: ans.name.trim(),
      age: Number(parseField('age', ans.age ?? '')),
      heightCm: ans.height ? Number(parseField('height', ans.height)) || undefined : undefined,
      weightKg: ans.weight ? Number(parseField('weight', ans.weight)) || undefined : undefined,
      conditions: list(ans.conditions && ans.conditions !== 'None' ? conditionsFrom(ans.conditions) ?? ans.conditions : ans.conditions), // typed edits too
      // a typed edit is understood too ("pata nahi" is saved as "names not known", never as a medicine)
      medicationsText: ans.medications && ans.medications !== 'None' ? (parseField('medications', ans.medications) ?? ans.medications) : undefined,
    }, medsFromText(parseField('medications', ans.medications ?? '') ?? ''))
    onReady(id, true)
  }

  function submitTyped(e: React.FormEvent) {
    e.preventDefault()
    if (!typed.trim()) return
    stop.current?.()
    fails.current = 0
    const t = typed
    setTyped('')
    setHeard(t)
    answer(t)
  }

  const f = FIELDS[field]
  const mic = (
    <button className={`mic ${listening ? 'live' : ''}`} onClick={() => (listening ? (stop.current?.(), setListening(false)) : (fails.current = 0, startListening()))}
      aria-label={listening ? L(lang, 'Stop listening', 'सुनना बंद करें') : L(lang, 'Answer by voice', 'बोलकर जवाब दें')}>
      <MicIcon />
    </button>
  )
  const transcript = (msg || heard) && (
    <div className="well transcript">
      {heard && <div className="you" style={{ color: 'var(--text)', fontWeight: 700 }}>🗣 {heard}</div>}
      <div className="bot">{msg}</div>
    </div>
  )
  const typeBox = (placeholder: string) => (
    <form className="row" style={{ width: '100%' }} onSubmit={submitTyped}>
      <input ref={inputRef} type="text" value={typed} onChange={(e) => setTyped(e.target.value)} style={{ flex: 1 }}
        placeholder={placeholder} aria-label={placeholder} />
      <button className="btn primary" disabled={!typed.trim()}>{L(lang, 'Next', 'आगे')}</button>
    </form>
  )

  return (
    <main className="app">
      <p className="sr-only" aria-live="polite">{msg}</p>
      <header className="brand" style={{ textAlign: 'center', marginTop: 16 }}>
        <h1>AarogyaVoice</h1>
        <p>{L(lang, 'One conversation. Your entire healthcare journey.', 'एक बातचीत। आपकी पूरी सेहत का सफ़र।')}</p>
      </header>

      {stage === 'lang' && (
        <section className="card" style={{ textAlign: 'center' }}>
          <h2>🙏 नमस्ते! Namaste!</h2>
          <p>Hindi ya English? · हिंदी या English?</p>
          <div className="row" style={{ justifyContent: 'center' }}>
            <button className="btn primary" lang="hi" onClick={() => chooseLang('hi')}>हिंदी</button>
            <button className="btn primary" lang="en" onClick={() => chooseLang('en')}>English</button>
            {canListen && <button className="btn" onClick={() => ask('नमस्ते! Hindi ya English?')}><MicIcon small /> बोलिए</button>}
          </div>
          {transcript}
        </section>
      )}

      {stage === 'speaker' && (
        <section className="card voice" style={{ textAlign: 'center' }}>
          <h2 style={{ margin: 0 }}>🔊 {L(lang, 'Sound check', 'आवाज़ की जाँच')}</h2>
          <p>{L(lang, 'Can you hear the app speaking?', 'क्या आपको ऐप की आवाज़ सुनाई दे रही है?')}</p>
          <div className="row" style={{ justifyContent: 'center' }}>
            <button className="btn primary" onClick={() => speakerAnswer(true)}>✓ {L(lang, 'Yes, I can hear it', 'हाँ, सुनाई दिया')}</button>
            <button className="btn" onClick={() => speakerAnswer(false)}>✕ {L(lang, 'No sound', 'आवाज़ नहीं आई')}</button>
          </div>
          <button className="btn" onClick={() => testSpeaker(lang)}>🔁 {L(lang, 'Play again', 'फिर से सुनाएँ')}</button>
          <p className="small muted">{L(lang, 'Check the volume first. If there is no sound, the app will show its replies as text.', 'पहले आवाज़ (volume) बढ़ाकर देखिए। आवाज़ न आए तो ऐप जवाब लिखकर दिखाएगा।')}</p>
        </section>
      )}

      {stage === 'choose' && (
        <section className="card voice" style={{ textAlign: 'center' }}>
          <h2 style={{ margin: 0 }}>{L(lang, 'Who is using AarogyaVoice?', 'AarogyaVoice कौन इस्तेमाल कर रहा है?')}</h2>
          <div className="row" style={{ justifyContent: 'center' }}>
            <button className="btn primary" onClick={startNew}>＋ {L(lang, 'I am a new user', 'मैं नया यूज़र हूँ')}</button>
            <button className="btn primary" onClick={startPick}>👤 {L(lang, 'I have a profile', 'मेरी प्रोफ़ाइल पहले से है')}</button>
          </div>
          {mic}
          {transcript}
          <button className="btn" onClick={() => { setLang(lang === 'en' ? 'hi' : 'en'); S.current.lang = lang === 'en' ? 'hi' : 'en' }}>{lang === 'en' ? 'हिंदी' : 'English'}</button>
        </section>
      )}

      {stage === 'pick' && (
        <section className="card voice">
          <h2 style={{ margin: 0 }}>{L(lang, 'Choose your profile', 'अपनी प्रोफ़ाइल चुनिए')}</h2>
          <div style={{ width: '100%' }}>
            {profiles.map((p) => (
              <button key={p.id} className="item" onClick={() => onReady(p.id, false)} style={{ width: '100%', background: 'none', border: 0, textAlign: 'left', cursor: 'pointer' }}>
                <div className="icon" aria-hidden="true">👤</div>
                <div><h3>{p.name}</h3></div>
              </button>
            ))}
          </div>
          {mic}
          {transcript}
          {typeBox(L(lang, 'Or type your name…', 'या अपना नाम लिखिए…'))}
          <button className="btn" onClick={() => { setStage('choose'); setMsg('') }}>← {L(lang, 'Back', 'वापस')}</button>
        </section>
      )}

      {stage === 'new' && (
        <section className="card voice">
          <p className="muted small" style={{ margin: 0 }}>{L(lang, `Question ${field + 1} of ${FIELDS.length}`, `सवाल ${field + 1} / ${FIELDS.length}`)}</p>
          <h2 style={{ margin: 0, textAlign: 'center' }}>{L(lang, ...ASK[f])}</h2>
          {mic}
          {transcript}
          {typeBox(L(lang, `Type your ${L('en', ...LABEL[f]).toLowerCase()}…`, `${L('hi', ...LABEL[f])} लिखिए…`))}
          <div className="row">
            {field > 0 && <button className="btn" onClick={() => nextField(field - 1, answers)}>← {L(lang, 'Back', 'वापस')}</button>}
            {OPTIONAL.has(f) && <button className="btn" onClick={() => { const next = { ...answers }; delete next[f]; setAnswers(next); nextField(field + 1, next) }}>{L(lang, 'Skip', 'छोड़ें')} →</button>}
          </div>
        </section>
      )}

      {stage === 'review' && (
        <section className="card">
          <h2 style={{ marginTop: 0 }}>{L(lang, 'Check your details', 'अपनी जानकारी जाँचिए')}</h2>
          {FIELDS.map((k) => (
            <label key={k} style={{ display: 'block', marginBottom: 12 }}>
              <span className="muted small">{L(lang, ...LABEL[k])}{OPTIONAL.has(k) ? '' : ' *'}</span>
              <input type="text" value={answers[k] ?? ''} onChange={(e) => setAnswers({ ...answers, [k]: e.target.value })} />
            </label>
          ))}
          {answers.medications && answers.medications !== 'None' && (
            <p className="small muted">{L(lang, 'Medicines I recognised: ', 'पहचानी गई दवाइयाँ: ')}{medsFromText(answers.medications).map((m) => m.name).join(', ') || (answers.medications === MEDS_UNKNOWN || namesNotKnown(answers.medications)
              ? L(lang, 'none: you don\'t know the names yet. Add them later in the Medicines tab.', 'कोई नहीं: अभी नाम नहीं पता। बाद में दवाइयाँ टैब में जोड़ सकते हैं।')
              : L(lang, 'none (saved as text)', 'कोई नहीं (लिखकर सेव होगा)'))}</p>
          )}
          <div className="voice" style={{ marginTop: 0 }}>{mic}{transcript}</div>
          <div className="row" style={{ marginTop: 12 }}>
            <button className="btn primary" disabled={saving} onClick={() => save(answers)}>✓ {L(lang, 'Create profile', 'प्रोफ़ाइल बनाएँ')}</button>
            <button className="btn" onClick={() => nextField(0, answers)}>{L(lang, 'Answer again by voice', 'फिर से बोलकर बताएँ')}</button>
          </div>
        </section>
      )}

      <p className="disclaimer">{L(lang, 'Profiles and records are stored only on this device. No account or password is sent anywhere.', 'प्रोफ़ाइल और रिकॉर्ड सिर्फ़ इसी फ़ोन में रहते हैं। कोई अकाउंट या पासवर्ड कहीं नहीं भेजा जाता।')}</p>
    </main>
  )
}

function findProfile(t: string, profiles: db.ProfileMeta[]) {
  let best: db.ProfileMeta | undefined
  let bestD = 1
  for (const p of profiles) {
    const name = norm(p.name).replace(/\bdemo\b/, '').trim()
    if (!name) continue
    if (` ${t} `.includes(` ${name.split(' ')[0]} `)) return p
    const d = lev(t, name) / Math.max(t.length, name.length)
    if (d < bestD) { bestD = d; best = p }
  }
  return bestD <= 0.34 ? best : undefined
}
