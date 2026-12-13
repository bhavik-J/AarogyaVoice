import { describe, expect, it } from 'vitest'
import { downsample, encodeWav, toBase64 } from './wispr'

describe('Wispr audio format (16 kHz mono 16-bit WAV, base64)', () => {
  it('downsamples 48 kHz to 16 kHz by averaging', () => {
    const out = downsample(new Float32Array([0, 0.3, 0.6, 1, 1, 1]), 48000)
    expect(out.length).toBe(2)
    expect(out[0]).toBeCloseTo(0.3)
    expect(out[1]).toBeCloseTo(1)
  })
  it('writes a valid WAV header and clipped 16-bit samples', () => {
    const wav = encodeWav(new Float32Array([0, 1, -1, 2]))
    const v = new DataView(wav.buffer)
    expect(new TextDecoder().decode(wav.subarray(0, 4))).toBe('RIFF')
    expect(new TextDecoder().decode(wav.subarray(8, 12))).toBe('WAVE')
    expect(v.getUint32(24, true)).toBe(16000) // sample rate
    expect(v.getUint16(22, true)).toBe(1) // mono
    expect(v.getUint16(34, true)).toBe(16) // bits
    expect(v.getUint32(40, true)).toBe(8) // 4 samples × 2 bytes
    expect([v.getInt16(44, true), v.getInt16(46, true), v.getInt16(48, true), v.getInt16(50, true)]).toEqual([0, 32767, -32767, 32767])
  })
  it('base64-encodes large recordings in chunks', () => {
    const bytes = new Uint8Array(200000).map((_, i) => i % 256)
    expect(Buffer.from(toBase64(bytes), 'base64').equals(Buffer.from(bytes))).toBe(true)
  })
})
