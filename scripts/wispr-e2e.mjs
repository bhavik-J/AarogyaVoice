// End-to-end check of the Wispr Flow path with a fake microphone and a stand-in Wispr API:
// mic audio → pause detection → 16 kHz WAV → /api/stt → (stand-in) Wispr → text → conversation.
// Usage: npm run build && node scripts/wispr-e2e.mjs   (needs ffmpeg for the test sound)
import { execFileSync, spawn } from 'node:child_process'
import { createServer } from 'node:http'
import { createRequire } from 'node:module'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
const { chromium } = createRequire(import.meta.url)('playwright')

const dir = mkdtempSync(join(tmpdir(), 'wispr-e2e-'))
const sound = join(dir, 'speech.wav') // 1 s quiet, 1.5 s "speech" (a loud tone), 3 s quiet
execFileSync('ffmpeg', ['-loglevel', 'error', '-f', 'lavfi', '-i', 'anullsrc=r=48000:cl=mono:d=1', '-f', 'lavfi', '-i', 'sine=frequency=300:sample_rate=48000:duration=1.5',
  '-f', 'lavfi', '-i', 'anullsrc=r=48000:cl=mono:d=3', '-filter_complex', '[1]volume=0.6[s];[0][s][2]concat=n=3:v=0:a=1', '-ac', '1', sound])

let received
let failing = false
const mock = createServer((req, res) => {
  let body = ''
  req.setEncoding('utf8')
  req.on('data', (c) => { body += c })
  req.on('end', () => {
    received = JSON.parse(body)
    if (failing) { res.writeHead(500); return res.end('{}') }
    res.writeHead(200, { 'Content-Type': 'application/json' })
    res.end(JSON.stringify({ text: 'pet mein dard hai', detected_language: 'hi' }))
  })
}).listen(3999)
const server = spawn('node', ['server.js'], { env: { ...process.env, PORT: '3998', WISPR_API_KEY: 'test', SARVAM_API_KEY: '', WISPR_URL: 'http://127.0.0.1:3999/api', ANTHROPIC_API_KEY: '' } })
await new Promise((ok) => server.stdout.on('data', (d) => String(d).includes('Wispr Flow') && ok()))

const ok = (cond, msg) => { if (!cond) throw new Error('FAIL: ' + msg); console.log('✓', msg) }
const browser = await chromium.launch({ args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', `--use-file-for-fake-audio-capture=${sound}`] })
try {
  const ctx = await browser.newContext({ permissions: ['microphone'] })
  const page = await ctx.newPage()
  await page.addInitScript(() => {
    localStorage.setItem('av-lang', 'hi'); localStorage.setItem('av-speaker', 'ok')
    window.speechSynthesis.speak = (u) => setTimeout(() => { u.onstart?.(); u.onend?.() }, 10) // no speaker in this test
  })
  await page.goto('http://localhost:3998')
  await page.click('text=मेरी प्रोफ़ाइल पहले से है')
  await page.click('button:has-text("Sharma ji")')
  await page.waitForSelector('text=🎙️ Wispr Flow')
  ok(true, 'app shows Wispr Flow as the speech engine')
  await page.click('button.mic')
  await page.waitForFunction(() => document.querySelector('.transcript')?.textContent?.includes('pet mein dard hai'), null, { timeout: 20000 })
  ok(true, 'recorded the fake microphone, ended at the pause, and got the text back through /api/stt')
  const wav = Buffer.from(received.audio, 'base64')
  ok(wav.toString('ascii', 0, 4) === 'RIFF' && wav.readUInt32LE(24) === 16000 && wav.readUInt16LE(22) === 1, 'Wispr received a 16 kHz mono WAV')
  const seconds = (wav.length - 44) / 32000
  ok(seconds > 2 && seconds < 6, `recording stopped after the pause (${seconds.toFixed(1)} s, not the 15 s maximum)`)
  ok(received.language?.[0] === 'hi' && received.context.dictionary_context.includes('Metformin'), 'language forced to Hindi, own medicine names sent as hints')
  await page.waitForFunction(() => document.querySelector('.transcript .bot')?.textContent?.includes('यह कब से हो रहा है?'), null, { timeout: 10000 })
  ok(true, 'conversation continues: "समझ गई, आपको pet mein dard है। यह कब से हो रहा है?"')

  // Wispr down: the app says so and falls back to the browser's recognition
  failing = true
  await page.waitForFunction(() => document.querySelector('.transcript .bot')?.textContent?.includes('Wispr Flow से जुड़ नहीं पाई'), null, { timeout: 20000 })
  ok(await page.locator('text=🎙️ Wispr Flow').count() === 0, 'when Wispr fails, it says so and switches to the browser engine')
} finally {
  await browser.close(); server.kill(); mock.close()
}
