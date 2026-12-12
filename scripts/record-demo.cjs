// Records demo/AarogyaVoice-demo.mp4 (≤ 3 min): the real app driven step by step, with captions.
// Speech is simulated (the recording has no microphone); everything else is the real app.
// Usage: start the app (npm start), then: node scripts/record-demo.cjs [http://localhost:3000]
const { chromium } = require('playwright')
const { execFileSync } = require('child_process')
const fs = require('fs')
const path = require('path')

const URL = process.argv[2] || 'http://localhost:3000'
const OUT = path.resolve('demo')
const RAW = path.join(OUT, 'raw')

// Simulated microphone and speaker, paced like a real conversation.
const stub = () => {
  window.__queue = []
  class FakeSR {
    start() {
      const next = window.__queue.shift()
      if (!next) { setTimeout(() => this.onend?.(), 700); return }
      const [t, c] = next
      const part = (s, isFinal) => Object.assign([{ transcript: s, confidence: c }], { isFinal })
      setTimeout(() => this.onresult?.({ results: [part(t.slice(0, Math.ceil(t.length / 2)), false)] }), 600)
      setTimeout(() => this.onresult?.({ results: [part(t, true)] }), 1400)
    }
    abort() {}
    stop() { setTimeout(() => this.onend?.(), 60) }
  }
  window.SpeechRecognition = FakeSR
  window.SpeechSynthesisUtterance = class { constructor(t) { this.text = t } }
  window.speechSynthesis.getVoices = () => [{ lang: 'hi-IN', name: 'Lekha', localService: true }, { lang: 'en-IN', name: 'Rishi', localService: true }]
  window.speechSynthesis.speak = (u) => {
    const ms = Math.min(5200, Math.max(900, u.text.length * 48))
    setTimeout(() => u.onstart?.(), 20)
    setTimeout(() => u.onend?.(), ms)
  }
}

