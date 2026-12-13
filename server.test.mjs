// Starts the real server.js on a spare port and checks its safety rules. Run with `npm test`.
import { spawn } from 'node:child_process'
import { createServer, request } from 'node:http'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

const PORT = 3000 + Math.floor(Math.random() * 1000) + 1000
const base = `http://127.0.0.1:${PORT}`
let server
let output = ''

beforeAll(async () => {
  // A dummy key turns the AI route on; the requests below never reach the AI (empty or refused first).
  server = spawn('node', ['server.js'], { env: { ...process.env, PORT: String(PORT), ANTHROPIC_API_KEY: 'sk-test-dummy', TRUST_PROXY: '' } })
  server.stdout.on('data', (d) => { output += d })
  await new Promise((ok, fail) => {
    server.stdout.on('data', () => output.includes('AarogyaVoice on') && ok())
    server.on('exit', (code) => fail(new Error(`server exited ${code}`)))
  })
})
afterAll(() => server?.kill())

const post = (path, body, headers = {}) => fetch(base + path, { method: 'POST', body, headers })

describe('server.js', () => {
  it('without a Wispr key, speech-to-text is off and the browser is used', async () => {
    expect((await (await fetch(base + '/api/health')).json()).stt).toBe(false)
    expect((await post('/api/stt', '{"audio":"UklGRg=="}')).status).toBe(503)
  })

  it('sends security headers', async () => {
    const r = await fetch(base + '/api/health')
    expect(r.headers.get('content-security-policy')).toContain("frame-ancestors 'none'")
    expect(r.headers.get('x-content-type-options')).toBe('nosniff')
    expect(r.headers.get('referrer-policy')).toBe('no-referrer')
  })

  it('refuses paths outside the app folder', async () => {
    for (const p of ['/..%2fpackage.json', '/..%2fdist-old/x', '/%2e%2e/server.js']) {
      const r = await fetch(base + p)
      const text = await r.text()
      expect(text, p).not.toContain('"name": "aarogyavoice"')
      expect(text, p).not.toContain('createServer')
    }
    expect((await fetch(base + '/..%2fdist-old/x')).status).toBe(403)
  })

  it('voice test reports only from this computer, never through a proxy', async () => {
    expect((await post('/api/voicetest', '{"heard":"all"}')).status).toBe(200)
    expect((await post('/api/voicetest', '{}', { 'X-Forwarded-For': '9.9.9.9' })).status).toBe(403)
    expect((await post('/api/voicetest', 'x'.repeat(9000))).status).toBe(400)
  })

  it('reads a Hindi sentence split across network packets without garbling it', async () => {
    const body = Buffer.from(JSON.stringify({ heard: 'पेट में दर्द है' }))
    const cut = body.indexOf(Buffer.from('में')) + 1 // in the middle of a 3-byte letter
    await new Promise((ok, fail) => {
      const req = request(`${base}/api/voicetest`, { method: 'POST', headers: { 'Content-Length': body.length } }, (res) => { res.resume(); res.on('end', ok) })
      req.on('error', fail)
      req.write(body.subarray(0, cut))
      setTimeout(() => req.end(body.subarray(cut)), 50)
    })
    await new Promise((r) => setTimeout(r, 100))
    expect(output).toContain('पेट में दर्द है')
    expect(output).not.toContain('�')
  })

  // Last: it uses up this test address's AI allowance.
  it('limits AI calls to 30 a minute, even with a fake address each time', async () => {
    const codes = []
    for (let i = 0; i < 31; i++) codes.push((await post('/api/turn', '{"text":""}', { 'X-Forwarded-For': `1.2.3.${i}` })).status)
    expect(codes.slice(0, 30).every((c) => c === 400)).toBe(true) // allowed through, then rejected as empty
    expect(codes[30]).toBe(429)
  })
})

