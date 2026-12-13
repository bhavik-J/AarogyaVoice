import { describe, expect, it } from 'vitest'
import { conditionsFrom, conditionsIn, diseaseCount, findConditions, nameConditions } from './diseases'
import { parseField } from './profile'
import { parseRules } from './rules'
import { restate, step } from './turn'

const names = (t: string) => findConditions(t).found.map((d) => d.name)

describe('disease directory', () => {
  it('has the common conditions', () => {
    expect(diseaseCount()).toBeGreaterThan(100)
  })

  it('maps everyday words to the condition', () => {
    expect(names('sugar')).toEqual(['Diabetes'])
    expect(names('BP')).toEqual(['High blood pressure'])
    expect(names('piliya')).toEqual(['Jaundice'])
    expect(names('dama')).toEqual(['Asthma'])
    expect(names('tibi')).toEqual(['Tuberculosis'])
    expect(names('bawasir')).toEqual(['Piles'])
    expect(names('khoon ki kami')).toEqual(['Anaemia'])
    expect(names('kala motia')).toEqual(['Glaucoma'])
    expect(names('motiyabind')).toEqual(['Cataract'])
    expect(names('mirgi')).toEqual(['Epilepsy'])
  })

  it('understands Hindi script as speech engines write it', () => {
    expect(names('मुझे शुगर और बीपी है')).toEqual(['Diabetes', 'High blood pressure'])
    expect(names('थायराइड')).toEqual(['Thyroid disorder'])
    expect(names('मुझे दमा है')).toEqual(['Asthma'])
    expect(names('मुझे डायबिटीज है')).toEqual(['Diabetes'])
  })

  it('matches close pronunciations and mishearings', () => {
    expect(names('diabities')).toEqual(['Diabetes'])
    expect(names('thairoyd')).toEqual(['Thyroid disorder'])
    expect(names('kolestrole')).toEqual(['High cholesterol'])
    expect(names('arthraitis')).toEqual(['Arthritis'])
    expect(names('hypertenshun')).toEqual(['High blood pressure'])
    expect(names('ashthma')).toEqual(['Asthma'])
  })

  it('the longer, more specific name wins', () => {
    expect(names('low BP')).toEqual(['Low blood pressure'])
    expect(names('low sugar')).toEqual(['Low blood sugar (hypoglycaemia)'])
    expect(names('type 2 diabetes')).toEqual(['Type 2 Diabetes'])
    expect(names('type two diabetes')).toEqual(['Type 2 Diabetes'])
    expect(names('thyroid kam hai')).toEqual(['Hypothyroidism'])
    expect(names('gall stone')).toEqual(['Gallstones'])
  })

  it('drops the filler around a condition', () => {
    expect(conditionsFrom('mujhe sugar hai aur thoda BP bhi hai')).toBe('Diabetes, High blood pressure')
    expect(conditionsFrom('doctor ne bataya ki thyroid ki bimari hai')).toBe('Thyroid disorder')
    expect(conditionsFrom('I have diabetes and high blood pressure')).toBe('Diabetes, High blood pressure')
    expect(conditionsFrom('umm haan ji, sugar ki dawai chal rahi hai')).toBe('Diabetes')
    expect(conditionsFrom('Sugar, BP, cholesterol.')).toBe('Diabetes, High blood pressure, High cholesterol')
  })

  it('leaves out what the person says they do not have', () => {
    expect(conditionsFrom('sugar hai, BP nahi')).toBe('Diabetes')
    expect(conditionsFrom('BP hai par sugar nahi hai')).toBe('High blood pressure')
    expect(conditionsFrom('sugar nahi hai')).toBe('None')
    expect(conditionsFrom('no diabetes, only asthma')).toBe('Asthma')
  })

  it('reads small words inside a name, and a "low" said after it', () => {
    expect(names('heart ka problem hai')).toEqual(['Heart disease'])
    expect(names('mere ghutno mein dard rehta hai')).toEqual(['Osteoarthritis'])
    expect(names('BP thoda low rehta hai')).toEqual(['Low blood pressure'])
    expect(names('sugar thodi kam ho jati hai')).toEqual(['Low blood sugar (hypoglycaemia)'])
  })

  it('a family member\'s condition is not saved as the person\'s own', () => {
    expect(conditionsFrom('mere papa ko sugar hai')).toBeNull()
    expect(conditionsFrom('mujhe BP hai aur meri mummy ko sugar')).toBe('High blood pressure')
    expect(findConditions('mere papa ko sugar hai').family.map((d) => d.name)).toEqual(['Diabetes'])
  })

  it('keeps a condition it does not know, without the filler', () => {
    expect(conditionsFrom('mujhe sarcoidosis hai')).toBe('Sarcoidosis')
    expect(conditionsFrom('sugar aur sarcoidosis')).toBe('Diabetes, Sarcoidosis')
  })

  it('does not turn ordinary words into diseases', () => {
    expect(findConditions('mujhe kuch nahi hai').found).toEqual([])
    expect(findConditions('haan ji theek hoon').found).toEqual([])
    expect(names('main roz walk karta hoon')).toEqual([])
    expect(conditionsFrom('hmm haan')).toBeNull()
    expect(conditionsFrom('theek hoon')).toBeNull()
    expect(names('dibitis')).toEqual(['Diabetes'])
    expect(names('thyriod')).toEqual(['Thyroid disorder'])
    expect(names('dil ki dhadkan tez rehti hai')).toEqual([])
    expect(names('mujhe asthma hai, aur bachpan se allergy bhi')).toEqual(['Asthma', 'Allergy'])
    expect(names('hum sugar free chai peete hain')).toEqual([])
    expect(names('heart mein stent pada hai')).toEqual(['Coronary artery disease'])
  })
})

