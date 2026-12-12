import { describe, expect, it } from 'vitest'
import { bothWays, firstNumber, flag, isRedFlag, lowConfidence, translit } from './guards'
import { matchMedicine } from './meddir'
import { parseRules, type Ctx } from './rules'
import { step, type Flow } from './turn'
import { parseRows, explain } from './reports'
import { dueNow, reminderReply } from './reminders'
import { answer, summary } from './vault'
import { demoData } from '../data/demo'
import type { Data } from './db'

const ctx: Ctx = { myMeds: [] }

describe('guards', () => {
  it('fuzzy-matches misheard medicine names', () => {
    expect(matchMedicine('metformeen')).toEqual(['Metformin'])
    expect(matchMedicine(translit('मेटफॉर्मिन'))).toEqual(['Metformin'])
    expect(matchMedicine('metropol')).toContain('Metoprolol')
  })
  it('reads numbers back both ways', () => {
    expect(bothWays(500)).toBe('पाँच सौ, five hundred')
    expect(bothWays(5)).toBe('पाँच, five')
    expect(bothWays(850)).toBe('आठ सौ पचास, eight hundred fifty')
  })
  it('catches red flags in Hindi, Hinglish and English', () => {
    expect(isRedFlag('seene mein dard ho raha hai')).toBe(true)
    expect(isRedFlag('सीने में दर्द है')).toBe(true)
    expect(isRedFlag('I have chest pain')).toBe(true)
    expect(isRedFlag('saans lene mein dikkat')).toBe(true)
    expect(isRedFlag('pet mein dard hai')).toBe(false)
  })
  it('transliterates Devanagari for matching', () => {
    expect(translit('पेट में दर्द है')).toBe('pet men dard hai')
    expect(translit('हाँ')).toBe('han')
    expect(translit('आवाज़ तकलीफ़')).toBe('avaz takalif')
  })
  it('parses spoken numbers and flags ranges', () => {
    expect(firstNumber('paanch sau')).toBe(500)
    expect(firstNumber('saat')).toBe(7)
    expect(firstNumber('Metformin 500')).toBe(500)
    expect(flag(8.1, 4, 5.6)).toBe('high')
    expect(flag(5, 4, 5.6)).toBe('normal')
    expect(lowConfidence(0.5)).toBe(true)
    expect(lowConfidence(0)).toBe(false)
    expect(lowConfidence(0.9)).toBe(false)
  })
})

describe('rules + state machine', () => {
  it('runs the full symptom flow and saves only after "haan"', () => {
    let p = parseRules('pet mein dard hai', ctx)
    expect(p.intent).toBe('symptom')
    let s = step(null, p, 'hi')
    expect(s.mode).toBe('CLARIFYING')
    expect(s.flow?.ask).toBe('since')
    const answers = ['do din se', 'saat', 'ulti bhi', 'nahi']
    for (const a of answers) {
      const f = s.flow as Flow
      s = step(f, parseRules(a, { ...ctx, intent: f.intent, ask: f.ask }), 'hi')
    }
    expect(s.mode).toBe('CONFIRMING')
    expect(s.flow?.slots).toMatchObject({ complaint: 'pet mein dard hai', since: 'do din se', severity: 7, other: 'ulti bhi', meds: 'None' })
    expect(s.action).toBeUndefined()
    s = step(s.flow, parseRules('haan', { ...ctx, confirming: true }), 'hi')
    expect(s.mode).toBe('SAVED')
    expect(s.action?.type).toBe('save')
  })

  it('understands a full medicine sentence and reads the dose back', () => {
    const p = parseRules('Metformin 500 add karo, subah aur raat khane ke baad', ctx)
    expect(p.intent).toBe('medicine')
    expect(p.slots).toMatchObject({ name: 'Metformin', dose: 500, times: ['morning', 'night'], food: 'after' })
    const s = step(null, p, 'hi')
    expect(s.mode).toBe('CONFIRMING')
    expect(s.say).toContain('पाँच सौ, five hundred')
  })

  it('asks "A ya B?" when the medicine name is ambiguous, and cancels on "nahi"', () => {
    let s = step(null, { intent: 'medicine', language: 'hi', red_flag: false, slots: { nameOptions: ['Metformin', 'Metoprolol'], dose: 50, times: ['morning'] } }, 'hi')
    expect(s.flow?.ask).toBe('name')
    expect(s.say).toBe('कौन सी दवाई: Metformin या Metoprolol? या नीचे की सूची से चुनिए।')
    const f = s.flow!
    s = step(f, parseRules('dusri wali', { ...ctx, intent: f.intent, ask: f.ask, options: f.options }), 'hi')
    expect(s.mode).toBe('CONFIRMING')
    expect(s.flow?.slots.name).toBe('Metoprolol')
    const no = step(s.flow, parseRules('nahi galat hai', { ...ctx, confirming: true }), 'hi')
    expect(no.mode).toBe('IDLE')
    expect(no.action).toBeUndefined()
  })

  it('routes history, report, undo and red flags', () => {
    expect(parseRules('Meri last sugar report kab thi?', ctx)).toMatchObject({ intent: 'history', slots: { topic: 'sugar' } })
    expect(parseRules('मेरी लास्ट शुगर रिपोर्ट कब थी', ctx)).toMatchObject({ intent: 'history', slots: { topic: 'sugar' } })
    expect(parseRules('report samjhao', ctx).intent).toBe('report')
    expect(parseRules('मेरी दवाइयाँ कौन सी हैं', ctx)).toMatchObject({ intent: 'history', slots: { topic: 'medicine' } })
    expect(parseRules('undo', ctx).intent).toBe('undo')
    expect(step(null, parseRules('seene mein dard hai', ctx), 'hi').mode).toBe('RED_FLAG')
    expect(step(null, parseRules('blah blah', ctx), 'en').mode).toBe('IDLE')
  })
})