describe('server.js with Wispr Flow', () => {
  const port = PORT + 1, mockPort = PORT + 2
  let wisprServer, mock, seen
  beforeAll(async () => {
    // Stand-in for Wispr's API: records what our server sends and answers like the real one.
    mock = createServer((req, res) => {
      let body = ''
      req.setEncoding('utf8')
      req.on('data', (c) => { body += c })
      req.on('end', () => {
        seen = { auth: req.headers.authorization, body: JSON.parse(body) }
        res.writeHead(200, { 'Content-Type': 'application/json' })
        res.end(JSON.stringify({ id: 'x', text: 'पेट में दर्द है', detected_language: 'hi', total_time: 300 }))
      })
    }).listen(mockPort)
    wisprServer = spawn('node', ['server.js'], { env: { ...process.env, PORT: String(port), WISPR_API_KEY: 'wispr-test-key', WISPR_URL: `http://127.0.0.1:${mockPort}/api`, SARVAM_API_KEY: '', ANTHROPIC_API_KEY: '' } })
    await new Promise((ok) => wisprServer.stdout.on('data', (d) => String(d).includes('AarogyaVoice on') && ok()))
  })
  afterAll(() => { wisprServer?.kill(); mock?.close() })
  const wpost = (body) => fetch(`http://127.0.0.1:${port}/api/stt`, { method: 'POST', body: JSON.stringify(body) })

  it('reports Wispr as the speech engine', async () => {
    expect(await (await fetch(`http://127.0.0.1:${port}/api/health`)).json()).toMatchObject({ stt: true, sttName: 'Wispr Flow', tts: false })
  })

  it('forwards a recording to Wispr with the key, the language and the medicine names', async () => {
    const r = await wpost({ audio: 'UklGRiQAAABXQVZF', language: 'hi', dictionary: ['Metformin', 'Telma', 42, 'x'.repeat(80)] })
    expect(r.status).toBe(200)
    expect(await r.json()).toEqual({ text: 'पेट में दर्द है', language: 'hi' })
    expect(seen.auth).toBe('Bearer wispr-test-key')
    expect(seen.body).toMatchObject({ audio: 'UklGRiQAAABXQVZF', language: ['hi'], context: { app: { type: 'ai' }, dictionary_context: ['Metformin', 'Telma'] } })
  })

  it('refuses anything that is not base64 audio, without calling Wispr', async () => {
    seen = undefined
    expect((await wpost({ audio: '' })).status).toBe(400)
    expect((await wpost({ audio: '<script>' })).status).toBe(400)
    expect(seen).toBeUndefined()
  })
})

describe('server.js with Sarvam', () => {
  const port = PORT + 5, mockPort = PORT + 6
  let srv, mock, seen, spoken
  beforeAll(async () => {
    // Stand-in for Sarvam's API: records the multipart form our server sends and answers like the real one.
    mock = createServer((req, res) => {
      const parts = []
      req.on('data', (c) => parts.push(c))
      req.on('end', () => {
        if (req.url === '/text-to-speech') {
          spoken = { key: req.headers['api-subscription-key'], body: JSON.parse(Buffer.concat(parts).toString('utf8')) }
          res.writeHead(200, { 'Content-Type': 'application/json' })
          return res.end(JSON.stringify({ request_id: 'y', audios: [Buffer.from('ID3fake-mp3').toString('base64')] }))
        }
        seen = { key: req.headers['api-subscription-key'], type: req.headers['content-type'], body: Buffer.concat(parts).toString('latin1') }
        res.writeHead(200, { 'Content-Type': 'application/json' })
        res.end(JSON.stringify({ request_id: 'x', transcript: 'पेट में दर्द है', language_code: 'hi-IN' }))
      })
    }).listen(mockPort)
    // both keys set: Sarvam wins
    srv = spawn('node', ['server.js'], { env: { ...process.env, PORT: String(port), SARVAM_API_KEY: 'sarvam-test-key', SARVAM_URL: `http://127.0.0.1:${mockPort}/speech-to-text`, SARVAM_TTS_URL: `http://127.0.0.1:${mockPort}/text-to-speech`, WISPR_API_KEY: 'wispr-test-key', WISPR_URL: 'http://127.0.0.1:1/never', ANTHROPIC_API_KEY: '' } })
    await new Promise((ok) => srv.stdout.on('data', (d) => String(d).includes('AarogyaVoice on') && ok()))
  })
  afterAll(() => { srv?.kill(); mock?.close() })
  const spost = (body) => fetch(`http://127.0.0.1:${port}/api/stt`, { method: 'POST', body: JSON.stringify(body) })
  const field = (name) => seen.body.match(new RegExp(`name="${name}"\\r\\n\\r\\n([^\\r]*)`))?.[1]

  it('reports Sarvam as the speech engine', async () => {
    expect(await (await fetch(`http://127.0.0.1:${port}/api/health`)).json()).toMatchObject({ stt: true, sttName: 'Sarvam', tts: true })
  })

  it('sends the recording to Sarvam as a WAV file with the key, the language and the medicine names', async () => {
    const r = await spost({ audio: 'UklGRiQAAABXQVZF', language: 'hi', dictionary: ['Metformin', 'Telma', 42, 'x'.repeat(80)] })
    expect(r.status).toBe(200)
    expect(await r.json()).toEqual({ text: 'पेट में दर्द है', language: 'hi' })
    expect(seen.key).toBe('sarvam-test-key')
    expect(seen.type).toMatch(/^multipart\/form-data/)
    expect(seen.body).toContain('name="file"; filename="answer.wav"')
    expect(seen.body).toContain('RIFF$\0\0\0WAVE') // the decoded audio bytes, not base64
    expect(field('model')).toBe('saaras:v4')
    expect(field('language_code')).toBe('hi-IN')
    expect(field('mode')).toBe('codemix')
    expect(field('keyterms')).toBe('["Metformin","Telma"]')
  })

  it('reads a reply aloud with Sarvam\'s voice and returns MP3 audio', async () => {
    const r = await fetch(`http://127.0.0.1:${port}/api/tts`, { method: 'POST', body: JSON.stringify({ text: 'समझ गई। Metformin 500 mg, सुबह और रात।', lang: 'hi' }) })
    expect(r.status).toBe(200)
    expect(r.headers.get('content-type')).toBe('audio/mpeg')
    expect(Buffer.from(await r.arrayBuffer()).toString()).toBe('ID3fake-mp3')
    expect(spoken.key).toBe('sarvam-test-key')
    expect(spoken.body).toMatchObject({ text: 'समझ गई। Metformin 500 mg, सुबह और रात।', language_code: 'hi-IN', model: 'bulbul:v3', speaker: 'ishita', output_audio_codec: 'mp3' })
  })

  it('English replies use the English voice; empty text never reaches Sarvam', async () => {
    await fetch(`http://127.0.0.1:${port}/api/tts`, { method: 'POST', body: JSON.stringify({ text: 'How bad is it?', lang: 'en' }) })
    expect(spoken.body.language_code).toBe('en-IN')
    spoken = undefined
    expect((await fetch(`http://127.0.0.1:${port}/api/tts`, { method: 'POST', body: JSON.stringify({ text: '  ' }) })).status).toBe(400)
    expect(spoken).toBeUndefined()
  })

  it('English answers are transcribed as English', async () => {
    await spost({ audio: 'UklGRiQAAABXQVZF', language: 'en' })
    expect(field('language_code')).toBe('en-IN')
    expect(field('mode')).toBe('transcribe')
    expect(field('keyterms')).toBeUndefined()
  })
})