describe('profile setup uses the directory', () => {
  it('saves clean condition names', () => {
    expect(parseField('conditions', 'mujhe sugar aur BP hai')).toBe('Diabetes, High blood pressure')
    expect(parseField('conditions', 'nahi')).toBe('None')
    expect(parseField('conditions', 'sugar nahi hai')).toBe('None')
  })
})

describe('symptoms use the directory', () => {
  const symptom = (text: string) => step(null, parseRules(text, {}), 'hi').flow?.slots ?? {}

  it('a named condition is a symptom, saved by its proper name', () => {
    expect(symptom('mujhe do din se piliya hai')).toMatchObject({ complaint: 'Jaundice', since: 'do din se' })
    expect(symptom('kal se dama ki takleef badh gayi')).toMatchObject({ complaint: 'Asthma' })
    expect(symptom('BP high lag raha hai')).toMatchObject({ complaint: 'High blood pressure' })
  })

  it('keeps the symptoms said with it, and folds in its own pain', () => {
    expect(nameConditions('piliya ke saath ulti ho rahi hai')).toBe('Jaundice, Ulti')
    expect(nameConditions('piliya aur pet mein dard')).toBe('Jaundice, Pet dard')
    expect(nameConditions('मुझे पथरी का दर्द है')).toBe('Kidney stones (pain)')
    expect(nameConditions('sugar badh gayi hai aur chakkar aa rahe hain')).toBe('Diabetes, Chakkar')
  })

  it('saves the complaint itself, with the time in "since"', () => {
    expect(symptom('mujhe do din se bukhar hai')).toMatchObject({ complaint: 'Bukhar', since: 'do din se' })
    expect(restate(null, parseRules('do din se bukhar hai', {}), 'hi')).toBe('समझ गई, आपको bukhar है।')
    expect(symptom('kal se sir mein dard hai')).toMatchObject({ complaint: 'Sir mein dard' })
  })

  it('leaves ordinary symptoms in the person\'s own words', () => {
    expect(nameConditions('sir mein dard hai')).toBe('sir mein dard hai')
    expect(nameConditions('bukhar hai, piliya nahi')).toBe('bukhar hai, piliya nahi')
    expect(parseRules('mere papa ko piliya hai', {}).intent).toBe('unclear')
  })

  it('says condition names in Hindi when speaking Hindi', () => {
    expect(conditionsIn('Jaundice, Ulti', 'hi')).toBe('पीलिया, Ulti')
    expect(conditionsIn('Kidney stones (pain)', 'hi')).toBe('पथरी (दर्द)')
    expect(restate(null, parseRules('mujhe piliya hai', {}), 'hi')).toBe('समझ गई, आपको पीलिया है।')
    expect(restate(null, parseRules('mujhe piliya hai', {}), 'en')).toBe('Got it, you have Jaundice.')
  })

  it('an "other symptoms" answer is tidied too', () => {
    const flow = { intent: 'symptom' as const, slots: { complaint: 'Sir dard', since: '2 din', severity: 5 }, ask: 'other' }
    expect(step(flow, parseRules('haan, piliya bhi hai', { intent: 'symptom', ask: 'other' }), 'hi').flow?.slots.other).toBe('Jaundice')
  })
})

