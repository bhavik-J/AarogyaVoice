// End-to-end smoke test: node scripts/e2e.mjs [url]. Speech is stubbed with scripted utterances.
import { createRequire } from 'node:module'
const { chromium } = createRequire(import.meta.url)('playwright') // uses the globally installed Playwright

const URL = process.argv[2] || 'http://localhost:3000'
const OUT = process.env.SHOTS || 'screenshots'
const stub = () => {
  window.__said = []
  window.__queue = []
  class FakeSR {
    start() {
      const next = window.__queue.shift()
      setTimeout(() => {
        if (!next) return this.onend?.()
        const alt = { transcript: next[0], confidence: next[1] }
        const res = Object.assign([alt], { isFinal: true })
        window.__heardAt = Date.now()
        this.onresult?.({ results: [res] })
      }, 30)
    }
    abort() {}
    stop() { setTimeout(() => this.onend?.(), 20) }
  }
  window.SpeechRecognition = FakeSR
  window.SpeechSynthesisUtterance = class { constructor(t) { this.text = t } }
  window.speechSynthesis.getVoices = () => [{ lang: 'hi-IN', name: 'Lekha' }, { lang: 'en-IN', name: 'Rishi' }]
  window.__saidAt = []
  window.speechSynthesis.speak = (u) => {
    window.__said.push(u.text); window.__saidAt.push(Date.now())
    if (window.__brokenHindi && u.voice?.lang === 'hi-IN') return // a voice that never plays, like on the reporter's Mac
    setTimeout(() => { u.onstart?.(); u.onend?.() }, 10)
  }
}

const browser = await chromium.launch()
const scheme = process.env.SCHEME || 'light'
const context = await browser.newContext({ viewport: { width: 360, height: 780 }, deviceScaleFactor: 2, colorScheme: scheme, acceptDownloads: true })
const page = await context.newPage()
page.on('dialog', (d) => d.accept())
const errors = []
page.on('pageerror', (e) => errors.push(e.message))
await page.addInitScript(stub)
await page.goto(URL)
const ok = (cond, msg) => { if (!cond) throw new Error('FAIL: ' + msg); console.log('✓', msg) }
const type = async (t) => { await page.fill('input[aria-label="अपना संदेश लिखिए"]', t); await page.click('button:has-text("भेजें")') }
const bot = () => page.locator('.transcript .bot').innerText()
// Tap the mic only once the app has stopped its own hands-free listening (a tap while listening turns it off).
const mic = async () => {
  for (let calm = 0; calm < 3;) { calm = (await page.locator('button.mic.live').count()) ? 0 : calm + 1; await page.waitForTimeout(250) }
  await page.click('button.mic')
}

await page.waitForSelector('text=Hindi ya English?')
await page.screenshot({ path: `${OUT}/0-onboarding-${scheme}.png` })
// Existing profile, chosen entirely by voice
await page.evaluate(() => { window.__queue = [['purani profile hai', 0.9], ['Sharma ji', 0.9]] })
await page.click('button:has-text("हिंदी")')
await page.waitForSelector('text=आवाज़ की जाँच')
ok(await page.evaluate(() => window.__said.some((t) => t.includes('आवाज़ की जाँच'))), 'speaker check plays a test line after the language choice')
await page.click('button:has-text("हाँ, सुनाई दिया")')
await page.waitForSelector('button:has-text("Sharma ji · बदलें")')
ok(await page.evaluate(() => window.__said.includes('क्या आप नए यूज़र हैं, या इस ऐप पर आपकी प्रोफ़ाइल पहले से है?')), 'asks "new user or existing profile?" aloud, as one full line')
ok(true, 'existing profile opened by saying the name')

// F1 by voice, hands-free
await page.evaluate(() => { window.__queue = [['pet mein dard hai', 0.92], ['do din se', 0.9], ['saat', 0.9], ['ulti bhi', 0.88], ['nahi', 0.9]] })
await mic()
await page.waitForSelector('text=हाँ, सेव करें')
await page.screenshot({ path: `${OUT}/1-confirm-${scheme}.png` })
ok(await page.evaluate(() => window.__said.includes('आपने कहा: pet mein dard hai')), 'first sentence is said back ("आपने कहा: …")')
ok(await page.evaluate(() => [['यह कब से हो रहा है?', 'do din se'], ['एक से दस में, तकलीफ़ कितनी है?', 'saat'], ['कोई और तकलीफ़ भी है?', 'ulti bhi'], ['इसके लिए कौन सी दवाई ली है?', 'nahi']]
  .every(([q, a]) => { const i = window.__said.lastIndexOf(`आपका जवाब: ${a}।`); return i > 0 && window.__said[i - 1] === q })), 'each answer is said back after repeating its question ("<question> आपका जवाब: …")')