describe('reports', () => {
  it('parses rows with the report\'s own ranges and explains against the previous report', () => {
    const rows = parseRows(['Patient: Sharma ji  Age 64', 'HbA1c 8.1 % 4.0 - 5.6', 'Fasting Glucose 156 mg/dL 70-100', 'Creatinine 1.1 mg/dL 0.7 - 1.3', 'LDL Cholesterol 124 mg/dL < 100'])
    expect(rows).toHaveLength(4)
    expect(rows[0]).toMatchObject({ name: 'HbA1c', value: 8.1, unit: '%', lo: 4, hi: 5.6 })
    expect(rows[3]).toMatchObject({ name: 'LDL Cholesterol', hi: 100 })
    const cur = rows.map((r, i) => ({ ...r, id: `${i}`, createdAt: 0, reportId: 'x' }))
    const prev = [{ id: 'p', createdAt: 0, reportId: 'y', name: 'HbA1c', value: 7.4, unit: '%', lo: 4, hi: 5.6 }]
    const text = explain(cur, prev, 'en')
    expect(text).toContain('HbA1c is 8.1 %')
    expect(text).toContain('up from 7.4')
    expect(text).not.toContain('Creatinine')
    expect(text.endsWith('Please talk to your doctor about this.')).toBe(true)
  })
})

describe('vault + reminders', () => {
  const seed = demoData()
  const data = { ...seed, profile: seed.profile[0] } as unknown as Data
  it('answers the last sugar report with its date and source', () => {
    const a = answer('sugar', data, 'en')
    expect(a.ref).toBe('demo-report-2')
    expect(a.say).toContain('HbA1c 7.4 %')
  })
  it('builds the doctor summary', () => {
    const s = summary(data)
    expect(s.medicines).toHaveLength(2)
    expect(s.missed).toHaveLength(1)
    expect(s.labs.find((v) => v.name === 'HbA1c')).toMatchObject({ value: 7.4, prev: 7.9, flag: 'high' })
  })
  it('finds due doses and understands replies', () => {
    const at9 = new Date(); at9.setHours(9, 0, 0, 0)
    const due = dueNow(data.medicines, [], at9, {})
    expect(due.map((d) => d.med.name)).toEqual(['Metformin', 'Amlodipine'])
    expect(dueNow(data.medicines, [], at9, { [due[0].key]: { attempts: 1, snoozeUntil: at9.getTime() + 1 } })).toHaveLength(1)
    expect(reminderReply('haan le li')).toBe('taken')
    expect(reminderReply('baad mein')).toBe('snooze')
    expect(reminderReply('हाँ')).toBe('taken')
  })
})

import { prepareSpeech } from './speech'
import { medsFromText, parseField } from './profile'

