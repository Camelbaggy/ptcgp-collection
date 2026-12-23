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

describe('goldFrameShare', () => {
  it('part des ◆ à ◆◆◆ à 10 exemplaires ou plus', async () => {
    const { goldFrameShare } = await import('./stats')
    const mk = (id: string, rarity: string) => ({ id, rarity }) as never
    const cards = [mk('a', 'D1'), mk('b', 'D2'), mk('c', 'D3'), mk('d', 'D3'), mk('e', 'D4'), mk('f', 'E1')]
    const owned = new Map([['a', 10], ['b', 9], ['c', 25], ['e', 30], ['f', 12]])
    expect(goldFrameShare(cards, owned)).toEqual({ gold: 2, total: 4, pct: 0.5 })
    expect(goldFrameShare([], owned).pct).toBe(0)
  })
})
