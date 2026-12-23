import { describe, expect, it } from 'vitest'
import { hasGoldFrame } from './rules'

describe('hasGoldFrame', () => {
  it('dès 10 exemplaires pour ◆ à ◆◆◆', () => {
    expect(hasGoldFrame('D1', 10)).toBe(true)
    expect(hasGoldFrame('D2', 15)).toBe(true)
    expect(hasGoldFrame('D3', 10)).toBe(true)
    expect(hasGoldFrame('D3', 9)).toBe(false)
  })
  it('jamais pour les autres raretés', () => {
    for (const r of ['D4', 'E1', 'E2', 'E3', 'S1', 'S2', 'C1', 'P'] as const) expect(hasGoldFrame(r, 20)).toBe(false)
  })
})