const gap = await page.evaluate(() => { const i = window.__saidAt.findIndex((t, k) => t >= window.__heardAt && !window.__said[k].startsWith('आपने कहा') && !window.__said[k].startsWith('आपका जवाब') && window.__said[k - 1] && !window.__said[k + 1]?.startsWith('आपका जवाब')); return window.__saidAt[i] - window.__heardAt })
ok(gap >= 1000, `next question comes ${gap} ms after the answer, after it is said back (≥ 1000)`)
ok(await page.evaluate(() => ['यह कब से हो रहा है?', 'एक से दस में, तकलीफ़ कितनी है?', 'कोई और तकलीफ़ भी है?', 'इसके लिए कौन सी दवाई ली है?'].every((q) => window.__said.includes(q))), 'every follow-up question was spoken aloud in full')
ok((await bot()).includes('सात, seven'), 'symptom read-back (severity both ways) stays on screen')
await page.evaluate(() => { window.__queue = [['haan', 0.9]] })
await mic()
await page.waitForSelector('.card:has-text("pet mein dard hai")')
ok(true, 'symptom saved as a doctor card after "haan"')
await page.screenshot({ path: `${OUT}/2-symptom-card-${scheme}.png`, fullPage: true })

// Low confidence → asks to repeat, shows editable transcript
await page.evaluate(() => { window.__queue = [['kuch', 0.4]] })
await mic()
await page.waitForSelector('text=यही सही है')
ok(true, 'low confidence shows the edit box and does not act')

// F2 typed + undo
await type('Telmisartan 40 subah khane se pehle')
await page.waitForSelector('text=हाँ, सेव करें')
ok((await bot()).includes('चालीस, forty'), 'medicine dose read back both ways')
await page.click('button:has-text("हाँ, सेव करें")')
await page.waitForSelector('.item:has-text("Telmisartan 40 mg")')
ok(true, 'medicine saved')
await type('galat hai')
await page.waitForSelector('.item:has-text("Telmisartan")', { state: 'detached' })
ok(true, '"galat hai" undoes the last save')

// Medicine directory: unsure name → chooser → remembered next time
await page.waitForFunction(() => fetch('/medicines.tsv').then((r) => r.ok))
await type('metropol 50 subah add karo')
await page.waitForSelector('.med-picker')
ok(await page.locator('.med-picker .med-option:has(b:text-is("Metoprolol"))').count() > 0, 'misheard "metropol" opens the chooser with Metoprolol in it')
await page.screenshot({ path: `${OUT}/10-med-picker-${scheme}.png` })
await page.click('.med-picker .med-option:has(b:text-is("Metoprolol"))')
await page.waitForSelector('text=हाँ, सेव करें')
await page.click('button:has-text("हाँ, सेव करें")')
await page.waitForSelector('.item:has-text("Metoprolol 50 mg")')
await page.waitForSelector('.item:has-text("Metoprolol") >> text=metropol')
ok(true, 'chosen medicine saved, and "metropol" remembered in My medicines')
await type('metropol 25 raat add karo')
await page.waitForSelector('text=हाँ, सेव करें')
ok(await page.locator('.med-picker').count() === 0 && (await bot()).includes('Metoprolol 25 mg'), 'next time "metropol" is understood as Metoprolol with no question')
await page.click('button:has-text("नहीं")')

// My medicines: add by searching the directory
await page.click('button:has-text("मेरी दवाई जोड़ें")')
await page.fill('.med-picker input[type=search]', 'thyrono')
await page.click('.med-picker .med-option:has(b:text-is("Thyronorm"))')
await page.waitForSelector('.item:has-text("Thyronorm") >> text=Thyroxine')
ok(true, 'medicine added to My medicines from a directory search, with its ingredient')
await page.screenshot({ path: `${OUT}/11-my-medicines-${scheme}.png`, fullPage: true })

