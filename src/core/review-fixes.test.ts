// Regression tests for the issues found in the December code review.
import { describe, expect, it } from 'vitest'
import { firstNumber, isRedFlag } from './guards'
import { extractMedicine, parseRules } from './rules'
import { reminderReply } from './reminders'

describe('review fixes', () => {
  it('catches emergency phrasings speech engines produce', () => {
    for (const t of ['छाती मे दर्द', 'सीने मे दर्द', 'chhati me dard', 'sans lene mein dikkat', 'दिल का दौरा पड़ा', 'seene me dard hai', 'लकवा मार गया', "I can't breathe"]) {
      expect(isRedFlag(t), t).toBe(true)
    }
    for (const t of ['pet mein dard hai', 'sir dard', 'saans ki dawai lena hai subah']) expect(isRedFlag(t), t).toBe(false)
  })
  it('reads spoken amounts', () => {
    expect(firstNumber('ek hazaar')).toBe(1000)
    expect(firstNumber('do sau')).toBe(200)
    expect(firstNumber('dhai sau')).toBe(250)
    expect(firstNumber('aath sau pachaas')).toBe(850)
    expect(firstNumber('pachaas')).toBe(50)
    expect(firstNumber('ek hazaar do sau')).toBe(1200)
  })
  it('a strength said as an amount is not an ordinal', () => {
    const ctx = { myMeds: [], intent: 'medicine' as const, ask: 'dose', options: ['250', '500', '850', '1000'] }
    expect(parseRules('ek hazaar', ctx).slots.dose).toBe(1000)
    expect(parseRules('do sau', ctx).slots.dose).toBe(200)
    expect(parseRules('dusri wali', ctx).slots.dose).toBe(500)
    expect(parseRules('pehli', ctx).slots.dose).toBe(250)
  })
  it('severity ignores the scale', () => {
    const ctx = { myMeds: [], intent: 'symptom' as const, ask: 'severity' }
    expect(parseRules('das mein se saat', ctx).slots.severity).toBe(7)
    expect(parseRules('7 out of 10', ctx).slots.severity).toBe(7)
  })
  it('"...na" at the end of a yes is still yes', () => {
    for (const t of ['theek hai na', 'haan sahi hai na', 'ha save kar do na']) expect(parseRules(t, { myMeds: [], confirming: true }).intent, t).toBe('confirm')
    expect(parseRules('na', { myMeds: [], confirming: true }).intent).toBe('deny')
  })
  it('"yes, after food" is taken, not snoozed', () => {
    expect(reminderReply('haan le li, khane ke baad')).toBe('taken')
    expect(reminderReply('baad mein')).toBe('snooze')
  })
  it('the dose is not a count of tablets', () => {
    expect(extractMedicine('2 goli Metformin 500 subah', []).dose).toBe(500)
    expect(extractMedicine('Telma raat ko do baar', []).dose).toBeUndefined()
    expect(extractMedicine('Metformin paanch sau subah', []).dose).toBe(500)
  })
})

import { restate } from './turn'

describe('says back what it understood, in other words (implicit confirmation)', () => {
  const sym = (ask: string) => ({ intent: 'symptom' as const, slots: {}, ask })
  const heard = (slots: Record<string, unknown>, intent = 'symptom') => ({ intent: intent as any, language: 'hi' as const, slots, red_flag: false })
  it('rephrases each kind of answer', () => {
    expect(restate(null, heard({ complaint: 'mujhe pet mein dard hai' }), 'hi')).toBe('समझ गई, आपको pet mein dard है।')
    expect(restate(sym('since'), heard({ since: 'do din se' }), 'hi')).toBe('ठीक है, तो यह do din se हो रहा है।')
    expect(restate(sym('severity'), heard({ severity: 7 }), 'hi')).toBe('समझ गई, तकलीफ़ दस में से 7 (सात)।')
    expect(restate(sym('other'), heard({ other: 'None' }), 'hi')).toBe('अच्छा, और कोई तकलीफ़ नहीं।')
    expect(restate(sym('meds'), heard({ meds: 'Crocin' }), 'en')).toBe('Okay, you took Crocin.')
    expect(restate({ intent: 'medicine', slots: {}, ask: 'dose' }, heard({ dose: 500 }, 'medicine'), 'hi')).toBe('समझ गई, 500 mg (पाँच सौ, five hundred)।')
  })
  it('says nothing back when it did not understand, for yes/no, or for an emergency', () => {
    expect(restate(sym('severity'), heard({}), 'hi')).toBe('') // the question is just asked again
    expect(restate({ ...sym('since'), confirming: true }, heard({}, 'confirm'), 'hi')).toBe('')
    expect(restate(null, { ...heard({ complaint: 'seene mein dard' }), red_flag: true }, 'hi')).toBe('')
  })
})
