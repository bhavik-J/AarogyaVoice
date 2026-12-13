// Browser speech: SpeechRecognition (speech → text, with confidence) and speechSynthesis (text → speech).
import { translit } from './guards'
import { checkServer } from './llm'
import { listenWispr } from './wispr'
import type { Lang } from './turn'

const SR: any = typeof window !== 'undefined' && ((window as any).SpeechRecognition || (window as any).webkitSpeechRecognition)
export const canListen = !!SR
const code = (l: Lang) => (l === 'en' ? 'en-IN' : 'hi-IN')

export interface ListenHandlers {
  onInterim: (text: string) => void
  /** `alternatives`: the engine's other guesses for the same speech, best first (includes `text`). */
  onFinal: (text: string, confidence: number, alternatives: string[]) => void
  onSilence: () => void
  onError: (error: string) => void
}

const SILENCE_MS = 8000
/** After the user speaks, their words stay on screen this long before the app answers. */
export const READ_PAUSE_MS = 1000

/** Who turns speech into text: the server's engine (Sarvam or Wispr Flow) when it has a key, otherwise the browser (Google in Chrome). */
let engine: 'browser' | 'server' = 'browser'
export const setSpeechEngine = (e: 'browser' | 'server') => { engine = e }
export const speechEngine = () => engine

/**
 * Listens for one utterance. Exactly one of onFinal / onSilence / onError fires. Returns a stop function.
 * `hints`: names the engine should spell right (the person's medicines), used by the server's engine.
 */
export function listen(lang: Lang, h: ListenHandlers, hints: string[] = []): () => void {
  if (engine === 'server' && typeof navigator.mediaDevices?.getUserMedia === 'function') {
    // If it can't be reached, fall back to the browser for the rest of the session.
    return listenWispr(lang, { ...h, onError: (e) => { if (e === 'server') engine = 'browser'; h.onError(e) } }, hints)
  }
  const r = new SR()
  r.lang = code(lang)
  r.interimResults = true
  r.continuous = false
  r.maxAlternatives = 3 // a medicine name is often right in the 2nd or 3rd guess
  let settled = false
  let timer = 0
  let final: [string, number, string[]] | null = null
  const settle = (fn: () => void) => { if (settled) return; settled = true; clearTimeout(timer); fn() }
  const arm = () => { clearTimeout(timer); timer = window.setTimeout(() => { r.abort(); settle(h.onSilence) }, SILENCE_MS) }
  const deliver = () => settle(() => (final ? h.onFinal(...final) : h.onSilence()))

  r.onresult = (e: any) => {
    const res = e.results[e.results.length - 1]
    if (res.isFinal) {
      // Wait for the microphone to close before anyone speaks: on macOS, talking while it is open can mute the voice.
      final = [res[0].transcript, res[0].confidence ?? 0, Array.from(res as ArrayLike<any>, (a: any) => a.transcript as string)]
      h.onInterim(final[0])
      clearTimeout(timer)
      timer = window.setTimeout(deliver, 800)
      try { r.stop() } catch { /* already stopping */ }
    } else { arm(); h.onInterim(res[0].transcript) }
  }
  r.onerror = (e: any) => {
    if (final) return
    if (e.error === 'no-speech') settle(h.onSilence)
    else if (e.error !== 'aborted') settle(() => h.onError(e.error))
  }
  r.onend = deliver // with a final result → onFinal, otherwise it ended in silence
  arm()
  r.start()
  return () => { settled = true; clearTimeout(timer); r.abort() }
}

interface VoiceLike { lang: string; name: string; localService?: boolean }

/**
 * Picks a voice that can actually read the text. If no Hindi voice is installed, the Hindi text is
 * transliterated to Latin letters and read by an Indian-English voice, so the whole line is spoken
 * (an English voice reading Devanagari skips every letter and only says "question mark").
 */