// A failed save must not say "saved", and must keep the answer
await page.click('nav.tabs button:has-text("तकलीफ़")')
await page.click('button:has-text("तकलीफ़ बताएँ")')
for (const a of ['sir dard hai', 'kal se', '4', 'nahi', 'nahi']) { await type(a); await page.waitForTimeout(1300) }
await page.waitForSelector('text=हाँ, सेव करें')
await page.evaluate(() => {
  const put = IDBObjectStore.prototype.put
  let fail = true
  IDBObjectStore.prototype.put = function (...a) { if (fail && this.name === 'symptoms') { fail = false; throw new DOMException('disk full', 'QuotaExceededError') } return put.apply(this, a) }
})
await page.click('button:has-text("हाँ, सेव करें")')
await page.waitForFunction(() => document.querySelector('.transcript .bot')?.textContent?.includes('सेव नहीं हो पाया'))
ok((await page.locator('.card:has-text("sir dard hai")').count()) === 0 && (await page.locator('.status').innerText()).includes('हाँ या नहीं'), 'failed save says so, saves nothing, and keeps the answer')
await page.click('button:has-text("हाँ, सेव करें")')
await page.waitForSelector('.card:has-text("sir dard hai")')
ok(true, 'saying yes again saves it')

// A dose the medicine isn't sold in is asked about once
await type('Metformin 5000 subah add karo')
await page.waitForSelector('button:has-text("500 mg")')
ok(!(await page.evaluate(() => window.__said.some((t) => t.includes('आपने कहा: Metformin 5000')))), 'typed answers are not said back')
ok((await bot()).includes('आपने 5000 बोला'), 'unusual dose (5000 mg Metformin) triggers the strength question')
await page.screenshot({ path: `${OUT}/12-dose-check-${scheme}.png` })
await page.click('button:has-text("500 mg") >> nth=0')
await page.waitForSelector('text=हाँ, सेव करें')
ok((await bot()).includes('Metformin 500 mg') && (await bot()).includes('पहले से आपकी दवाइयों में है'), 'chosen strength read back, with "already in your medicines" note')
await page.click('button:has-text("नहीं")')
await type('Glycomet 500 subah add karo')
await page.waitForSelector('text=हाँ, सेव करें')
ok((await bot()).includes('इसमें Metformin है, जो आप पहले से ले रहे हैं'), 'same-ingredient note for Glycomet (contains Metformin)')
await page.click('button:has-text("नहीं")')

// Backup: export, delete all, restore
await page.click('nav.tabs button:has-text("टाइमलाइन")')
const [download] = await Promise.all([page.waitForEvent('download'), page.click('button:has-text("एक्सपोर्ट")')])
const backup = await download.path()
await page.waitForSelector('text=बैकअप फ़ाइल सेव हुई?')
const before = await page.evaluate(() => new Promise((ok) => { const r = indexedDB.open('aarogyavoice'); r.onsuccess = () => { const g = r.result.transaction('profile').objectStore('profile').get('me'); g.onsuccess = () => ok(g.result?.lastBackupAt ?? null) } }))
await page.click('button:has-text("हाँ, सेव हुई")')
await page.waitForSelector('text=बैकअप नोट हो गया')
const after = await page.evaluate(() => new Promise((ok) => { const r = indexedDB.open('aarogyavoice'); r.onsuccess = () => { const g = r.result.transaction('profile').objectStore('profile').get('me'); g.onsuccess = () => ok(g.result?.lastBackupAt ?? null) } }))
ok(before === null && typeof after === 'number', 'backup counted only after "yes, the file was saved"')
await page.click('button:has-text("सब मिटाएँ")')
await page.waitForSelector('text=इस फ़ोन में कोई रिकॉर्ड नहीं')
await page.setInputFiles('input[accept="application/json,.json"]', backup)
await page.waitForSelector('text=बैकअप वापस आ गया')
await page.click('nav.tabs button:has-text("तकलीफ़")')
ok(await page.locator('.card:has-text("sir dard hai")').count() === 1, 'backup restored after delete-all (symptom cards back)')

// Text-only mode: no speech, flow still works
await page.click('nav.tabs button:has-text("टाइमलाइन")')
await page.click('button:has-text("आवाज़ जाँचें")')
await page.click('button:has-text("आवाज़ नहीं आई")')
await page.waitForSelector('text=सिर्फ़-लिखित मोड')
const saidBefore = await page.evaluate(() => window.__said.length)
await type('Meri last sugar report kab thi?')
await page.waitForFunction(() => document.querySelector('.transcript .bot')?.textContent?.includes('2026'))
ok(await page.evaluate((n) => window.__said.length === n, saidBefore), 'text-only mode: reply shown, nothing spoken')
await page.click('button:has-text("आवाज़ चालू करें")')
await page.waitForSelector('text=सिर्फ़-लिखित मोड', { state: 'detached' })
await type('Meri last sugar report kab thi?')
await page.waitForFunction((n) => window.__said.length > n, saidBefore)
ok(true, '"Turn voice on" makes conversations speak again')

