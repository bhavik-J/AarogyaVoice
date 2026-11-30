// Renders deck/pitch.html to deck/AarogyaVoice-pitch.pdf (text stays selectable for judges).
const { chromium } = require('playwright')
;(async () => {
  const b = await chromium.launch()
  const p = await b.newPage()
  await p.goto('file://' + require('path').resolve('deck/pitch.html'), { waitUntil: 'networkidle' })
  await p.pdf({ path: 'deck/AarogyaVoice-pitch.pdf', width: '1280px', height: '720px', printBackground: true })
  await b.close()
  console.log('wrote deck/AarogyaVoice-pitch.pdf')
})()
