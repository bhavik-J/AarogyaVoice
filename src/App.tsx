import { useEffect, useRef, useState } from 'react'
import * as db from './core/db'
import { isRedFlag, lowConfidence, norm } from './core/guards'
import { checkServer, understand } from './core/llm'
import { pickBestHearing } from './core/rules'
import { dueNow, reminderReply, SNOOZE_MS, type Due, type ReminderState } from './core/reminders'
import { explain, parseRows, pdfLines } from './core/reports'
import { canListen, listen, READ_PAUSE_MS, setSpeakerState, setSpeechEngine, speak, speakerState, speechEngine, stopSpeaking } from './core/speech'
import { foodText, L, restate, SAY, step, type Action, type Flow, type Lang, type Mode } from './core/turn'
import { answer, reportsNewestFirst, valuesOf } from './core/vault'
import { MicIcon, Modal, Panels, Summary, type Tab } from './ui/Panels'
import { Welcome } from './ui/Welcome'
import { MedPicker } from './ui/MedPicker'
import { fetchDirectory, lookup, setLearned, type Med } from './core/meddir'

const savedLang = (): Lang | null => { try { const l = localStorage.getItem('av-lang'); return l === 'en' || l === 'hi' ? l : null } catch { return null } }

export default function App() {
  const [data, setData] = useState<db.Data | null>(null)
  const [profileId, setProfileId] = useState<string | null>(null)
  const [chosenLang, setChosenLang] = useState<Lang | null>(savedLang)
  const [ai, setAi] = useState(false)
  const [mode, setMode] = useState<Mode>('IDLE')
  const [flow, setFlow] = useState<Flow | null>(null)
  const [you, setYou] = useState('')
  const [bot, setBot] = useState('')
  const [interim, setInterim] = useState('')
  const [readBackPause, setReadBackPause] = useState(false)
  const [typed, setTyped] = useState('')
  const [unsure, setUnsure] = useState<string | null>(null)
  const [tab, setTab] = useState<Tab>('symptoms')
  const [toast, setToast] = useState<string | null>(null)
  const [askBackupSaved, setAskBackupSaved] = useState(false)
  const toastRef = useRef<HTMLDivElement>(null)
  // The message hides after 10 s so it doesn't cover buttons, but never while someone is on its Undo/close buttons.
  useEffect(() => {
    if (!toast) return
    const t = setInterval(() => { if (!toastRef.current?.contains(document.activeElement)) setToast(null) }, 10_000)
    return () => clearInterval(t)
  }, [toast])
  const [redFlag, setRedFlag] = useState(false)
  const [showSummary, setShowSummary] = useState(false)
  const [selectedReport, setSelectedReport] = useState<string | null>(null)
  const [reminder, setReminder] = useState<Due | null>(null)

  const lang: Lang = chosenLang ?? 'hi'
  // Speech callbacks fire later; they read the latest state from here instead of a stale closure.
  const S = useRef({ data, flow, reminder, lang, ai, profileId, redFlag })
  S.current = { data, flow, reminder, lang, ai, profileId, redFlag }
  const remState = useRef<ReminderState>({})
  const fails = useRef(0)
  const silences = useRef(0)
  const voice = useRef(false)
  const stopListening = useRef<(() => void) | null>(null)
  const typedRef = useRef<HTMLInputElement>(null)
  const busy = useRef(false) // a turn is being understood/saved: ignore a second tap and hold reminders
  /** Stops the microphone and forgets it, so the next tap starts listening again. */
  const stopMic = () => { stopListening.current?.(); stopListening.current = null }

  const refresh = async () => { const d = await db.loadAll(); setLearned(d.vocab); setData(d); return d }
  const [dirSize, setDirSize] = useState(0)
  const [stt, setStt] = useState('') // name of the server's speech-to-text engine, '' = browser
  const [tts, setTts] = useState('') // name of the server's voice for replies, '' = the browser's voices
  const sttName = useRef('') // kept for the "couldn't reach it" message after the switch to the browser
  useEffect(() => { checkServer().then(({ ai, stt, tts }) => { setAi(ai); setStt(stt); setTts(tts); sttName.current = stt; setSpeechEngine(stt ? 'server' : 'browser') }) }, [])
  useEffect(() => { document.documentElement.lang = lang }, [lang]) // screen readers pronounce the chosen language
  // Anything that fails outside a screen (a save, a refresh) shows a calm message instead of silently stopping.
  useEffect(() => {
    const onFail = (e: PromiseRejectionEvent) => {
      console.error(e.reason)
      setToast(L(S.current.lang, 'Something went wrong. Please try again; your records are safe.', 'कुछ गड़बड़ हुई। दोबारा कोशिश कीजिए; आपके रिकॉर्ड सुरक्षित हैं।'))
    }
    window.addEventListener('unhandledrejection', onFail)
    return () => window.removeEventListener('unhandledrejection', onFail)
  }, [])

  const restMode = (): Mode => { const f = S.current.flow; return f ? (f.confirming ? 'CONFIRMING' : 'CLARIFYING') : 'IDLE' }

  async function say(text: string, then?: 'listen') {
    setBot(text)
    const finished = await speak(text, S.current.lang)
    if (then === 'listen' && voice.current && finished) startListening()
  }

  function startListening() {
    const lang = S.current.lang
    if (!canListen) {
      setBot(L(lang, 'Voice input is not supported in this browser. Please type below.', 'इस ब्राउज़र में आवाज़ नहीं चलती। नीचे लिखिए।'))
      typedRef.current?.focus()
      return
    }
    stopSpeaking()
    stopMic()
    voice.current = true
    setMode('LISTENING')
    setInterim('')
    stopListening.current = listen(lang, {
      onInterim: setInterim,
      onFinal: (text, conf, alts) => { stopListening.current = null; setInterim(''); heard(text, conf, alts) },
      onSilence: () => {
        stopListening.current = null
        setInterim('')
        setMode(restMode())
        if (S.current.reminder) return reminderNoAnswer()
        // Mid-flow, keep the open question on screen; only the idle screen shows the hints.
        silences.current++
        if (silences.current === 1) {
          const prompt = L(lang, "I'm listening. Please speak.", 'मैं सुन रही हूँ, बोलिए।')
          if (!S.current.flow) setBot(prompt)
          speak(prompt, lang).then(() => voice.current && startListening())
          return
        }
        silences.current = 0
        if (!S.current.flow) setBot(L(lang, 'Tap the mic when you are ready.', 'जब तैयार हों, माइक दबाइए।'))
      },
      onError: (e) => {
        stopListening.current = null
        setMode(restMode())
        if (e === 'server') setStt('') // speech.listen() already switched to the browser engine
        setBot(e === 'not-allowed' || e === 'service-not-allowed'
          ? L(lang, 'Microphone permission is off. Please allow it, or type below.', 'माइक की अनुमति बंद है। अनुमति दीजिए या नीचे लिखिए।')
          : e === 'server'
            ? L(lang, `Couldn't reach ${sttName.current}, so I switched to the browser's speech recognition. Please say it again.`, `${sttName.current} से जुड़ नहीं पाई, इसलिए ब्राउज़र की आवाज़-पहचान पर बदल दिया। कृपया दोबारा बोलिए।`)
            : L(lang, 'Voice is not working right now. Please type below.', 'आवाज़ अभी काम नहीं कर रही। नीचे लिखिए।'))
      },
    }, [...(S.current.data?.medicines ?? []), ...(S.current.data?.vocab ?? [])].map((m) => m.name)) // spell these right
  }

  async function heard(first: string, confidence: number, alternatives: string[] = [first]) {
    const lang = S.current.lang
    const { flow, data } = S.current
    // Of the engine's guesses, use the one that makes most sense here (e.g. names a real medicine).
    const text = pickBestHearing(alternatives, { intent: flow?.intent, ask: flow?.ask, options: flow?.options, confirming: flow?.confirming, myMeds: data?.medicines.map((m) => m.name) ?? [] }) || first
    silences.current = 0
    // Show what was heard for a moment (an emergency goes straight on). The reply then says it back in other words.
    setYou(text)
    setReadBackPause(true)
    if (!isRedFlag(text)) await new Promise((r) => setTimeout(r, READ_PAUSE_MS))
    setReadBackPause(false)
    if (!isRedFlag(text) && lowConfidence(confidence)) {
      setYou(text)
      setUnsure(text)
      setMode(restMode())
      fails.current++
      if (fails.current >= 2) {
        fails.current = 0
        voice.current = false
        say(L(lang, "I'm having trouble hearing you. Please fix the text below, type, or use the buttons.", 'सुनने में दिक्कत हो रही है। नीचे लिखा ठीक कीजिए, लिखिए, या बटन दबाइए।'))
        return
      }
      say(L(lang, 'Sorry, I did not catch that. Please say it again.', 'माफ़ कीजिए, ठीक से सुनाई नहीं दिया। दोबारा बोलिए।'), 'listen')
      return
    }
    fails.current = 0
    handleText(text, true)
  }

  /** `spoken`: the text came from the microphone, so the reply starts by saying back what was understood. */
  async function handleText(text: string, spoken = false) {
    const { flow, data, reminder, lang, ai } = S.current
    if (!data || !text.trim() || busy.current) return
    busy.current = true
    try { await handleTurn(text, flow, data, reminder, lang, ai, spoken) } finally { busy.current = false }
  }

  async function handleTurn(text: string, flow: Flow | null, data: db.Data, reminder: Due | null, lang: Lang, ai: boolean, spoken: boolean) {
    setYou(text)
    setUnsure(null)
    if (isRedFlag(text)) return showRedFlag()
    if (reminder) return reminderAnswer(text, reminder)

    const ctx = { intent: flow?.intent, ask: flow?.ask, options: flow?.options, confirming: flow?.confirming, myMeds: data.medicines.map((m) => m.name) }
    const parsed = await understand(text, ctx, ai)
    const s = step(flow, parsed, lang, data.medicines.map((m) => m.name))
    // Implicit confirmation: "ठीक है, तो यह do din se हो रहा है।" + the next question, in one reply.
    const heardBack = spoken ? restate(flow, parsed, lang) : ''
    if (heardBack) s.say = `${heardBack} ${s.say}`
    if (s.action?.type === 'save') {
      // Only say "saved" once the write really happened; on failure keep the answer and ask again.
      if (!(await act(s.action))) {
        setFlow(flow)
        setMode('CONFIRMING')
        return say(L(lang, "I couldn't save that. Nothing is lost. Please say \"yes\" again.", 'सेव नहीं हो पाया, कुछ खोया नहीं। दोबारा "हाँ" बोलिए।'), 'listen')
      }
      setFlow(null)
      setMode('SAVED')
      busy.current = false
      return say(s.say)
    }
    setFlow(s.flow)
    S.current.flow = s.flow // a tap arriving before React re-renders must see the new step
    setMode(s.mode)
    if (s.mode === 'RED_FLAG') return showRedFlag()
    if (s.action) await act(s.action)
    busy.current = false
    if (s.say) await say(s.say, s.mode === 'CLARIFYING' || s.mode === 'CONFIRMING' ? 'listen' : undefined)
  }

  function showRedFlag() {
    stopMic()
    voice.current = false
    setFlow(null)
    setReminder(null)
    setMode('RED_FLAG')
    setRedFlag(true)
    say(SAY.redFlag(S.current.lang))
  }

  /** Carries out an action. Returns false only when a save failed. */
  async function act(a: Action): Promise<boolean> {
    const { data, lang } = S.current
    if (!data) return false
    if (a.type === 'save') {
      try {
      const s = a.flow.slots
      const base = { id: db.uid(), createdAt: Date.now() }
      if (a.flow.intent === 'symptom') {
        await db.saveUndoable('symptoms', [{ ...base, complaint: s.complaint, since: s.since, severity: s.severity, other: s.other, meds: s.meds, medsPhoto: s.medsPhoto }])
        setTab('symptoms')
      } else {
        // Also remember the name (and how it was said) in "My medicines"; "undo" takes both back.
        const learned = await db.medicineListChange(s.name, s.heardName, lookup(s.name).generic || undefined)
        await db.saveUndoable('medicines', [{ ...base, name: s.name, dose: s.dose, times: s.times, food: s.food }],
          learned ? [{ store: 'vocab', recs: [learned.next] }] : [], learned?.prev ? [{ store: 'vocab', recs: [learned.prev] }] : [])
        setTab('medicines')
      }
      await refresh()
      setToast(SAY.saved(lang))
      } catch (e) {
        console.error('save failed', e)
        return false
      }
    } else if (a.type === 'undo') {
      const removed = await db.undoLast()
      await refresh()
      setToast(null)
      await say(removed ? L(lang, 'Done. I removed the last thing I saved.', 'ठीक है, आख़िरी सेव की गई चीज़ हटा दी।') : L(lang, 'There is nothing to undo.', 'हटाने के लिए कुछ नहीं है।'))
    } else if (a.type === 'history') {
      const res = answer(a.topic, data, lang)
      if (res.ref === 'summary') setShowSummary(true)
      else if (res.ref && data.labReports.some((r) => r.id === res.ref)) { setTab('reports'); setSelectedReport(res.ref) }
      else if (res.ref) setTab('symptoms')
      else if (a.topic === 'medicine' || a.topic === 'doses') setTab('medicines')
      await say(res.say)
    } else {
      await explainReport()
    }
    return true
  }

  async function explainReport(id?: string, d = S.current.data) {
    const lang = S.current.lang
    if (!d) return
    const reports = reportsNewestFirst(d)
    setTab('reports')
    if (!reports.length) return say(L(lang, 'No reports yet. Please upload a lab report PDF.', 'अभी कोई रिपोर्ट नहीं है। लैब रिपोर्ट की PDF अपलोड कीजिए।'))
    const i = Math.max(0, id ? reports.findIndex((r) => r.id === id) : 0)
    setSelectedReport(reports[i].id)
    await say(explain(valuesOf(d, reports[i].id), reports[i + 1] ? valuesOf(d, reports[i + 1].id) : [], lang))
  }

  async function onUpload(file: File) {
    const lang = S.current.lang
    setTab('reports')
    if (!/\.pdf$/i.test(file.name) && file.type !== 'application/pdf') {
      return say(L(lang, 'Reading photos is coming soon. For now, please upload the report as a PDF.', 'फ़ोटो पढ़ना जल्द आएगा। अभी रिपोर्ट की PDF अपलोड कीजिए।'))
    }
    setBot(L(lang, 'Reading your report…', 'रिपोर्ट पढ़ रही हूँ…'))
    let lines: string[]
    try { lines = await pdfLines(file) } catch {
      return say(L(lang, "I couldn't open this file. Please try another PDF.", 'यह फ़ाइल नहीं खुली। दूसरी PDF आज़माइए।'))
    }
    const rows = parseRows(lines)
    if (!rows.length) {
      return say(L(lang, "I couldn't read any test name, value and range in this file. Please upload a clearer PDF.", 'इस फ़ाइल में जाँच का नाम, वैल्यू और रेंज नहीं पढ़ पाई। साफ़ PDF अपलोड कीजिए।'))
    }
    const dated = lines.join(' ').match(/\b(\d{1,2} [A-Za-z]{3,9} \d{4})\b/)
    const at = dated && !isNaN(Date.parse(dated[1])) ? Date.parse(dated[1]) : Date.now()
    const id = db.uid()
    try {
      await db.saveUndoable('labReports', [{ id, createdAt: at, title: `Lab report (${file.name})`, fileName: file.name, file }],
        [{ store: 'labValues', recs: rows.map((r) => ({ id: db.uid(), createdAt: at, reportId: id, ...r })) }])
    } catch (e) {
      console.error('report save failed', e)
      return say(L(lang, "I couldn't save this report. Please try again.", 'यह रिपोर्ट सेव नहीं हो पाई। दोबारा कोशिश कीजिए।'))
    }
    const fresh = await refresh()
    setToast(L(lang, `Report saved: ${rows.length} values read.`, `रिपोर्ट सेव हुई: ${rows.length} वैल्यू पढ़ीं।`))
    await explainReport(id, fresh)
  }

  async function onSample() {
    const blob = await (await fetch('/demo/lab-report-nov-2026.pdf')).blob()
    onUpload(new File([blob], 'lab-report-nov-2026.pdf', { type: 'application/pdf' }))
  }

  // --- Reminders ---
  async function startReminder(due: Due) {
    const lang = S.current.lang
    const st = (remState.current[due.key] ??= { attempts: 0, snoozeUntil: 0 })
    st.attempts++
    setReminder(due)
    const text = L(lang, `Time for ${due.med.name} ${due.med.dose} mg${foodText(due.med.food, lang)}. Have you taken it?`,
      `${due.med.name} ${due.med.dose} mg${foodText(due.med.food, lang)} का समय हो गया। ले ली?`)
    if (document.hidden && 'Notification' in window && Notification.permission === 'granted') new Notification('AarogyaVoice', { body: text })
    voice.current = true
    await say(text, 'listen')
  }

  async function logDose(due: Due, status: 'taken' | 'missed'): Promise<boolean> {
    try {
      // Not undoable: "undo" must keep meaning the last thing the person saved, not a reminder answer.
      await db.put('doseLogs', { id: db.uid(), createdAt: Date.now(), medId: due.med.id, date: due.date, slot: due.slot, status })
    } catch (e) {
      console.error('dose log failed', e)
      setToast(L(S.current.lang, "Couldn't note this dose. Please tap it again.", 'यह खुराक नोट नहीं हो पाई। दोबारा दबाइए।'))
      return false
    }
    delete remState.current[due.key]
    setReminder(null)
    await refresh()
    return true
  }

  async function reminderAnswer(text: string, due: Due) {
    const lang = S.current.lang
    const r = reminderReply(text)
    if (r === 'taken') { if (!(await logDose(due, 'taken'))) return; return say(L(lang, 'Noted. Thank you!', 'नोट कर लिया। धन्यवाद!')) }
    if (r === 'snooze') {
      remState.current[due.key].snoozeUntil = Date.now() + SNOOZE_MS
      setReminder(null)
      return say(L(lang, "Okay, I'll remind you in 15 minutes.", 'ठीक है, 15 मिनट बाद फिर याद दिलाऊँगी।'))
    }
    say(L(lang, 'Please say "yes" or "later".', 'कृपया "हाँ" या "बाद में" बोलिए।'), 'listen')
  }

  async function reminderNoAnswer() {
    const due = S.current.reminder
    if (!due) return
    const lang = S.current.lang
    if (remState.current[due.key].attempts >= 2) {
      if (!(await logDose(due, 'missed'))) return
      return say(L(lang, `No answer, so I marked ${due.med.name} as missed.`, `जवाब नहीं मिला, इसलिए ${due.med.name} छूटी हुई लिख दी।`))
    }
    // Silence never closes the reminder: the buttons stay for a slow tap, and it asks again in 15 minutes.
    remState.current[due.key].snoozeUntil = Date.now() + SNOOZE_MS
    setBot(L(lang, "No answer. Tap a button, or I'll ask again in 15 minutes.", 'जवाब नहीं मिला। बटन दबाइए, या 15 मिनट बाद फिर पूछूँगी।'))
    setTimeout(() => { if (S.current.reminder?.key === due.key) startReminder(due) }, SNOOZE_MS)
  }

  useEffect(() => {
    const id = setInterval(() => {
      const { data, reminder, flow, profileId } = S.current
      if (!profileId || !data || reminder || flow || stopListening.current || busy.current || S.current.redFlag) return
      const due = dueNow(data.medicines, data.doseLogs, new Date(), remState.current)[0]
      if (due) startReminder(due)
    }, 30_000)
    return () => clearInterval(id)
  }, [])

  function remindNow(med: db.Medicine) {
    const { data } = S.current
    const date = new Date().toLocaleDateString('en-CA')
    const slot = med.times.find((s) => !data?.doseLogs.some((l) => l.medId === med.id && l.date === date && l.slot === s)) ?? med.times[0]
    startReminder({ med, slot, date, key: `${med.id}|${date}|${slot}` })
  }

  // --- Misc actions ---
  function startFlow(intent: 'symptom' | 'medicine') {
    const s = step(null, { intent, slots: {}, language: 'hi', red_flag: false }, lang)
    setFlow(s.flow)
    setMode(s.mode)
    say(s.say, 'listen')
  }

  function cancelFlow() {
    stopMic()
    setFlow(null)
    setMode('IDLE')
    say(SAY.cancelled(lang))
  }

  function setLang(l: Lang) {
    setChosenLang(l)
    S.current.lang = l
    try { localStorage.setItem('av-lang', l) } catch { /* private mode: language just isn't remembered */ }
  }

  async function openProfile(id: string, isNew: boolean) {
    fetchDirectory().then(setDirSize) // loads once, after the welcome voice setup
    db.useProfile(id)
    db.keepStorage()
    const d = await refresh()
    // Records only live on this phone: nudge a backup if the last one is over 30 days old.
    const month = 30 * 86_400_000
    const oldest = Math.min(...[...d.symptoms, ...d.medicines, ...d.labReports].map((r) => r.createdAt))
    if (Date.now() - oldest > month && Date.now() - (d.profile?.lastBackupAt ?? 0) > month) {
      setToast(L(S.current.lang, 'Your records are only on this phone. Take a backup from the Timeline tab (Export).', 'आपके रिकॉर्ड सिर्फ़ इसी फ़ोन में हैं। टाइमलाइन टैब से बैकअप (एक्सपोर्ट) ले लीजिए।'))
    }
    setProfileId(id)
    setFlow(null); setMode('IDLE'); setYou(''); setTab('symptoms'); setSelectedReport(null)
    const name = d.profile?.name ? ` ${d.profile.name}` : ''
    say(isNew
      ? L(S.current.lang, `Welcome${name}! Your profile is ready. Tap the mic and tell me how I can help.`, `स्वागत है${name}! आपकी प्रोफ़ाइल बन गई। माइक दबाकर बताइए, क्या मदद करूँ?`)
      : L(S.current.lang, `Hello${name}! Tap the mic and tell me how I can help.`, `नमस्ते${name}! माइक दबाकर बताइए, क्या मदद करूँ?`))
  }

  function switchUser() {
    stopMic()
    stopSpeaking()
    setReminder(null); setFlow(null); setMode('IDLE'); setBot(''); setYou(''); setToast(null)
    setProfileId(null)
  }

  /** A name chosen in the medicine chooser answers the "which medicine?" question. */
  function pickMedicine(m: Med) {
    const f = S.current.flow
    if (!f) return
    stopMic()
    voice.current = false
    const s = step(f, { intent: f.intent, language: 'hi', red_flag: false, slots: { name: m.name } }, lang, S.current.data?.medicines.map((x) => x.name))
    setFlow(s.flow)
    setMode(s.mode)
    say(s.say)
  }

  /** A tapped strength (or "keep what I said") answers the dose question. */
  function chooseDose(dose: number) {
    const f = S.current.flow
    if (!f) return
    stopMic()
    voice.current = false
    const s = step(f, { intent: f.intent, language: 'hi', red_flag: false, slots: { dose } }, lang, S.current.data?.medicines.map((x) => x.name))
    setFlow(s.flow)
    setMode(s.mode)
    say(s.say)
  }

  function printBlock(id: string) {
    const el = document.getElementById(id)
    if (!el) return
    el.classList.add('printing')
    document.body.classList.add('print-one')
    window.print()
    el.classList.remove('printing')
    document.body.classList.remove('print-one')
  }

  async function onExport() {
    const url = URL.createObjectURL(new Blob([await db.exportAll()], { type: 'application/json' }))
    const a = Object.assign(document.createElement('a'), { href: url, download: `aarogyavoice-${new Date().toLocaleDateString('en-CA')}.json` })
    a.click()
    setTimeout(() => URL.revokeObjectURL(url), 10_000) // revoking at once can cancel the download on some phones
    setAskBackupSaved(true) // a cancelled or failed download must not count as a backup
  }

  async function backupSaved(saved: boolean) {
    setAskBackupSaved(false)
    if (!saved) return setToast(L(lang, 'Then please tap Export again and save the file.', 'तो दोबारा एक्सपोर्ट दबाकर फ़ाइल सेव कीजिए।'))
    await db.markBackedUp()
    await refresh()
    setToast(L(lang, 'Backup noted. Keep the file somewhere safe.', 'बैकअप नोट हो गया। फ़ाइल सुरक्षित जगह रखिए।'))
  }

  async function onRestore(file: File) {
    if (!confirm(L(lang, 'Replace the records in this profile with the backup file?', 'इस प्रोफ़ाइल के रिकॉर्ड बैकअप फ़ाइल से बदल दें?'))) return
    try {
      await db.importAll(await file.text())
      await refresh()
      setToast(L(lang, 'Backup restored.', 'बैकअप वापस आ गया।'))
    } catch (e) {
      console.error('restore failed', e)
      setToast(L(lang, "This file isn't an AarogyaVoice backup, so nothing was changed.", 'यह AarogyaVoice का बैकअप नहीं है, इसलिए कुछ नहीं बदला।'))
    }
  }

  async function onDeleteAll() {
    if (!confirm(L(lang, 'Delete this profile and ALL its records from this device? This cannot be undone.', 'इस फ़ोन से यह प्रोफ़ाइल और इसके सारे रिकॉर्ड मिटा दें? यह वापस नहीं होगा।'))) return
    setFlow(null)
    setSelectedReport(null)
    if (profileId && profileId !== db.DEMO_ID) { await db.removeProfile(profileId); return switchUser() }
    await db.deleteAll()
    await refresh()
  }

  if (!profileId) return <Welcome lang={chosenLang} setLang={setLang} onReady={openProfile} />
  if (!data) return <main className="app"><p className="status">…</p></main>

  const statusText: Record<Mode, string> = {
    IDLE: readBackPause ? L(lang, 'You said ✓', 'आपने कहा ✓') : L(lang, 'Tap the mic and speak', 'माइक दबाकर बोलिए'),
    LISTENING: L(lang, 'Listening…', 'सुन रही हूँ…'),
    CLARIFYING: readBackPause ? L(lang, 'You said ✓', 'आपने कहा ✓') : L(lang, 'Please answer', 'जवाब दीजिए'),
    CONFIRMING: readBackPause ? L(lang, 'You said ✓', 'आपने कहा ✓') : L(lang, 'Yes or no?', 'हाँ या नहीं?'),
    SAVED: L(lang, 'Saved ✓', 'सेव हो गया ✓'),
    RED_FLAG: L(lang, 'See a doctor now', 'अभी डॉक्टर को दिखाइए'),
  }

  return (
    <main className="app">
      <header className="top">
        <div className="brand">
          <h1>AarogyaVoice</h1>
          <p>{L(lang, 'One conversation. Your entire healthcare journey.', 'एक बातचीत। आपकी पूरी सेहत का सफ़र।')}</p>
        </div>
        <div className="row">
          {stt && speechEngine() === 'server' && <span className="badge on" title={`Speech to text by ${stt}`}>🎙️ {stt}</span>}
          <span className={`badge ${ai ? 'on' : ''}`} title={ai ? '' : 'Set ANTHROPIC_API_KEY or GEMINI_API_KEY to enable AI understanding'}>
            {ai ? L(lang, 'AI on', 'AI चालू') : L(lang, 'AI key not set: basic voice mode', 'AI key नहीं: बेसिक वॉइस मोड')}
          </span>
          <button className="btn" onClick={switchUser}>👤 {data.profile?.name || L(lang, 'Profile', 'प्रोफ़ाइल')} · {L(lang, 'Switch', 'बदलें')}</button>
          <button className="btn" onClick={() => setLang(lang === 'en' ? 'hi' : 'en')} lang={lang === 'en' ? 'hi' : 'en'}>
            {lang === 'en' ? 'हिंदी' : 'English'}
          </button>
        </div>
      </header>

      {speakerState() === 'off' && (
        <div className="card small" role="note">
          🔇 {tts
            ? L(lang, `Text-only mode: replies are shown on screen, not spoken. Turn voice on to hear them in ${tts}'s voice.`, `सिर्फ़-लिखित मोड: जवाब बोले नहीं, लिखकर दिखाए जा रहे हैं। ${tts} की आवाज़ में सुनने के लिए आवाज़ चालू करें।`)
            : L(lang, 'Text-only mode: replies are shown on screen, not spoken. To add a Hindi voice — Mac: System Settings → Accessibility → Spoken Content → System Voice → Manage Voices → Hindi. Android: Settings → Text-to-speech → Google → Install voice data → Hindi. Then use "Test voice" on the Timeline tab.',
            'सिर्फ़-लिखित मोड: जवाब बोले नहीं, लिखकर दिखाए जा रहे हैं। हिंदी आवाज़ जोड़ने के लिए — Mac: System Settings → Accessibility → Spoken Content → System Voice → Manage Voices → Hindi। Android: Settings → Text-to-speech → Google → Install voice data → Hindi। फिर टाइमलाइन टैब में "आवाज़ जाँचें" दबाइए।')}
          <div><button className="btn primary" style={{ marginTop: 10 }} onClick={() => { setSpeakerState('ok'); refresh() }}>🔊 {L(lang, 'Turn voice on', 'आवाज़ चालू करें')}</button></div>
        </div>
      )}
      <section className="voice">
        <button className={`mic ${mode === 'LISTENING' ? 'live' : ''}`} onClick={() => (stopListening.current ? (stopListening.current(), stopListening.current = null, setMode(restMode())) : startListening())}
          aria-label={mode === 'LISTENING' ? L(lang, 'Stop listening', 'सुनना बंद करें') : L(lang, 'Start speaking', 'बोलना शुरू करें')}>
          <MicIcon />
        </button>
        <div className="status" role="status">{statusText[mode]}</div>

        <div className="well transcript">
          {(interim || you) && <div className="you" style={readBackPause ? { color: 'var(--text)', fontWeight: 700, fontSize: '1.15rem' } : undefined}>🗣 {interim || you}</div>}
          <div className="bot" aria-live="polite">{bot || L(lang, 'Try: "Pet mein dard hai", "Metformin 500 add karo, subah aur raat khane ke baad", "Meri last sugar report kab thi?"',
            'बोलकर देखिए: "पेट में दर्द है", "Metformin 500 add करो, सुबह और रात खाने के बाद", "मेरी last sugar report कब थी?"')}</div>
        </div>

        {unsure !== null && (
          <form className="row" style={{ width: '100%' }} onSubmit={(e) => { e.preventDefault(); const t = unsure; setUnsure(null); voice.current = false; handleText(t) }}>
            <label className="small muted" style={{ width: '100%' }}>{L(lang, 'Is this what you said? Edit it if needed:', 'क्या आपने यही कहा? ज़रूरत हो तो ठीक कीजिए:')}</label>
            <input type="text" value={unsure} onChange={(e) => setUnsure(e.target.value)} style={{ flex: 1 }} />
            <button className="btn primary">{L(lang, 'Use this', 'यही सही है')}</button>
          </form>
        )}

        {mode === 'CONFIRMING' && (
          <div className="row" role="group" aria-label={L(lang, 'Confirm', 'पक्का करें')}>
            <button className="btn primary" onClick={() => { voice.current = false; handleText('haan') }}>{L(lang, 'Yes, save', 'हाँ, सेव करें')}</button>
            <button className="btn danger" onClick={() => { voice.current = false; handleText('nahi') }}>{L(lang, 'No', 'नहीं')}</button>
          </div>
        )}
        {mode === 'CLARIFYING' && flow?.ask === 'name' && (
          <div style={{ width: '100%' }}>
            <MedPicker lang={lang} options={(flow.options ?? []).map(lookup)} heard={flow.slots.heardName} onPick={pickMedicine} />
          </div>
        )}
        {mode === 'CLARIFYING' && flow?.ask === 'dose' && (flow.options?.length ?? 0) > 0 && (
          <div className="row" role="group" aria-label={L(lang, 'Choose the strength', 'ताक़त चुनिए')} style={{ justifyContent: 'center' }}>
            {(flow.options ?? []).map((o) => <button key={o} className="btn primary" onClick={() => chooseDose(Number(o))}>{o} mg</button>)}
            <button className="btn" onClick={() => chooseDose(Number(flow.slots.dose))}>{L(lang, `Keep ${flow.slots.dose} mg`, `${flow.slots.dose} mg ही रखें`)}</button>
          </div>
        )}
        {mode === 'CLARIFYING' && flow?.ask === 'meds' && (
          <div className="row" role="group" aria-label={L(lang, 'Answer about medicines', 'दवाई के बारे में जवाब')} style={{ justifyContent: 'center' }}>
            <button className="btn" onClick={() => { stopMic(); voice.current = false; setMode(restMode()); typedRef.current?.focus() }}>⌨️ {L(lang, 'Type it', 'लिखें')}</button>
            <button className="btn" onClick={startListening}>🎤 {L(lang, 'Speak', 'बोलें')}</button>
            <button className="btn" onClick={() => handleText('nahi')}>{L(lang, 'None', 'कोई नहीं')}</button>
          </div>
        )}
        {mode === 'CLARIFYING' && <button className="btn" onClick={cancelFlow}>{L(lang, 'Cancel', 'रद्द करें')}</button>}
        {mode === 'IDLE' && (
          <div className="chips">
            <button className="btn" onClick={() => startFlow('symptom')}>🤒 {L(lang, 'Tell a symptom', 'तकलीफ़ बताएँ')}</button>
            <button className="btn" onClick={() => startFlow('medicine')}>💊 {L(lang, 'Add medicine', 'दवाई जोड़ें')}</button>
            <button className="btn" onClick={() => explainReport()}>🧪 {L(lang, 'Explain report', 'रिपोर्ट समझें')}</button>
            <button className="btn" onClick={() => setShowSummary(true)}>📋 {L(lang, 'Doctor summary', 'डॉक्टर सारांश')}</button>
          </div>
        )}

        <form className="row" style={{ width: '100%' }} onSubmit={(e) => { e.preventDefault(); voice.current = false; handleText(typed); setTyped('') }}>
          <input ref={typedRef} type="text" value={typed} onChange={(e) => setTyped(e.target.value)} style={{ flex: 1 }}
            placeholder={L(lang, 'Or type here…', 'या यहाँ लिखिए…')} aria-label={L(lang, 'Type your message', 'अपना संदेश लिखिए')} />
          <button className="btn primary" disabled={!typed.trim()}>{L(lang, 'Send', 'भेजें')}</button>
        </form>
      </section>

      <Panels tab={tab} setTab={setTab} data={data} lang={lang} selectedReport={selectedReport} setSelectedReport={setSelectedReport}
        onUpload={onUpload} onSample={onSample} onExplain={(id) => explainReport(id)} onRemind={remindNow} onPrint={printBlock}
        onSummary={() => setShowSummary(true)} onExport={onExport} onRestore={onRestore} onDeleteAll={onDeleteAll}
        dirSize={dirSize} onRefresh={refresh} onLoadDemo={profileId === db.DEMO_ID ? async () => { await db.loadDemo(); await refresh() } : undefined} />

      <p className="disclaimer">{L(lang,
        'AarogyaVoice helps you keep and understand your own records. It does not diagnose or replace your doctor. Records stay on this device; only the sentence you just said is sent to be understood.' + (tts ? ` Replies are read aloud by ${tts}, so the reply text goes to ${tts}.` : ''),
        'AarogyaVoice आपके अपने रिकॉर्ड रखने और समझने में मदद करता है। यह बीमारी नहीं बताता और डॉक्टर की जगह नहीं लेता। रिकॉर्ड इसी फ़ोन में रहते हैं; सिर्फ़ अभी बोला गया वाक्य समझने के लिए भेजा जाता है।' + (tts ? ` जवाब ${tts} की आवाज़ में पढ़े जाते हैं, इसलिए जवाब का टेक्स्ट ${tts} को जाता है।` : ''))}</p>

      {redFlag && (
        <Modal alert labelledBy="rf" onClose={() => { setRedFlag(false); setMode('IDLE') }}>
          <div className="card alert">
            <h2 id="rf">⚠️ {L(lang, 'This may be an emergency', 'यह आपात स्थिति हो सकती है')}</h2>
            <p>{SAY.redFlag(lang)}</p>
            <a className="call" href="tel:112" autoFocus>📞 {L(lang, 'Call 112', '112 पर कॉल करें')}</a>
            <p className="small muted">{L(lang, 'AarogyaVoice cannot judge emergencies. Please get medical help.', 'AarogyaVoice आपात स्थिति नहीं परख सकता। कृपया डॉक्टर की मदद लें।')}</p>
            <button className="btn" onClick={() => { setRedFlag(false); setMode('IDLE') }}>{L(lang, 'Close', 'बंद करें')}</button>
          </div>
        </Modal>
      )}

      {reminder && (
        <Modal labelledBy="rem">
          <div className="card" style={{ textAlign: 'center' }}>
            <h2 id="rem">💊 {reminder.med.name} {reminder.med.dose} mg</h2>
            <p>{bot}</p>
            <div className="row" style={{ justifyContent: 'center' }}>
              <button className="btn primary" autoFocus onClick={() => { stopMic(); reminderAnswer('haan', reminder) }}>{L(lang, 'Yes, taken', 'हाँ, ले ली')}</button>
              <button className="btn" onClick={() => { stopMic(); reminderAnswer('baad mein', reminder) }}>{L(lang, 'Later (15 min)', 'बाद में (15 मिनट)')}</button>
            </div>
          </div>
        </Modal>
      )}

      {showSummary && <Summary data={data} lang={lang} onClose={() => setShowSummary(false)} onPrint={() => printBlock('summary')} />}

      <div role="status" aria-live="polite">
        {askBackupSaved && (
          <div className="card toast no-print">
            <span>{L(lang, 'Was the backup file saved?', 'बैकअप फ़ाइल सेव हुई?')}</span>
            <div className="row">
              <button className="btn primary" onClick={() => backupSaved(true)}>{L(lang, 'Yes, saved', 'हाँ, सेव हुई')}</button>
              <button className="btn" onClick={() => backupSaved(false)}>{L(lang, 'No', 'नहीं')}</button>
            </div>
          </div>
        )}
        {toast && (
          <div className="card toast no-print" ref={toastRef}>
            <span>{toast}</span>
            <div className="row">
              <button className="btn" onClick={() => act({ type: 'undo' })}>{L(lang, 'Undo', 'वापस लें')}</button>
              <button className="btn" onClick={() => setToast(null)} aria-label={L(lang, 'Close', 'बंद करें')}>✕</button>
            </div>
          </div>
        )}
      </div>
    </main>
  )
}