describe('"I don\'t know my medicines" is understood, not saved as a medicine', () => {
  it('recognises it in Hindi, Hinglish and English', async () => {
    const { MEDS_UNKNOWN, medsFromText } = await import('./profile')
    for (const said of ['मैं लेता हूँ पर मुझे पता नहीं दवाइयों के नाम क्या हैं।', 'pata nahi', 'naam yaad nahi', 'मालूम नहीं', 'bhool gaya naam',
      "I don't know the names", 'idk', 'not sure what they are called']) {
      expect(parseField('medications', said), said).toBe(MEDS_UNKNOWN)
    }
    expect(medsFromText(MEDS_UNKNOWN)).toEqual([])
  })

  it('keeps the names it did hear, and notes the rest', () => {
    expect(parseField('medications', 'Metformin leta hoon, baaki ke naam yaad nahi')).toBe('Metformin; names of the others not known')
  })

  it('leaves ordinary answers alone', () => {
    expect(parseField('medications', 'Metformin 500 aur Amlodipine 5')).toBe('Metformin 500 aur Amlodipine 5')
    expect(parseField('medications', 'nahi')).toBe('None')
  })
})

describe('"dawai nahi li hai" and the like count as no medicine', () => {
  const NO = ['dawai nahi li hai', 'nahi li', 'koi dawai nahi li', 'maine abhi tak koi dawai nahi li hai', 'kuch nahi liya', 'koi goli nahi li',
    'no medicine', "I haven't taken any medicine", 'nothing yet', 'दवाई नहीं ली है', 'मैंने कोई दवा नहीं ली']
  const meds = (text: string) => step({ intent: 'symptom', slots: { complaint: 'Bukhar', since: 'kal se', severity: 5, other: 'None' }, ask: 'meds' },
    parseRules(text, { intent: 'symptom', ask: 'meds' }), 'hi').flow?.slots.meds

  it('in the symptom flow', () => { for (const s of NO) expect(meds(s), s).toBe('None') })
  it('in profile setup', () => { for (const s of [...NO, 'dawai nahi leta', 'koi dawai nahi khata']) expect(parseField('medications', s), s).toBe('None') })
  it('when the AI hands it back as the medicine', () => {
    const p = { intent: 'symptom' as const, slots: { meds: 'dawai nahi li' }, red_flag: false, language: 'hi' as const }
    expect(step({ intent: 'symptom', slots: { complaint: 'Bukhar', since: 'kal se', severity: 5, other: 'None' }, ask: 'meds' }, p as any, 'hi').flow?.slots.meds).toBe('None')
  })
  it('but keeps an answer that names a medicine', () => {
    expect(meds('paracetamol li thi')).toBe('paracetamol li thi')
    expect(meds('crocin li, aur kuch nahi')).toBe('crocin li, aur kuch nahi')
  })
})

describe('"don\'t know which medicine" is not "no medicine"', () => {
  it('keeps the two apart', async () => {
    const { saysNoMedicine } = await import('./rules')
    expect(saysNoMedicine('pata nahi kaun si dawai li thi')).toBe(false)
    expect(saysNoMedicine('dawai ka naam yaad nahi')).toBe(false)
    expect(saysNoMedicine('dawai nahi li')).toBe(true)
  })
})

describe('"nahi" to "any other symptoms?" means none, not a symptom called "nahi"', () => {
  const flow = { intent: 'symptom' as const, slots: { complaint: 'Bukhar', since: 'kal se', severity: 5 }, ask: 'other' }
  const other = (text: string) => step(flow, parseRules(text, { intent: 'symptom', ask: 'other' }), 'hi').flow?.slots.other

  it('with the built-in rules', () => {
    for (const s of ['नहीं', 'nahi', 'nahi ji', 'aur kuch nahi', 'koi aur takleef nahi hai', 'bas', 'nothing else', 'no other problem']) expect(other(s), s).toBe('None')
  })

  it('when the AI hands back "nahi" as the symptom, and in the say-back', async () => {
    const { sanitize } = await import('./llm')
    const clean = sanitize({ intent: 'symptom', slots: { other: 'nahi' } }, { intent: 'symptom', ask: 'other', myMeds: [] } as any)
    expect(clean?.slots.other).toBe('None')
    const raw = { intent: 'symptom' as const, slots: { other: 'नहीं' }, red_flag: false, language: 'hi' as const }
    expect(restate(flow, raw as any, 'hi')).toBe('अच्छा, और कोई तकलीफ़ नहीं।')
    expect(step(flow, raw as any, 'hi').flow?.slots.other).toBe('None')
  })

  it('keeps real symptoms', () => {
    expect(other('ulti bhi')).toBe('ulti bhi')
    expect(other('sir dard nahi, bas thakan')).toBe('sir dard nahi, bas thakan')
  })
})
