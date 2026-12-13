// Speech → text through our server (Sarvam or Wispr Flow): the browser records one utterance itself,
// ends it when the person pauses, and sends it as 16 kHz WAV to our server, which adds the API key.
import type { ListenHandlers } from './speech'
import type { Lang } from './turn'

/** Averages samples down to `to` Hz (both engines want 16 kHz; microphones record at 44.1 or 48 kHz). */
export function downsample(input: Float32Array, from: number, to = 16000): Float32Array {
  if (from <= to) return input
  const ratio = from / to
  const out = new Float32Array(Math.floor(input.length / ratio))
  for (let i = 0; i < out.length; i++) {
    const start = Math.floor(i * ratio), end = Math.min(input.length, Math.floor((i + 1) * ratio))
    let sum = 0
    for (let j = start; j < end; j++) sum += input[j]
    out[i] = sum / Math.max(1, end - start)
  }
  return out
}

/** Mono 16-bit PCM WAV file. */
export function encodeWav(samples: Float32Array, rate = 16000): Uint8Array {
  const buf = new ArrayBuffer(44 + samples.length * 2)
  const v = new DataView(buf)
  const text = (at: number, s: string) => [...s].forEach((c, i) => v.setUint8(at + i, c.charCodeAt(0)))
  text(0, 'RIFF'); v.setUint32(4, 36 + samples.length * 2, true); text(8, 'WAVE')
  text(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true)
  v.setUint32(24, rate, true); v.setUint32(28, rate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true)
  text(36, 'data'); v.setUint32(40, samples.length * 2, true)
  samples.forEach((s, i) => v.setInt16(44 + i * 2, Math.max(-1, Math.min(1, s)) * 0x7fff, true))
  return new Uint8Array(buf)
}

export function toBase64(bytes: Uint8Array): string {
  let s = ''
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return btoa(s)
}

const QUIET_END_MS = 1200 // a pause this long after speaking ends the answer
const NO_SPEECH_MS = 8000 // nothing said at all: silence, as with the browser engine
const MAX_MS = 15000 // one answer is never longer than this

/** Same contract as speech.listen(): exactly one of onFinal / onSilence / onError fires. `hints`: words to spell right. */
export function listenWispr(lang: Lang, h: ListenHandlers, hints: string[] = []): () => void {
  let stopped = false, settled = false, finishing = false
  let stream: MediaStream | undefined, ctx: AudioContext | undefined, node: ScriptProcessorNode | undefined
  const chunks: Float32Array[] = []
  const settle = (fn: () => void) => { if (settled) return; settled = true; fn() }
  const cleanup = () => { node?.disconnect(); stream?.getTracks().forEach((t) => t.stop()); if (ctx?.state !== 'closed') ctx?.close() }

  async function finish() {
    if (finishing) return
    finishing = true
    const rate = ctx?.sampleRate ?? 48000
    cleanup()
    const all = new Float32Array(chunks.reduce((n, c) => n + c.length, 0))
    chunks.reduce((at, c) => (all.set(c, at), at + c.length), 0)
    try {
      const r = await fetch('/api/stt', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ audio: toBase64(encodeWav(downsample(all, rate))), language: lang === 'en' ? 'en' : 'hi', dictionary: hints.slice(0, 100) }),
        signal: AbortSignal.timeout(20000),
      })
      if (!r.ok) throw new Error(String(r.status))
      const text = String((await r.json()).text ?? '').trim()
      if (!stopped) settle(() => (text ? h.onFinal(text, 0, [text]) : h.onSilence())) // 0 = confidence unknown
    } catch {
      if (!stopped) settle(() => h.onError('server'))
    }
  }

  ;(async () => {
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true } })
    } catch {
      return settle(() => h.onError('not-allowed'))
    }
    if (stopped) return cleanup()
    ctx = new AudioContext()
    // shortcut: ScriptProcessorNode is deprecated but works in every browser without a separate worklet file; move to an AudioWorklet if browsers drop it.
    node = ctx.createScriptProcessor(4096, 1, 1)
    ctx.createMediaStreamSource(stream).connect(node)
    node.connect(ctx.destination)
    const t0 = performance.now()
    const floor: number[] = []
    let threshold = 0.01, spoke = false, quietSince = 0
    node.onaudioprocess = (e) => {
      if (finishing || settled) return
      const d = new Float32Array(e.inputBuffer.getChannelData(0))
      chunks.push(d)
      const level = Math.sqrt(d.reduce((s, x) => s + x * x, 0) / d.length)
      const t = performance.now() - t0
      if (t < 300) { floor.push(level); threshold = Math.max(0.008, Math.max(...floor) * 2.5); return } // room noise
      if (level > threshold) { if (!spoke) h.onInterim('…'); spoke = true; quietSince = 0 }
      else if (spoke && (quietSince ||= performance.now()) && performance.now() - quietSince > QUIET_END_MS) return void finish()
      if (!spoke && t > NO_SPEECH_MS) { cleanup(); return settle(h.onSilence) }
      if (t > MAX_MS) void finish()
    }
  })()

  return () => { stopped = true; settled = true; cleanup() }
}
