// AarogyaVoice server: serves the built app and one AI endpoint. No database, no logs of what users say.
// Starts without any key: /api/turn then answers 503 and the app uses its built-in voice rules.
import { createServer } from 'node:http'
import { readFile, stat } from 'node:fs/promises'
import { extname, join, normalize, resolve, sep } from 'node:path'
import { gzipSync } from 'node:zlib'

const PORT = Number(process.env.PORT) || 3000
const real = (k) => (k?.trim() && !k.trim().startsWith('your-') ? k.trim() : '')
// Claude if its key is set, otherwise Google Gemini (key from aistudio.google.com).
const KEY = real(process.env.ANTHROPIC_API_KEY)
const GEMINI_KEY = KEY ? '' : real(process.env.GEMINI_API_KEY)
const AI_ON = !!(KEY || GEMINI_KEY)
const AI_NAME = KEY ? 'Claude' : 'Gemini'
const MODEL = process.env.AI_MODEL || (KEY ? 'claude-haiku-5-5' : 'gemini-3.5-flash-lite')
const GEMINI_URL = process.env.GEMINI_URL || 'https://generativelanguage.googleapis.com/v1beta'
// Speech-to-text: Sarvam (https://docs.sarvam.ai) if its key is set, otherwise Wispr Flow (https://api-docs.wisprflow.ai).
// Off without either key: the browser's recognition is used instead.
const SARVAM_KEY = real(process.env.SARVAM_API_KEY)
const SARVAM_URL = process.env.SARVAM_URL || 'https://api.sarvam.ai/speech-to-text'
const SARVAM_MODEL = process.env.SARVAM_MODEL || 'saaras:v4'
const WISPR_KEY = SARVAM_KEY ? '' : real(process.env.WISPR_API_KEY)
const STT_ON = !!(SARVAM_KEY || WISPR_KEY)
const STT_NAME = SARVAM_KEY ? 'Sarvam' : 'Wispr Flow'
// Spoken replies: Sarvam's voice when its key is set; otherwise the browser's own voices.
const SARVAM_TTS_URL = process.env.SARVAM_TTS_URL || 'https://api.sarvam.ai/text-to-speech'
const TTS_MODEL = process.env.SARVAM_TTS_MODEL || 'bulbul:v3'
const TTS_SPEAKER = process.env.SARVAM_TTS_SPEAKER || 'ishita' // a female voice, matching the app's replies ("समझ गई")
const WISPR_URL = process.env.WISPR_URL || 'https://platform-api.wisprflow.ai/api/v1/dash/api'
const DIST = resolve('dist')
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css',
  '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon',
  '.pdf': 'application/pdf', '.tsv': 'text/tab-separated-values; charset=utf-8', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json',
}

const SYSTEM = `You understand one spoken sentence for AarogyaVoice, a health records helper for Indian patients.
Input may be Hindi (Devanagari), English or Hinglish, with accents and misspelt medicine names.
Reply with ONLY a JSON object: {"intent": "symptom|medicine|report|history|undo|confirm|deny|unclear",
"slots": {...}, "red_flag": boolean}.
Slots: symptom → complaint, since, severity (1-10 number), other, meds. medicine → name (English generic or brand),
dose (number, mg), times (array of "morning","afternoon","evening","night"), food ("after"|"before").
history → topic ("sugar"|"bp"|"report"|"medicine"|"symptom"|"doses"|"summary").
If ctx.ask is set, the sentence answers that slot of the ctx.intent flow: return that intent and fill that slot
("nahi"/"no" for other or meds means "None"). If ctx.options is set, pick one of them as name.
red_flag is true for chest pain, breathlessness, fainting or stroke signs.
Never diagnose, never suggest medicines or doses. Only extract what was said.`

async function readBody(req, limit = 4096) {
  req.setEncoding('utf8') // joins a Hindi letter split across network packets instead of turning it into "�"
  let body = ''
  for await (const chunk of req) {
    body += chunk
    if (body.length > limit) throw new Error('too large')
  }
  return body
}

function json(res, status, obj) {
  res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' })
  res.end(JSON.stringify(obj))
}