;(async () => {
  fs.rmSync(RAW, { recursive: true, force: true })
  const browser = await chromium.launch()
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 }, recordVideo: { dir: RAW, size: { width: 1280, height: 720 } } })
  await ctx.addInitScript(stub)
  const page = await ctx.newPage()
  const t0 = Date.now()
  await page.goto('file://' + path.resolve('scripts/demo-stage.html') + '?app=' + encodeURIComponent(URL), { waitUntil: 'networkidle' })
  const app = () => page.frames().find((f) => f.url().startsWith(URL))
  const wait = (ms) => page.waitForTimeout(ms)
  const cap = (step, title, text) => page.evaluate(([a, b, c]) => window.cap(a, b, c), [step, title, text])
  const card = (html) => page.evaluate((h) => window.card(h), html)
  const voice = async (...lines) => { await app().evaluate((l) => { window.__queue = l.map((t) => [t, 0.92]) }, lines) }
  const said = (t) => page.evaluate((x) => window.said(x), t)
  const see = (sel, timeout = 20000) => app().waitForSelector(sel, { timeout })
  const tap = (sel) => app().click(sel)
  const typeIn = async (t) => { await app().fill('input[aria-label="अपना संदेश लिखिए"]', t); await tap('button:has-text("भेजें")') }

  // 0 · Title
  await card(`<h2>AarogyaVoice</h2><p>One conversation. Your entire healthcare journey.</p>
    <p class="small">A voice-first health records helper for Indian patients, in Hindi, English and Hinglish.<br>Build for Bharat · Scaler HackOS × Wispr Flow</p>`)
  await wait(5000)
  await card(`<p><b>Sharma ji, 64,</b> has diabetes and high BP. His prescriptions, reports and dose times are in a plastic folder and in his memory.</p>
    <p>AarogyaVoice lets him just <b>speak</b>, in his own language.</p>`)
  await wait(6000)
  await card('')

  // 1 · Language + profile
  await see('text=Hindi ya English?')
  await cap('1 / 8 · Start', 'Hindi or English, then: new user or existing profile?', 'Every question is spoken aloud and shown as text. Every answer can be spoken, typed or tapped.')
  await wait(2500)
  await voice('purani profile hai', 'Sharma ji')
  await tap('button:has-text("हिंदी")')
  await see('button:has-text("हाँ, सुनाई दिया")'); await wait(1500)
  await tap('button:has-text("हाँ, सुनाई दिया")')
  await wait(2500); await said('purani profile hai')
  await wait(3500); await said('Sharma ji')
  await see('button:has-text("Sharma ji · बदलें")')
  await wait(2500)

  // 2 · Symptom collector
  await cap('2 / 8 · Voice symptom collector', 'Describe a problem; it asks one follow-up at a time', 'Since when, how bad (1–10), other symptoms, medicines taken. Your words stay on screen for a second so you can check them.')
  await voice('pet mein dard hai', 'do din se', 'saat', 'ulti bhi', 'nahi', 'haan')
  await tap('button.mic')
  for (const [w, ms] of [['pet mein dard hai', 4300], ['do din se', 4600], ['saat', 4800], ['ulti bhi', 4300], ['nahi', 4300]]) { await said(w); await wait(ms) }
  await see('text=हाँ, सेव करें')
  await cap('2 / 8 · Voice symptom collector', 'Read back, then saved only after "haan"', 'Numbers are read both ways: "7/10 (सात, seven)". The result is a doctor-ready card you can print or save as PDF.')
  await wait(5500); await said('haan')
  await see('.card:has-text("pet mein dard hai")')
  await app().evaluate(() => document.querySelector('nav.tabs')?.scrollIntoView({ behavior: 'smooth' }))
  await wait(4000)
  await app().evaluate(() => window.scrollTo({ top: 0, behavior: 'smooth' }))

  // 3 · Medicines
  await cap('3 / 8 · Smart medicine manager', 'Add a medicine by voice; confirm before saving', '"Metoprolol 50 subah khane ke baad" → name fuzzy-matched, dose read back as "पचास, fifty", timing understood.')
  await voice('Metoprolol 50 subah khane ke baad', 'haan')
  await tap('button.mic')
  await wait(1000); await said('Metoprolol 50 subah khane ke baad')
  await see('text=हाँ, सेव करें')
  await wait(5500); await said('haan')
  await see('.item:has-text("Metoprolol 50 mg")')
  await wait(2500)
  await cap('3 / 8 · Smart medicine manager', '"Galat hai" undoes the last save', 'Mistakes are one sentence away from being fixed.')
  await voice('galat hai')
  await tap('button.mic'); await wait(1000); await said('galat hai')
  await app().waitForSelector('.item:has-text("Metoprolol")', { state: 'detached' })
  await wait(3500)

  // 4 · Reminder
  await cap('4 / 8 · Spoken dose reminders', '"Metformin 500 mg ka samay ho gaya. Le li?"', '"Haan" marks it taken. "Baad mein" asks again in 15 minutes. No answer twice marks it missed. (Shown here with the demo "Remind now" button.)')
  await voice('haan le li')
  await tap('button:has-text("अभी याद दिलाएँ") >> nth=0')
  await wait(2500); await said('haan le li')
  await see('.chip.ok:has-text("सुबह ✓")')
  await wait(3500)

  // 5 · Lab report
  await cap('5 / 8 · Lab report explainer', 'Upload a PDF report; it is read on the phone', 'Out-of-range values are flagged in orange with text, compared with the last report, and explained aloud. It always ends with "apne doctor se baat karein".')
  await tap('nav.tabs button:has-text("रिपोर्ट")')
  await wait(1200)
  await tap('button:has-text("नमूना रिपोर्ट")')
  await see('tr.out:has-text("8.1")')
  await app().evaluate(() => document.querySelector('.transcript')?.scrollIntoView({ behavior: 'smooth' }))
  await wait(5000)
  await app().evaluate(() => document.querySelector('table')?.scrollIntoView({ behavior: 'smooth', block: 'center' }))
  await wait(6000)
  await app().evaluate(() => window.scrollTo({ top: 0, behavior: 'smooth' }))

  // 6 · History vault
  await cap('6 / 8 · Private history vault', '"Meri last sugar report kab thi?"', 'Answers come from your own records, with the date and the source. Everything is on one searchable timeline, plus a one-page summary for the doctor.')
  await voice('Meri last sugar report kab thi?')
  await tap('button.mic')
  await wait(1000); await said('Meri last sugar report kab thi?')
  await app().waitForFunction(() => document.querySelector('.transcript .bot')?.textContent?.includes('2026'))
  await app().evaluate(() => window.scrollTo({ top: 0, behavior: 'smooth' }))
  await wait(5000)
  await tap('nav.tabs button:has-text("टाइमलाइन")')
  await tap('button:has-text("डॉक्टर सारांश") >> nth=-1')
  await see('#summary')
  await wait(3000)
  await app().evaluate(() => document.querySelector('#summary table')?.scrollIntoView({ behavior: 'smooth', block: 'center' }))
  await wait(3500)
  await tap('#summary button:has-text("बंद करें")')

  // 7 · Safety
  await cap('7 / 8 · Safety first', 'Red-flag symptoms stop everything', 'Chest pain, breathlessness or fainting: "see a doctor now or call 112". This check runs on the phone, before any AI. The app never diagnoses or suggests medicines.')
  await app().evaluate(() => window.scrollTo({ top: 0 }))
  await voice('seene mein dard ho raha hai')
  await tap('button.mic'); await wait(1000); await said('seene mein dard ho raha hai')
  await see('[role=alertdialog]')
  await wait(5500)
  await tap('[role=alertdialog] button')

  // 8 · New user
  await cap('8 / 8 · New user, set up by voice', 'Name, age, height, weight, conditions, medicines', 'One question at a time. Unclear answers are asked again, and typing is always offered. Each person\'s records are kept separately on the phone.')
  await tap('button:has-text("बदलें")')
  await voice('mera naam Priya hai', '28', '5 feet 4 inch', '55 kilo', 'nahi', 'nahi', 'haan')
  await tap('button:has-text("मैं नया यूज़र हूँ")')
  for (const [w, ms] of [['mera naam Priya hai', 3900], ['28', 3600], ['5 feet 4 inch', 4800], ['55 kilo', 4000], ['nahi', 5200], ['nahi', 4300]]) { await wait(ms * 0.35); await said(w); await wait(ms * 0.65) }
  await see('text=अपनी जानकारी जाँचिए')
  await wait(4000); await said('haan')
  await see('button:has-text("Priya · बदलें")')
  await wait(3500)

  // Close
  await card(`<h2>AarogyaVoice</h2>
    <p>Symptoms → doctor card · Medicines → spoken reminders · Reports → plain words · One private timeline</p>
    <p class="small">Records stay on the device · only the sentence just spoken is sent to be understood · works without any API key<br>
    <b>docker compose up</b> → localhost:3000 · github.com/bhavik-J/AarogyaVoice</p>
    <p class="small">Supports patients. Does not diagnose or replace doctors.</p>`)
  await wait(6000)

  const seconds = Math.round((Date.now() - t0) / 1000)
  const video = page.video()
  await ctx.close()
  await browser.close()
  const webm = await video.path()
  const mp4 = path.join(OUT, 'AarogyaVoice-demo.mp4')
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', webm, '-t', '179', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '23', '-movflags', '+faststart', mp4])
  fs.rmSync(RAW, { recursive: true, force: true })
  console.log(`recorded ~${seconds}s → ${mp4}`)
})().catch((e) => { console.error(e); process.exit(1) })