// Red flag
await type('seene mein dard ho raha hai')
await page.waitForSelector('[role=alertdialog]')
await page.screenshot({ path: `${OUT}/3-redflag-${scheme}.png` })
ok(await page.evaluate(() => document.activeElement?.getAttribute('href') === 'tel:112'), 'red flag stops the flow, shows 112, and focuses the call button')
await page.click('[role=alertdialog] button')

// F3 sample report
await page.click('nav.tabs button:has-text("रिपोर्ट")')
await page.click('button:has-text("नमूना रिपोर्ट")')
await page.waitForSelector('tr.out:has-text("8.1")')
await page.waitForFunction(() => document.querySelector('.transcript .bot')?.textContent?.includes('डॉक्टर'))
ok((await bot()).includes('7.4'), 'report explained against the previous report')
ok((await bot()).includes('अपने डॉक्टर से बात करें'), 'explanation ends with "talk to your doctor"')
await page.screenshot({ path: `${OUT}/4-report-${scheme}.png`, fullPage: true })

// F4 history Q&A + summary
await type('Meri last sugar report kab thi?')
await page.waitForFunction(() => document.querySelector('.transcript .bot')?.textContent?.includes('2026'))
ok((await bot()).includes('8.1'), 'history answer names the latest sugar value and date')
await page.click('nav.tabs button:has-text("टाइमलाइन")')
await page.click('button:has-text("डॉक्टर सारांश") >> nth=-1')
await page.waitForSelector('#summary')
await page.screenshot({ path: `${OUT}/5-summary-${scheme}.png` })
await page.click('#summary button:has-text("बंद करें")')

// Reminder
await page.click('nav.tabs button:has-text("दवाइयाँ")')
await page.evaluate(() => { window.__queue = [['haan le li', 0.9]] })
await page.click('button:has-text("अभी याद दिलाएँ") >> nth=0')
await page.waitForFunction(() => window.__said.some((t) => t.includes('ले ली?')))
await page.waitForSelector('.chip.ok:has-text("सुबह ✓")')
ok((await bot()).includes('नोट कर लिया'), 'spoken reminder answered "haan le li" → dose logged as taken')
await page.evaluate(() => { window.__queue = [] })
await page.click('button:has-text("अभी याद दिलाएँ") >> nth=1')
await page.waitForSelector('dialog[open]:has-text("ले ली?")')
await page.waitForTimeout(1500) // silence: the reminder must stay open for a slow tap
await page.waitForSelector('dialog[open]:has-text("बटन दबाइए")')
ok(await page.evaluate(() => document.activeElement?.textContent?.includes('हाँ, ले ली')), 'after silence the reminder stays open ("tap a button"), with focus on "Yes, taken"')
await page.screenshot({ path: `${OUT}/6-reminder-${scheme}.png` }).catch(() => {})
await page.click('dialog[open] button:has-text("बाद में")')
await page.waitForSelector('dialog[open]', { state: 'detached' })
await page.screenshot({ path: `${OUT}/7-home-${scheme}.png`, fullPage: true })

// New user, set up by voice; weight misheard twice → typed instead
await page.click('button:has-text("बदलें")')
await page.evaluate(() => { window.__queue = [['mera naam Bhavik hai', 0.9], ['22', 0.9], ['5 feet 8 inch', 0.9], ['kuch', 0.4], ['kuch', 0.4]] })
await page.click('button:has-text("मैं नया यूज़र हूँ")')
await page.waitForSelector('text=कृपया नीचे लिखकर जवाब दीजिए।')
ok(true, 'after two unclear answers it asks to type instead')
await page.screenshot({ path: `${OUT}/8-new-user-${scheme}.png` })
await page.evaluate(() => { window.__queue = [['nahi', 0.9], ['Metformin 500 subah', 0.9], ['haan', 0.9]] })
await page.fill('input[aria-label="वज़न (kg) लिखिए…"]', '68')
await page.click('button:has-text("आगे")')
await page.waitForSelector('button:has-text("Bhavik · बदलें")')
ok(true, 'new profile created after "haan" on the read-back')
await page.click('nav.tabs button:has-text("दवाइयाँ")')
await page.waitForSelector('.item:has-text("Metformin 500 mg")')
ok(true, 'medicines said during setup were added')
ok(!(await page.locator('text=Telmisartan').count()) && !(await page.locator('text=Amlodipine').count()), 'new profile does not see the demo records')