describe('speech output (the "question mark" bug)', () => {
  const hi = { lang: 'hi-IN', name: 'Lekha' }, en = { lang: 'en-IN', name: 'Rishi' }, us = { lang: 'en-US', name: 'Samantha' }
  it('uses a Hindi voice for Hindi text when one exists', () => {
    expect(prepareSpeech('यह कब से हो रहा है?', 'hi', [us, hi])).toMatchObject({ voice: hi, lang: 'hi-IN', text: 'यह कब से हो रहा है?' })
  })
  it('reads the whole line in Latin letters when no Hindi voice is installed', () => {
    const p = prepareSpeech('यह कब से हो रहा है?', 'hi', [us, en])
    expect(p.voice).toBe(en)
    expect(p.text).toBe('yah kab se ho raha hai?')
  })
  it('still speaks with no voices loaded at all', () => {
    expect(prepareSpeech('दवाई ली?', 'hi', []).text).toBe('davai li?')
  })
  it('never picks an online voice that can fail silently', () => {
    const online = { lang: 'hi-IN', name: 'Google हिन्दी', localService: false }
    const p = prepareSpeech('दवाई ली?', 'hi', [online, { ...us, localService: true }])
    expect(p.voice?.name).toBe('Samantha')
    expect(p.text).toBe('davai li?')
  })
  it('uses an English voice in English mode', () => {
    expect(prepareSpeech('Which medicine?', 'en', [hi, us, en]).voice).toBe(en)
  })
})

describe('new-user profile answers', () => {
  it('cleans names', () => {
    expect(parseField('name', 'mera naam bhavik hai')).toBe('Bhavik')
    expect(parseField('name', 'मेरा नाम भाविक है')).toBe('भाविक')
    expect(parseField('name', 'My name is Priya Sharma.')).toBe('Priya Sharma')
    expect(parseField('name', '123')).toBeNull()
  })
  it('checks age, height and weight', () => {
    expect(parseField('age', 'meri umar 64 saal hai')).toBe('64')
    expect(parseField('age', 'abc')).toBeNull()
    expect(parseField('age', '400')).toBeNull()
    expect(parseField('height', '5 feet 6 inch')).toBe('168')
    expect(parseField('height', 'paanch fut chhah inch')).toBe('168')
    expect(parseField('height', '172 cm')).toBe('172')
    expect(parseField('weight', '70 kilo')).toBe('70')
    expect(parseField('weight', 'pata nahi')).toBeNull()
  })
  it('understands "none" and medicine lists', () => {
    expect(parseField('conditions', 'nahi')).toBe('None')
    expect(parseField('conditions', 'sugar aur BP')).toBe('sugar aur BP')
    expect(medsFromText('Metformin 500 subah aur Amlodipine 5')).toEqual([
      { name: 'Metformin', dose: 500, times: ['morning'], food: undefined },
      { name: 'Amlodipine', dose: 5, times: [], food: undefined },
    ])
    expect(medsFromText('None')).toEqual([])
  })
})

import { readFileSync } from 'node:fs'
import { findMedicine, loadDirectory, searchDirectory, setLearned } from './meddir'
import { extractMedicine } from './rules'

describe('medicine directory (real data, public/medicines.tsv)', () => {
  const n = loadDirectory(readFileSync('public/medicines.tsv', 'utf8'))
  it('loads ~178,000 names', () => expect(n).toBeGreaterThan(170000))
  it('recognises brands, generics and Indian pronunciations', () => {
    expect(findMedicine('metformeen').sure?.name).toBe('Metformin')
    expect(findMedicine(translit('मेटफॉर्मिन')).sure?.name).toBe('Metformin')
    expect(findMedicine('tironorm').sure).toMatchObject({ name: 'Thyronorm', generic: 'Thyroxine' })
    expect(findMedicine('parasitamol').sure?.name).toBe('Paracetamol')
    expect(findMedicine('glycomet').sure).toMatchObject({ name: 'Glycomet', generic: 'Metformin' })
  })
  it('asks to choose when unsure, with the likely medicine in the list', () => {
    const m = findMedicine('metropol')
    expect(m.sure).toBeUndefined()
    expect(m.options.map((o) => o.name)).toContain('Metoprolol')
    expect(findMedicine('glaikomet').options[0].name).toBe('Glycomet')
  })
  it('never turns everyday words into medicines', () => {
    for (const w of ['subah', 'hello', 'khane', 'raat', 'sugar', 'karo']) expect(findMedicine(w).sure).toBeUndefined()
    expect(extractMedicine('subah aur raat khane ke baad', [])).not.toHaveProperty('name')
  })
  it('reads two-word brands and sentences', () => {
    expect(extractMedicine('Glycomet GP 1 subah', [])).toMatchObject({ name: 'Glycomet-GP', dose: 1, times: ['morning'] })
    expect(extractMedicine('mujhe Telma 40 raat ko leni hai', [])).toMatchObject({ name: 'Telma', dose: 40, times: ['night'] })
  })
  it('prefers the person\'s own medicines and remembers how they say them', () => {
    setLearned([{ name: 'Metolar', aliases: ['metropol'] }])
    expect(findMedicine('metropol').sure?.name).toBe('Metolar')
    expect(findMedicine('metolar xl').sure?.name).toBe('Metolar')
    setLearned([])
  })
  it('searches the directory as you type', () => {
    expect(searchDirectory('glycom').map((m) => m.name)).toEqual(expect.arrayContaining(['Glycomet', 'Glycomet-GP']))
  })
})

