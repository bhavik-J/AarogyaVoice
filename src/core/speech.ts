// Browser speech: SpeechRecognition (speech → text, with confidence) and speechSynthesis (text → speech).
import { translit } from './guards'
import type { Lang } from './turn'

const SR: any = typeof window !== 'undefined' && ((window as any).SpeechRecognition || (window as any).webkitSpeechRecognition)
export const canListen = !!SR
const code = (l: Lang) => (l === 'en' ? 'en-IN' : 'hi-IN')

export interface ListenHandlers {
  onInterim: (text: string) => void
  onFinal: (text: string, confidence: number) => void
  onSilence: () => void
  onError: (error: string) => void
}

const SILENCE_MS = 8000
/** After the user speaks, their words stay on screen this long before the app answers. */
export const READ_PAUSE_MS = 1000

/** Listens for one utterance. Exactly one of onFinal / onSilence / onError fires. Returns a stop function. */
export function listen(lang: Lang, h: ListenHandlers): () => void {
  const r = new SR()
  r.lang = code(lang)
  r.interimResults = true
  r.continuous = false
  r.maxAlternatives = 1
  let settled = false
  let timer = 0
  let final: [string, number] | null = null
  const settle = (fn: () => void) => { if (settled) return; settled = true; clearTimeout(timer); fn() }
  const arm = () => { clearTimeout(timer); timer = window.setTimeout(() => { r.abort(); settle(h.onSilence) }, SILENCE_MS) }
  const deliver = () => settle(() => (final ? h.onFinal(...final) : h.onSilence()))

  r.onresult = (e: any) => {
    const res = e.results[e.results.length - 1]
    if (res.isFinal) {
      // Wait for the microphone to close before anyone speaks: on macOS, talking while it is open can mute the voice.
      final = [res[0].transcript, res[0].confidence ?? 0]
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
  // Voices installed on the device first: Chrome's online voices sometimes fail without a sound.
  const ordered = [...voices.filter((v) => v.localService !== false), ...voices.filter((v) => v.localService === false)]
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

/** Which voice spoke last, and whether it fell back; shown by the Test voice button. */
export const lastVoice = { name: '', fallback: false }
const alive: SpeechSynthesisUtterance[] = [] // Chrome drops events of utterances that get garbage-collected

/** Speaks one sentence. Resolves false if the voice never started, so the caller can retry another way. */
function sayOnce(text: string, lang: string, voice?: SpeechSynthesisVoice): Promise<boolean> {
  return new Promise((resolve) => {
    const u = new SpeechSynthesisUtterance(text)
    alive.push(u)
    if (alive.length > 20) alive.shift()
    u.lang = lang
    if (voice) u.voice = voice
    u.rate = 0.95
    let started = false
    const done = (ok: boolean) => { clearTimeout(watch); clearTimeout(cap); resolve(ok) }
    const watch = setTimeout(() => { if (!started) { speechSynthesis.cancel(); done(false) } }, 2500)
    const cap = setTimeout(() => done(true), 4000 + text.length * 130)
    u.onstart = () => { started = true }
    u.onend = () => done(started)
    u.onerror = () => done(false)
    speechSynthesis.resume() // Chrome can get stuck in "paused" after a while
    speechSynthesis.speak(u)
  })
}

/** Speaks the whole text, sentence by sentence (Chrome cuts off long single utterances). */
export async function speak(text: string, lang: Lang): Promise<void> {
  if (!text || typeof speechSynthesis === 'undefined') return
  const voices = await loadVoices()
  if (speechSynthesis.speaking || speechSynthesis.pending) {
    speechSynthesis.cancel()
    await new Promise((r) => setTimeout(r, 120)) // speaking right after cancel() can be dropped
  }
  const p = prepareSpeech(text.replace(/[/|]/g, ' '), lang, voices)
  const plain = prepareSpeech(translit(text.replace(/[/|]/g, ' ')), 'en', voices) // fallback: Latin letters, English voice
  for (const chunk of p.text.split(/(?<=[।.?!])\s+/).filter((c) => c.trim())) {
    lastVoice.name = p.voice?.name ?? `default (${p.lang})`
    lastVoice.fallback = false
    if (await sayOnce(chunk, p.lang, p.voice)) continue
    lastVoice.name = plain.voice?.name ?? 'default (en-IN)'
    lastVoice.fallback = true
    await sayOnce(p.voice === plain.voice ? chunk : translit(chunk), plain.lang, plain.voice)
  }
}

export const stopSpeaking = () => typeof speechSynthesis !== 'undefined' && speechSynthesis.cancel()