// At most 30 AI calls per minute per address, so a public link can't run up the AI bill.
const LIMIT = 30
const calls = new Map()
const TRUST_PROXY = process.env.TRUST_PROXY === '1'
const TOTAL_LIMIT = 300
const total = { n: 0, reset: 0 }
function allowed(req) {
  // X-Forwarded-For is only believed behind a proxy we were told about; otherwise anyone could fake a new address.
  const ip = (TRUST_PROXY && req.headers['x-forwarded-for']?.split(',')[0].trim()) || req.socket.remoteAddress || '?'
  const now = Date.now()
  if (now > total.reset) { total.n = 0; total.reset = now + 60_000; for (const [k, c] of calls) if (now > c.reset) calls.delete(k) }
  if (++total.n > TOTAL_LIMIT) return false // backstop for the whole server, however many addresses
  const c = calls.get(ip)
  if (!c || now > c.reset) { calls.set(ip, { n: 1, reset: now + 60_000 }); return true }
  return ++c.n <= LIMIT
}

async function turn(req, res) {
  if (!AI_ON) return json(res, 503, { error: 'key_not_set', message: 'AI key not set. The app uses basic voice mode.' })
  if (!allowed(req)) return json(res, 429, { error: 'too_many_requests' })
  let input
  try { input = JSON.parse(await readBody(req)) } catch { return json(res, 400, { error: 'bad_request' }) }
  const text = typeof input?.text === 'string' ? input.text.slice(0, 500) : ''
  if (!text.trim()) return json(res, 400, { error: 'empty' })
  // Only known values reach the AI prompt.
  const ctx = {
    intent: ['symptom', 'medicine'].includes(input.ctx?.intent) ? input.ctx.intent : undefined,
    ask: ['complaint', 'since', 'severity', 'other', 'meds', 'name', 'dose', 'times'].includes(input.ctx?.ask) ? input.ctx.ask : undefined,
    options: Array.isArray(input.ctx?.options) ? input.ctx.options.filter((o) => typeof o === 'string' && o.length <= 60).slice(0, 3) : undefined,
  }
  const user = JSON.stringify({ text, ctx })
  try {
    const r = KEY
      ? await fetch('https://api.anthropic.com/v1/messages', {
        method: 'POST',
        headers: { 'x-api-key': KEY, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
        body: JSON.stringify({ model: MODEL, max_tokens: 300, system: SYSTEM, messages: [{ role: 'user', content: user }] }),
        signal: AbortSignal.timeout(7000),
      })
      : await fetch(`${GEMINI_URL}/models/${encodeURIComponent(MODEL)}:generateContent`, {
        method: 'POST',
        headers: { 'x-goog-api-key': GEMINI_KEY, 'content-type': 'application/json' },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: SYSTEM }] },
          contents: [{ role: 'user', parts: [{ text: user }] }],
          // no thinking setting: this model's default is already the lowest ("minimal"), and the older thinkingBudget is refused.
          // Thinking counts towards the limit, so it is higher than the reply needs.
          generationConfig: { maxOutputTokens: 600, responseMimeType: 'application/json' },
        }),
        signal: AbortSignal.timeout(7000),
      })
    if (!r.ok) {
      console.error(`AI: ${AI_NAME} answered ${r.status}: ${(await r.text().catch(() => '')).replace(/\s+/g, ' ').slice(0, 300)}`) // the provider's own error, nothing the user said
      return json(res, 502, { error: 'ai_error', status: r.status })
    }
    const data = await r.json()
    const out = KEY ? data.content?.find((c) => c.type === 'text')?.text ?? '' : data.candidates?.[0]?.content?.parts?.map((p) => p.text ?? '').join('') ?? ''
    const match = out.match(/\{[\s\S]*\}/)
    json(res, 200, JSON.parse(match ? match[0] : '{}'))
  } catch {
    json(res, 502, { error: 'ai_unavailable' })
  }
}

const gzipped = new Map() // compressed once per file while the server runs