import { usualStrengths } from './meddir'
import { advance, sameIngredientNote } from './turn'
import { pickBestHearing } from './rules'
import { parseBackup } from './db'

describe('robustness', () => {
  it('knows usual strengths, for generics and brands', () => {
    expect(usualStrengths('Metformin')).toEqual(expect.arrayContaining([250, 500, 850, 1000]))
    expect(usualStrengths('Glycomet')).toEqual(expect.arrayContaining([500, 850, 1000])) // brand + its ingredient
    expect(usualStrengths('Telma')).toEqual(expect.arrayContaining([20, 40, 80]))
    expect(usualStrengths('Nothing-like-this')).toEqual([])
  })
  it('asks once when the dose is not a usual strength', () => {
    const f = { intent: 'medicine' as const, slots: { name: 'Metformin', dose: 50, times: ['morning'] } }
    const s = advance(f, 'hi')
    expect(s.flow?.ask).toBe('dose')
    expect(s.flow?.options).toEqual(['250', '500', '850', '1000'])
    expect(s.say).toContain('आपने 50 बोला')
    expect(advance({ ...f, slots: { ...f.slots, dose: 500 } }, 'hi').mode).toBe('CONFIRMING')
    expect(advance(s.flow!, 'hi').mode).toBe('CONFIRMING') // asked once; keeping 50 is allowed
  })
  it('points out a repeated ingredient from the person\'s own list', () => {
    expect(sameIngredientNote('Glycomet', ['Amlodipine', 'Metformin'], 'en')).toContain('Metformin, which you already take')
    expect(sameIngredientNote('Glycomet-GP', ['Glycomet'], 'en')).toContain('which is also in Glycomet')
    expect(sameIngredientNote('Telma', ['Metformin'], 'en')).toBe('')
  })
  it('picks the most sensible of the speech engine\'s guesses', () => {
    const ctx = { myMeds: [] }
    expect(pickBestHearing(['met for men 500 subah', 'metformin 500 subah'], ctx)).toBe('metformin 500 subah')
    expect(pickBestHearing(['seen me dard', 'seene mein dard'], ctx)).toBe('seene mein dard')
    expect(pickBestHearing(['blah', 'haan'], { myMeds: [], confirming: true })).toBe('haan')
  })
  it('checks a backup file before restoring it', () => {
    expect(() => parseBackup('not json')).toThrow()
    expect(() => parseBackup(JSON.stringify({ app: 'Other' }))).toThrow()
    expect(() => parseBackup(JSON.stringify({ app: 'AarogyaVoice', symptoms: [{ no: 'id' }] }))).toThrow()
    expect(() => parseBackup(JSON.stringify({ app: 'AarogyaVoice', medicines: [{ id: 'x' }] }))).toThrow() // would crash the Medicines tab
    expect(() => parseBackup(JSON.stringify({ app: 'AarogyaVoice', profile: [{ id: 'me', name: 'A', age: 60, conditions: 'x' }] }))).toThrow()
    const symptom = { id: 's1', createdAt: 1, complaint: 'dard', since: 'kal', severity: 5, other: 'None', meds: 'None', medsPhoto: { dataUrl: 'data:image/png;base64,iVBORw0KGgo=' } }
    const ok = parseBackup(JSON.stringify({ app: 'AarogyaVoice', medicines: [{ id: 'm1', createdAt: 1, name: 'Metformin', dose: 500, times: ['morning'], extra: 1 }], symptoms: [symptom], events: [{ id: 'e1', restore: [] }] }))
    expect(ok.events).toEqual([])
    expect(ok.medicines[0].name).toBe('Metformin')
    expect(ok.symptoms[0].medsPhoto).toBeInstanceOf(Blob)
    expect(ok.labReports).toEqual([])
  })
})

import { echo, READ_PAUSE_MS } from './speech'

describe('saying answers back', () => {
  it('keeps the answer on screen at least READ_PAUSE_MS, even with no speech engine', async () => {
    const t0 = Date.now()
    await echo('do din se', 'hi')
    expect(Date.now() - t0).toBeGreaterThanOrEqual(READ_PAUSE_MS - 5)
  })
})