// Medicines question: speak or type, no photo option
await page.click('button:has-text("तकलीफ़ बताएँ")')
for (const a of ['sir dard hai', 'kal se', '5', 'nahi']) { await type(a); await page.waitForTimeout(150) }
await page.waitForSelector('button:has-text("लिखें")')
ok(await page.locator('button:has-text("बोलें")').count() === 1 && await page.locator('text=फ़ोटो').count() === 0 && await page.locator('input[type=file][accept^="image"]').count() === 0, 'medicines question offers type and speak, no photo')
await type('Crocin')
await page.click('button:has-text("हाँ, सेव करें")')
await page.waitForSelector('.card:has-text("Crocin")')
ok(true, 'typed medicines answer saved on the doctor card')

// A Hindi voice that never plays: the app must fall back and still speak the whole line
await page.evaluate(() => { window.__brokenHindi = true; window.__said = [] })
await page.click('nav.tabs button:has-text("टाइमलाइन")')
await page.click('button:has-text("आवाज़ जाँचें")')
await page.waitForSelector('text=बैकअप आवाज़', { timeout: 15000 })
ok(await page.evaluate(() => window.__said.includes('yah avaz ki janch hai.')), 'silent Hindi voice → whole line spoken by the backup voice')

// A spoken emergency is not echoed: the warning comes at once
await page.evaluate(() => { window.__queue = [['saans nahi aa rahi', 0.9]] })
await mic()
await page.waitForSelector('[role=alertdialog]')
ok(!(await page.evaluate(() => window.__said.some((t) => t.includes('आपने कहा: saans')))), 'spoken red flag goes straight to the warning, no echo')
await page.click('[role=alertdialog] button')

// Voice self-test page
const vt = await context.newPage()
await vt.addInitScript(stub)
await vt.goto(URL + '/?voicetest')
await vt.click('button:has-text("आवाज़ टेस्ट शुरू करें")')
await vt.waitForSelector('text=Did you hear all 6 in full?')
ok(await vt.locator('tbody tr').count() === 6, 'voice test speaks 6 lines and lists each result')
await vt.screenshot({ path: `${OUT}/13-voicetest-${scheme}.png`, fullPage: true })
await vt.click('button:has-text("हाँ, सब")')
await vt.waitForSelector('text=Report sent ✓')
ok(true, 'voice test report sent to the local server')
await vt.close()

ok(errors.length === 0, 'no page errors ' + errors.join(' | '))

// Offline: after one visit, the app and the medicine directory work without a network
await page.evaluate(() => navigator.serviceWorker.ready)
await context.setOffline(true)
await page.reload()
await page.waitForSelector('text=AarogyaVoice कौन इस्तेमाल कर रहा है?')
await page.click('button:has-text("मेरी प्रोफ़ाइल पहले से है")')
await page.click('button:has-text("Sharma ji")')
await page.click('nav.tabs button:has-text("दवाइयाँ")')
await page.click('button:has-text("मेरी दवाई जोड़ें")')
await page.waitForFunction(() => /1,7\d,\d{3}/.test(document.querySelector('.med-picker input')?.getAttribute('placeholder') ?? ''))
await page.fill('.med-picker input[type=search]', 'janume')
await page.waitForSelector('.med-picker .med-option:has(b:text-is("Janumet"))')
ok(true, 'offline: app opens and the full medicine directory is searchable')
await context.setOffline(false)

// Crash guard: a broken record shows a calm recovery screen instead of a blank page
await page.evaluate(() => new Promise((ok) => {
  const r = indexedDB.open('aarogyavoice')
  r.onsuccess = () => { const tx = r.result.transaction('symptoms', 'readwrite'); tx.objectStore('symptoms').put({ id: 'broken', createdAt: Date.now(), complaint: { not: 'text' } }); tx.oncomplete = ok }
}))
await page.click('button:has-text("बदलें")')
await page.click('button:has-text("मेरी प्रोफ़ाइल पहले से है")')
await page.click('button:has-text("Sharma ji")')
await page.waitForSelector('[role=alert]:has-text("आपके रिकॉर्ड सुरक्षित हैं")')
ok(true, 'a crash shows the recovery screen')
await browser.close()