describe('server.js with Gemini', () => {
  const port = PORT + 3, mockPort = PORT + 4
  let srv, mock, seen
  beforeAll(async () => {
    // Stand-in for Google's Gemini API: records the request and answers like the real one.
    mock = createServer((req, res) => {
      let body = ''
      req.setEncoding('utf8')
      req.on('data', (c) => { body += c })
      req.on('end', () => {
        seen = { url: req.url, key: req.headers['x-goog-api-key'], body: JSON.parse(body) }
        res.writeHead(200, { 'Content-Type': 'application/json' })
        res.end(JSON.stringify({ candidates: [{ content: { parts: [{ text: '{"intent":"symptom","slots":{"complaint":"pet dard"},"red_flag":false}' }] } }] }))
      })
    }).listen(mockPort)
    srv = spawn('node', ['server.js'], { env: { ...process.env, PORT: String(port), GEMINI_API_KEY: 'gem-test-key', GEMINI_URL: `http://127.0.0.1:${mockPort}`, ANTHROPIC_API_KEY: '', AI_MODEL: '' } })
    await new Promise((ok) => srv.stdout.on('data', (d) => String(d).includes('AarogyaVoice on') && ok()))
  })
  afterAll(() => { srv?.kill(); mock?.close() })

  it('uses Gemini when only the Google key is set', async () => {
    expect((await (await fetch(`http://127.0.0.1:${port}/api/health`)).json()).ai).toBe(true)
    const r = await fetch(`http://127.0.0.1:${port}/api/turn`, { method: 'POST', body: JSON.stringify({ text: 'pet mein dard hai' }) })
    expect(r.status).toBe(200)
    expect(await r.json()).toEqual({ intent: 'symptom', slots: { complaint: 'pet dard' }, red_flag: false })
    expect(seen.url).toBe('/models/gemini-3.5-flash-lite:generateContent')
    expect(seen.key).toBe('gem-test-key')
    expect(seen.body.contents[0].parts[0].text).toContain('pet mein dard hai')
  })
})