export function prepareSpeech<V extends VoiceLike>(text: string, lang: Lang, voices: V[]): { text: string; lang: string; voice?: V } {
  // Only voices installed on the device: Chrome's online voices (e.g. "Google हिन्दी") can fail silently
  // and leave the speech engine stuck, so nothing after them plays either.
  const ordered = voices.filter((v) => v.localService !== false)
  const by = (prefix: string, exact: string) =>
    ordered.find((v) => v.lang.replace('_', '-') === exact) ?? ordered.find((v) => v.lang.toLowerCase().startsWith(prefix))
  const hasDevanagari = /[ऀ-ॿ]/.test(text)
  if (lang !== 'en' || hasDevanagari) {
    const hi = by('hi', 'hi-IN')
    if (hi) return { text, lang: 'hi-IN', voice: hi }
    if (hasDevanagari) return { text: translit(text), lang: 'en-IN', voice: by('en', 'en-IN') }
  }
  return { text, lang: 'en-IN', voice: by('en', 'en-IN') }
}

function loadVoices(): Promise<SpeechSynthesisVoice[]> {
  const now = speechSynthesis.getVoices()
  if (now.length) return Promise.resolve(now)
  // Chrome loads voices asynchronously; the first call often returns an empty list.
  return new Promise((resolve) => {
    const done = () => resolve(speechSynthesis.getVoices())
    speechSynthesis.addEventListener('voiceschanged', done, { once: true })
    setTimeout(done, 1500)
  })
}

/** What the last sentence went through; shown by the Test voice button. */
export const lastVoice = { name: '', fallback: false, log: [] as string[] }
const alive: SpeechSynthesisUtterance[] = [] // Chrome drops events of utterances that get garbage-collected
const pause = (ms: number) => new Promise((r) => setTimeout(r, ms))
let chosenVoiceFails = false // once the chosen voice fails, go straight to the default voice for this session
let generation = 0 // bumped by every speak() and stopSpeaking(): older speech stops as soon as it notices
const interrupted = (why: string) => /interrupted|canceled/.test(why) // we cancelled it ourselves; the voice is fine

/** Speaks one sentence. Resolves to '' if it played, or the reason it didn't. */
function sayOnce(text: string, lang: string, voice?: SpeechSynthesisVoice): Promise<string> {
  return new Promise((resolve) => {
    const u = new SpeechSynthesisUtterance(text)
    alive.push(u)
    if (alive.length > 20) alive.shift()
    u.lang = lang
    if (voice) u.voice = voice
    u.rate = 0.95
    let started = false
    const done = (why: string) => { clearTimeout(watch); clearTimeout(cap); resolve(why) }
    // No sound within 2.5 s: reset the engine (a stuck utterance blocks everything queued behind it).
    const watch = setTimeout(() => { if (!started) { speechSynthesis.cancel(); done('did not start') } }, 2500)
    const cap = setTimeout(() => done(''), 4000 + text.length * 130)
    u.onstart = () => { started = true }
    u.onend = () => done('')
    u.onerror = (e: any) => done(`error: ${e.error ?? 'unknown'}`)
    if (speechSynthesis.paused) speechSynthesis.resume()
    speechSynthesis.speak(u)
  })
}

let serverVoiceFails = false // once the server's voice fails, use the browser's voices for the rest of the session
let playing: HTMLAudioElement | null = null

/** Speaks the whole text with the server's voice (Sarvam). 'ok', 'stopped' (newer speech replaced it), 'blocked' (the browser refused to play) or 'fail'. */
async function sayServer(text: string, lang: Lang, my: number): Promise<'ok' | 'stopped' | 'blocked' | 'fail'> {
  let url = ''
  try {
    const r = await fetch('/api/tts', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text, lang }), signal: AbortSignal.timeout(12000),
    })
    if (my !== generation) return 'stopped'
    if (!r.ok) return 'fail'
    const blob = await r.blob()
    if (my !== generation) return 'stopped'
    url = URL.createObjectURL(blob)
    const a = new Audio(url)
    playing = a
    const result = await new Promise<'ok' | 'stopped' | 'blocked' | 'fail'>((resolve) => {
      a.onended = () => resolve('ok')
      a.onpause = () => { if (!a.ended) resolve('stopped') } // stopSpeaking() pauses it
      a.onerror = () => resolve('fail')
      a.play().catch((e) => resolve(e?.name === 'NotAllowedError' ? 'blocked' : 'fail'))
    })
    return my !== generation ? 'stopped' : result
  } catch {
    return my !== generation ? 'stopped' : 'fail'
  } finally {
    if (url) URL.revokeObjectURL(url)
    if (playing && playing.src === url) playing = null
  }
}

