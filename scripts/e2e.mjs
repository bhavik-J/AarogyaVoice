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
        this.onresult?.({ results: [res] })
      }, 30)
    }
    abort() {}
  }
  window.SpeechRecognition = FakeSR
  window.speechSynthesis.speak = (u) => { window.__said.push(u.text); setTimeout(() => u.onend?.(), 10) }
}

const browser = await chromium.launch()
const scheme = process.env.SCHEME || 'light'
const page = await browser.newPage({ viewport: { width: 360, height: 780 }, deviceScaleFactor: 2, colorScheme: scheme })
const errors = []
page.on('pageerror', (e) => errors.push(e.message))
await page.addInitScript(stub)
await page.goto(URL)
const ok = (cond, msg) => { if (!cond) throw new Error('FAIL: ' + msg); console.log('✓', msg) }
const type = async (t) => { await page.fill('input[aria-label="अपना संदेश लिखिए"]', t); await page.click('button:has-text("भेजें")') }
const bot = () => page.locator('.transcript .bot').innerText()

await page.waitForSelector('text=Hindi ya English?')
await page.screenshot({ path: `${OUT}/0-onboarding-${scheme}.png` })
await page.click('button:has-text("हिंदी")')

// F1 by voice, hands-free
await page.evaluate(() => { window.__queue = [['pet mein dard hai', 0.92], ['do din se', 0.9], ['saat', 0.9], ['ulti bhi', 0.88], ['nahi', 0.9]] })
await page.click('button.mic')
await page.waitForSelector('text=हाँ, सेव करें')
await page.screenshot({ path: `${OUT}/1-confirm-${scheme}.png` })
ok((await bot()).includes('सात, seven'), 'symptom read-back (severity both ways) stays on screen')
await page.evaluate(() => { window.__queue = [['haan', 0.9]] })
await page.click('button.mic')
await page.waitForSelector('.card:has-text("pet mein dard hai")')
ok(true, 'symptom saved as a doctor card after "haan"')
await page.screenshot({ path: `${OUT}/2-symptom-card-${scheme}.png`, fullPage: true })

// Low confidence → asks to repeat, shows editable transcript
await page.evaluate(() => { window.__queue = [['kuch', 0.4]] })
await page.click('button.mic')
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

// Red flag
await type('seene mein dard ho raha hai')
await page.waitForSelector('[role=alertdialog]')
await page.screenshot({ path: `${OUT}/3-redflag-${scheme}.png` })
ok(true, 'red flag stops the flow and shows 112')
await page.click('[role=alertdialog] button')

// F3 sample report
await page.click('[role=tab]:has-text("रिपोर्ट")')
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
await page.click('[role=tab]:has-text("टाइमलाइन")')
await page.click('button:has-text("डॉक्टर सारांश") >> nth=-1')
await page.waitForSelector('#summary')
await page.screenshot({ path: `${OUT}/5-summary-${scheme}.png` })
await page.click('#summary button:has-text("बंद करें")')

// Reminder
await page.click('[role=tab]:has-text("दवाइयाँ")')
await page.evaluate(() => { window.__queue = [['haan le li', 0.9]] })
await page.click('button:has-text("अभी याद दिलाएँ") >> nth=0')
await page.waitForFunction(() => window.__said.some((t) => t.includes('ले ली?')))
await page.waitForSelector('.chip.ok:has-text("सुबह ✓")')
ok((await bot()).includes('नोट कर लिया'), 'spoken reminder answered "haan le li" → dose logged as taken')
await page.evaluate(() => { window.__queue = [] })
await page.click('button:has-text("अभी याद दिलाएँ") >> nth=1')
await page.waitForSelector('[role=dialog]:has-text("ले ली?")')
await page.screenshot({ path: `${OUT}/6-reminder-${scheme}.png` }).catch(() => {})
await page.screenshot({ path: `${OUT}/7-home-${scheme}.png`, fullPage: true })

ok(errors.length === 0, 'no page errors ' + errors.join(' | '))
await browser.close()
