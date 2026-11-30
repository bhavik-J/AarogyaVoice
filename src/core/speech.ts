// Browser speech: SpeechRecognition (speech → text, with confidence) and speechSynthesis (text → speech).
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

export function speak(text: string, lang: Lang): Promise<void> {
  return new Promise((resolve) => {
    if (!text || typeof speechSynthesis === 'undefined') return resolve()
    speechSynthesis.cancel()
    const u = new SpeechSynthesisUtterance(text.replace(/[/|]/g, ' '))
    u.lang = code(lang)
    const voice = speechSynthesis.getVoices().find((v) => v.lang === u.lang)
    if (voice) u.voice = voice
    u.rate = 0.95
    // Chrome sometimes never fires onend; don't let the conversation hang on it.
    const t = setTimeout(resolve, 2000 + text.length * 110)
    u.onend = u.onerror = () => { clearTimeout(t); resolve() }
    speechSynthesis.speak(u)
  })
}

export const stopSpeaking = () => typeof speechSynthesis !== 'undefined' && speechSynthesis.cancel()
