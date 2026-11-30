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

/** Listens for one utterance. Exactly one of onFinal / onSilence / onError fires. Returns a stop function. */
export function listen(lang: Lang, h: ListenHandlers): () => void {
  const r = new SR()
  r.lang = code(lang)
  r.interimResults = true
  r.continuous = false
  r.maxAlternatives = 1
  let settled = false
  let timer = 0
  const settle = (fn: () => void) => { if (settled) return; settled = true; clearTimeout(timer); fn() }
  const arm = () => { clearTimeout(timer); timer = window.setTimeout(() => { r.abort(); settle(h.onSilence) }, SILENCE_MS) }

  r.onresult = (e: any) => {
    const res = e.results[e.results.length - 1]
    if (res.isFinal) settle(() => h.onFinal(res[0].transcript, res[0].confidence ?? 0))
    else { arm(); h.onInterim(res[0].transcript) }
  }
  r.onerror = (e: any) => {
    if (e.error === 'no-speech') settle(h.onSilence)
    else if (e.error !== 'aborted') settle(() => h.onError(e.error))
  }
  r.onend = () => settle(h.onSilence) // ended without a final result
  arm()
  r.start()
  return () => { settled = true; clearTimeout(timer); r.abort() }
}

interface VoiceLike { lang: string; name: string }

/**
 * Picks a voice that can actually read the text. If no Hindi voice is installed, the Hindi text is
 * transliterated to Latin letters and read by an Indian-English voice, so the whole line is spoken
 * (an English voice reading Devanagari skips every letter and only says "question mark").
 */
export function prepareSpeech<V extends VoiceLike>(text: string, lang: Lang, voices: V[]): { text: string; lang: string; voice?: V } {
  const by = (prefix: string, exact: string) =>
    voices.find((v) => v.lang.replace('_', '-') === exact) ?? voices.find((v) => v.lang.toLowerCase().startsWith(prefix))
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

/** Speaks the whole text, sentence by sentence (Chrome cuts off long single utterances). */
export async function speak(text: string, lang: Lang): Promise<void> {
  if (!text || typeof speechSynthesis === 'undefined') return
  const voices = await loadVoices()
  if (speechSynthesis.speaking || speechSynthesis.pending) {
    speechSynthesis.cancel()
    await new Promise((r) => setTimeout(r, 80)) // speaking right after cancel() can be dropped
  }
  const p = prepareSpeech(text.replace(/[/|]/g, ' '), lang, voices)
  const chunks = p.text.split(/(?<=[।.?!])\s+/).filter((c) => c.trim())
  await new Promise<void>((resolve) => {
    const t = setTimeout(resolve, 3000 + p.text.length * 120) // never let the conversation hang
    chunks.forEach((chunk, i) => {
      const u = new SpeechSynthesisUtterance(chunk)
      u.lang = p.lang
      if (p.voice) u.voice = p.voice
      u.rate = 0.95
      if (i === chunks.length - 1) u.onend = u.onerror = () => { clearTimeout(t); resolve() }
      speechSynthesis.speak(u)
    })
  })
}

export const stopSpeaking = () => typeof speechSynthesis !== 'undefined' && speechSynthesis.cancel()
