// Voice accuracy, measured: ~150 real-style utterances (Hindi, Hinglish, English; accents; misspellings).
// Fails below 95% overall, or if a single red-flag phrase is missed.
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import PHRASES from '../data/phrases.json'
import { loadDirectory } from './meddir'
import { parseRules, type Ctx } from './rules'

interface Phrase { cat: string; text: string; ctx?: Partial<Ctx>; expect: { intent?: string; notIntent?: string; red_flag?: boolean; slots?: Record<string, unknown> } }

describe('voice accuracy corpus', () => {
  loadDirectory(readFileSync('public/medicines.tsv', 'utf8'))
  const results = (PHRASES as Phrase[]).map((p) => {
    const got = parseRules(p.text, { myMeds: [], ...p.ctx })
    const e = p.expect
    const problems: string[] = []
    if (e.red_flag !== undefined && got.red_flag !== e.red_flag) problems.push(`red_flag=${got.red_flag}`)
    if (e.intent && got.intent !== e.intent) problems.push(`intent=${got.intent}`)
    if (e.notIntent && got.intent === e.notIntent) problems.push(`intent=${got.intent}`)
    for (const [k, v] of Object.entries(e.slots ?? {})) {
      if (JSON.stringify(got.slots[k]) !== JSON.stringify(v)) problems.push(`${k}=${JSON.stringify(got.slots[k])} (want ${JSON.stringify(v)})`)
    }
    return { ...p, ok: !problems.length, problems }
  })

  it('reports accuracy per category', () => {
    const cats = [...new Set(results.map((r) => r.cat))]
    for (const c of cats) {
      const rs = results.filter((r) => r.cat === c)
      console.log(`${c.padEnd(13)} ${rs.filter((r) => r.ok).length}/${rs.length}`)
    }
    for (const r of results.filter((x) => !x.ok)) console.log(`  ✗ [${r.cat}] "${r.text}": ${r.problems.join(', ')}`)
  })

  it('catches every red-flag phrase', () => {
    expect(results.filter((r) => r.cat === 'redflag' && !r.ok).map((r) => r.text)).toEqual([])
  })

  it('understands at least 95% of all phrases', () => {
    const acc = results.filter((r) => r.ok).length / results.length
    console.log(`overall ${(acc * 100).toFixed(1)}% of ${results.length}`)
    expect(acc).toBeGreaterThanOrEqual(0.95)
  })
})