/** The voice self-test page (/?voicetest) reports here; printed to this console only, never stored. Local only. */
/** One recorded answer (base64 16 kHz WAV) → text, through Sarvam or Wispr Flow. The key never reaches the browser. */
async function stt(req, res) {
  if (!STT_ON) return json(res, 503, { error: 'stt_not_set' })
  if (!allowed(req)) return json(res, 429, { error: 'too_many_requests' })
  let input
  try { input = JSON.parse(await readBody(req, 2_000_000)) } catch { return json(res, 400, { error: 'bad_request' }) } // ~15 s of audio
  const audio = typeof input?.audio === 'string' ? input.audio : ''
  if (!audio || !/^[A-Za-z0-9+/]+={0,2}$/.test(audio)) return json(res, 400, { error: 'no_audio' })
  const lang = ['hi', 'en'].includes(input.language) ? input.language : undefined // one language = forced, more accurate
  // the person's own medicine names, so the engine spells them right
  const words = Array.isArray(input.dictionary) ? input.dictionary.filter((w) => typeof w === 'string' && w.trim() && w.length <= 60) : []
  try {
    let r
    if (SARVAM_KEY) {
      const form = new FormData()
      form.append('file', new Blob([Buffer.from(audio, 'base64')], { type: 'audio/wav' }), 'answer.wav')
      form.append('model', SARVAM_MODEL)
      form.append('language_code', lang ? `${lang}-IN` : 'unknown')
      // codemix: Hindi in Devanagari, English words (medicine and test names) in English
      form.append('mode', lang === 'en' ? 'transcribe' : 'codemix')
      if (words.length) form.append('keyterms', JSON.stringify(words.slice(0, 50))) // Sarvam takes at most 50
      r = await fetch(SARVAM_URL, { method: 'POST', headers: { 'api-subscription-key': SARVAM_KEY }, body: form, signal: AbortSignal.timeout(15000) })
    } else {
      r = await fetch(WISPR_URL, {
        method: 'POST',
        headers: { Authorization: `Bearer ${WISPR_KEY}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ audio, language: lang ? [lang] : undefined, context: { app: { type: 'ai', name: 'AarogyaVoice' }, dictionary_context: words.slice(0, 100) } }),
        signal: AbortSignal.timeout(15000),
      })
    }
    if (!r.ok) {
      console.error(`speech-to-text: ${STT_NAME} answered ${r.status}: ${(await r.text().catch(() => '')).replace(/\s+/g, ' ').slice(0, 300)}`) // e.g. 403 = wrong key
      return json(res, 502, { error: 'stt_error', status: r.status })
    }
    const j = await r.json()
    const text = SARVAM_KEY ? j.transcript : j.text
    json(res, 200, { text: typeof text === 'string' ? text.slice(0, 1000) : '', language: String((SARVAM_KEY ? j.language_code : j.detected_language) ?? '').slice(0, 2) || undefined })
  } catch {
    json(res, 502, { error: 'stt_unavailable' })
  }
}

/** One reply → spoken audio (MP3), through Sarvam. The key never reaches the browser; nothing is kept. */
async function tts(req, res) {
  if (!SARVAM_KEY) return json(res, 503, { error: 'tts_not_set' })
  if (!allowed(req)) return json(res, 429, { error: 'too_many_requests' })
  let input
  try { input = JSON.parse(await readBody(req, 8192)) } catch { return json(res, 400, { error: 'bad_request' }) }
  const text = typeof input?.text === 'string' ? input.text.trim().slice(0, 1500) : '' // Sarvam takes up to 2,500 characters
  if (!text) return json(res, 400, { error: 'empty' })
  const hindi = input.lang !== 'en' || /[\u0900-\u097F]/.test(text)
  try {
    const r = await fetch(SARVAM_TTS_URL, {
      method: 'POST',
      headers: { 'api-subscription-key': SARVAM_KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        text, language_code: hindi ? 'hi-IN' : 'en-IN', model: TTS_MODEL, speaker: TTS_SPEAKER,
        pace: 0.95, enable_preprocessing: true, output_audio_codec: 'mp3', // preprocessing: numbers and English words read properly
      }),
      signal: AbortSignal.timeout(10000),
    })
    if (!r.ok) {
      console.error(`text-to-speech: Sarvam answered ${r.status}: ${(await r.text().catch(() => '')).replace(/\s+/g, ' ').slice(0, 300)}`)
      return json(res, 502, { error: 'tts_error', status: r.status })
    }
    const j = await r.json()
    const audio = Buffer.concat((Array.isArray(j.audios) ? j.audios : []).filter((a) => typeof a === 'string').map((a) => Buffer.from(a, 'base64')))
    if (!audio.length) return json(res, 502, { error: 'tts_empty' })
    res.writeHead(200, { 'Content-Type': 'audio/mpeg', 'Content-Length': audio.length, 'Cache-Control': 'no-store' })
    res.end(audio)
  } catch {
    json(res, 502, { error: 'tts_unavailable' })
  }
}

async function voiceTest(req, res) {
  // Only from this computer directly: a request passed on by a reverse proxy carries X-Forwarded-For.
  if (!['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress) || req.headers['x-forwarded-for']) return json(res, 403, { error: 'local_only' })
  let report
  try { report = JSON.parse(await readBody(req, 8192)) } catch { return json(res, 400, { error: 'bad_report' }) }
  console.log(`\n===== VOICE TEST REPORT ${new Date().toISOString()} =====\n${JSON.stringify(report, null, 2)}\n===== END =====`)
  json(res, 200, { ok: true })
}

async function serveStatic(req, res) {
  let path
  try { path = decodeURIComponent(new URL(req.url, 'http://x').pathname) } catch { return json(res, 400, { error: 'bad_url' }) }
  let file = normalize(join(DIST, path))
  if (file !== DIST && !file.startsWith(DIST + sep)) return json(res, 403, { error: 'forbidden' })
  try {
    if ((await stat(file)).isDirectory()) file = join(file, 'index.html')
  } catch {
    file = join(DIST, 'index.html') // single-page app: unknown paths show the app
  }
  try {
    let body = await readFile(file)
    const cache = file.includes(`${DIST}/assets/`) ? 'public, max-age=31536000, immutable' : 'no-cache'
    const headers = { 'Content-Type': TYPES[extname(file)] ?? 'application/octet-stream', 'Cache-Control': cache, Vary: 'Accept-Encoding' }
    // Text files are sent compressed (the medicine directory goes from 2.4 MB to about 0.85 MB).
    if (/text|javascript|json|svg/.test(headers['Content-Type']) && body.length > 1024 && /\bgzip\b/.test(req.headers['accept-encoding'] ?? '')) {
      body = gzipped.get(file) ?? gzipped.set(file, gzipSync(body)).get(file)
      headers['Content-Encoding'] = 'gzip'
    }
    res.writeHead(200, headers)
    res.end(body)
  } catch {
    res.writeHead(500, { 'Content-Type': 'text/plain' })
    res.end('App not built. Run "npm run build" first.')
  }
}

const SECURITY_HEADERS = {
  'Content-Security-Policy': "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; media-src 'self' blob:; "
    + "connect-src 'self'; worker-src 'self' blob:; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'Permissions-Policy': 'microphone=(self), camera=(self), geolocation=()',
}

createServer((req, res) => {
  for (const [k, v] of Object.entries(SECURITY_HEADERS)) res.setHeader(k, v)
  if (req.url === '/api/health') return json(res, 200, { ok: true, ai: AI_ON, stt: STT_ON, sttName: STT_ON ? STT_NAME : undefined, tts: !!SARVAM_KEY })
  if (req.url === '/api/stt' && req.method === 'POST') return stt(req, res)
  if (req.url === '/api/tts' && req.method === 'POST') return tts(req, res)
  if (req.url === '/api/turn' && req.method === 'POST') return turn(req, res)
  if (req.url === '/api/voicetest' && req.method === 'POST') return voiceTest(req, res)
  if (req.method === 'GET' || req.method === 'HEAD') return serveStatic(req, res)
  json(res, 405, { error: 'method_not_allowed' })
}).listen(PORT, () => console.log(`AarogyaVoice on http://localhost:${PORT} (AI ${AI_ON ? `on: ${AI_NAME}` : 'off: basic voice mode'}; speech-to-text: ${STT_ON ? STT_NAME : 'browser'}; voice: ${SARVAM_KEY ? `Sarvam (${TTS_SPEAKER})` : 'browser'})`))