/** Whether this device's speaker test passed ('ok'), failed ('off': text-only mode), or hasn't run (null). */
export function speakerState(): 'ok' | 'off' | null {
  try { const v = localStorage.getItem('av-speaker'); return v === 'ok' || v === 'off' ? v : null } catch { return null }
}
export function setSpeakerState(v: 'ok' | 'off') {
  try { localStorage.setItem('av-speaker', v) } catch { /* private mode: asked again next time */ }
}

/**
 * `force` speaks even in text-only mode (the speaker test itself).
 * Resolves true when done, false if newer speech or stopSpeaking() replaced it (then the caller must not go on, e.g. open the mic).
 */
export async function speak(text: string, lang: Lang, force = false): Promise<boolean> {
  if (!text) return true
  if (!force && speakerState() === 'off') return true // text-only mode: replies are shown, not spoken
  const my = ++generation
  playing?.pause()
  const clean = text.replace(/[/|]/g, ' ')
  // Sarvam's voice when the server has its key: one natural voice for Hindi, English and the mix of both.
  const server = serverVoiceFails ? '' : (await checkServer()).tts
  if (my !== generation) return false
  let serverProblem = ''
  if (server) {
    if (typeof speechSynthesis !== 'undefined') speechSynthesis.cancel()
    const res = await sayServer(clean, lang, my)
    if (res === 'stopped') return false
    if (res === 'ok') { lastVoice.name = server; lastVoice.fallback = false; lastVoice.log = []; return true }
    if (res === 'fail') serverVoiceFails = true // e.g. the key or quota ran out: don't wait on it for every reply
    serverProblem = `${server}: ${res === 'blocked' ? 'the browser blocked playback' : 'unavailable'}`
  }
  if (typeof speechSynthesis === 'undefined') return true
  const voices = await loadVoices()
  if (my !== generation) return false
  if (speechSynthesis.speaking || speechSynthesis.pending || speechSynthesis.paused) {
    speechSynthesis.cancel() // also clears a queue stuck behind a voice that never played
    await pause(250) // speaking right after cancel() gets dropped by Chrome
    if (my !== generation) return false
  }
  const p = prepareSpeech(clean, lang, voices)
  const english = prepareSpeech('x', 'en', voices).voice // installed English voice for the backup
  lastVoice.log = [`${voices.length} voices; hi: ${voices.filter((v) => v.lang.startsWith('hi')).map((v) => `${v.name}${v.localService ? '' : ' (online, skipped)'}`).join(', ') || 'none'}`]
  if (serverProblem) lastVoice.log.push(serverProblem)
  for (const chunk of p.text.split(/(?<=[।.?!])\s+/).filter((c) => c.trim())) {
    if (my !== generation) return false
    if (p.voice && !chosenVoiceFails) {
      const why = await sayOnce(chunk, p.lang, p.voice)
      if (my !== generation || interrupted(why)) return false
      lastVoice.name = p.voice.name
      lastVoice.fallback = false
      if (!why) continue
      lastVoice.log.push(`${p.voice.name}: ${why}`)
      chosenVoiceFails = true
      speechSynthesis.cancel()
      await pause(250)
      if (my !== generation) return false
    }
    // Backup: the browser's default voice, with Hindi written in Latin letters so an English voice can read all of it.
    const latin = /[\u0900-\u097F]/.test(chunk) ? translit(chunk) : chunk
    const why = await sayOnce(latin, english?.lang ?? 'en-IN', english)
    if (my !== generation || interrupted(why)) return false
    lastVoice.name = english?.name ?? 'browser default'
    lastVoice.fallback = true
    if (why) lastVoice.log.push(`default: ${why}`)
  }
  return true
}

export function stopSpeaking() {
  generation++
  playing?.pause()
  if (typeof speechSynthesis !== 'undefined') speechSynthesis.cancel()
}
