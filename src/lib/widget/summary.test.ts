import { describe, expect, it } from 'vitest'
import { ownedMap } from '../calc'
import type { Booster, Card, PackSlotRates, Rarity } from '../types'
import type { GameEvent } from '../events/parse'
import { missingByChance, widgetDashboard, widgetKey, widgetLuck, widgetSummary } from './summary'

const mk = (id: string, rarity: Rarity, boosterIds: string[]): Card => ({ id, setId: 'S', number: 0, name: id, rarity, boosterIds })
const cards: Card[] = [mk('a', 'D1', ['B1']), mk('b', 'D1', ['B1']), mk('c', 'D1', ['B2']), mk('d', 'D1', ['B2']), mk('p', 'P', ['PR'])]
const boosters: Booster[] = [
  { id: 'B1', setId: 'S', name: 'Un' }, { id: 'B2', setId: 'S', name: 'Deux' },
  { id: 'PR', setId: 'S', name: 'Promo', entryOnly: true },
]
const slot = (boosterId: string): PackSlotRates => ({ boosterId, packType: 'normal', packTypeRate: 100, slots: [{ slot: 1, rates: { D1: 100 } }] })
const rates = [slot('B1'), slot('B2'), slot('PR')]
const img = (id: string) => `https://x/${id}.webp`

describe('widgetSummary', () => {
  it('complétion et boosters triés comme l\'accueil, sans booster de saisie seule', () => {
    const s = widgetSummary(cards, boosters, rates, ownedMap([{ cardId: 'a', quantity: 2 }]), img)
    expect(s.owned).toBe(1)
    expect(s.total).toBe(5)
    expect(s.pct).toBeCloseTo(0.2)
    expect(s.pct2).toBeCloseTo(0.2)
    expect(s.pctGold).toBe(0)
    expect(widgetSummary(cards, boosters, rates, ownedMap([{ cardId: 'a', quantity: 10 }]), img).pctGold).toBeGreaterThan(0)
    expect(s.boosters.map((b) => b.id)).toEqual(['B2', 'B1'])
    expect(s.boosters[0]).toMatchObject({ label: 'S · Deux', missing: 2, total: 2, image: 'https://x/B2.webp' })
    expect(s.boosters[0].pNew).toBeGreaterThan(s.boosters[1].pNew)
  })
  it('booster complet : absent de la liste', () => {
    const s = widgetSummary(cards, boosters, rates, ownedMap([{ cardId: 'a', quantity: 1 }, { cardId: 'b', quantity: 1 }]), img)
    expect(s.boosters.map((b) => b.id)).toEqual(['B2'])
  })
  it('clé stable tant que l\'affichage ne change pas', () => {
    const o = ownedMap([{ cardId: 'a', quantity: 1 }])
    const k1 = widgetKey(widgetSummary(cards, boosters, rates, o, img))
    expect(widgetKey(widgetSummary(cards, boosters, rates, ownedMap([{ cardId: 'a', quantity: 1 }]), img))).toBe(k1)
    expect(widgetKey(widgetSummary(cards, boosters, rates, ownedMap([{ cardId: 'a', quantity: 1 }, { cardId: 'c', quantity: 1 }]), img))).not.toBe(k1)
  })
})

describe('widgetDashboard', () => {
  const ev = (id: string, type: GameEvent['type'], end: string, cardIds?: string[]): GameEvent =>
    ({ id, type, name: id, start: '2026-12-01T06:00:00Z', end, cardIds })
  const now = Date.parse('2026-12-06T10:00:00Z')

  it('compteurs et évènements pas finis, celui qui finit le plus tôt d\'abord', () => {
    const o = ownedMap([{ cardId: 'a', quantity: 3 }])
    const d = widgetDashboard(cards, o, [{ cardId: 'b', priority: 1 }, { cardId: 'a', priority: 1 }], [
      ev('fini', 'wonderpick', '2026-12-05T06:00:00Z'),
      ev('tard', 'special', '2026-12-20T06:00:00Z'),
      ev('tot', 'wonderpick', '2026-12-08T06:00:00Z', ['a', 'b', 'c']),
      ev('ext', 'expansion', '2026-12-10T06:00:00Z'),
    ], now, (e) => e.name.toUpperCase())
    expect(d.wish).toBe(1)
    expect(d.trade).toBe(1)
    expect(d.luck).toBeUndefined()
    expect(d.events.map((e) => e.name)).toEqual(['TOT', 'TARD'])
    expect(d.events[0].missing).toBe(2)
  })
})

describe('missingByChance', () => {
  const mixed: Card[] = [mk('x1', 'D1', ['M']), mk('x2', 'D1', ['M']), mk('x3', 'E1', ['M']), mk('x4', 'D1', ['M'])]
  const r: PackSlotRates[] = [{ boosterId: 'M', packType: 'normal', packTypeRate: 100, slots: [{ slot: 1, rates: { D1: 90, E1: 10 } }] }]
  it('cartes manquantes, la plus probable d\'abord, plafonnées', () => {
    const l = missingByChance('M', mixed, r, ownedMap([{ cardId: 'x1', quantity: 1 }]), (c) => `i/${c.id}`)
    expect(l.map((c) => c.id)).toEqual(['x2', 'x4', 'x3'])
    expect(l[0]).toMatchObject({ img: 'i/x2' })
    expect(l[0].p).toBeCloseTo(0.3)
    expect(l[2].p).toBeCloseTo(0.1)
    expect(missingByChance('M', mixed, r, ownedMap([]), (c) => c.id, 2)).toHaveLength(2)
  })
  it('dans le résumé quand une image est fournie', () => {
    const s = widgetSummary(cards, boosters, rates, ownedMap([]), img, undefined, (c) => `c/${c.id}`)
    expect(s.boosters[0].cards?.map((c) => c.img)).toEqual(['c/a', 'c/b'])
  })
})

describe('widgetLuck', () => {
  const byId = new Map(cards.map((c) => [c.id, c]))
  const pack = (id: string, date: string, ids: string[]) => ({ id, kind: 'pack' as const, date, boosterId: 'B1', cardIds: ids, updatedAt: '2026-12-05T10:00:00Z', by: 'x' })
  it('30 derniers jours seulement, packs complets ; rien sans pack', () => {
    const h = [pack('1', '2026-12-05T10:00:00Z', ['a', 'a', 'b', 'a']), pack('2', '2026-10-01T10:00:00Z', ['a', 'a', 'a', 'a']), pack('3', '2026-12-05T11:00:00Z', ['a'])]
    const four: PackSlotRates[] = [{ boosterId: 'B1', packType: 'normal', packTypeRate: 100, slots: [1, 2, 3, 4].map((slot) => ({ slot, rates: { D1: 100 } })) }]
    const l = widgetLuck(h, byId, () => 'S', four, '2026-12-06')
    expect(l?.packs).toBe(1)
    expect(l?.verdict).toBeTruthy()
    expect(widgetLuck([], byId, () => 'S', rates, '2026-12-06')).toBeUndefined()
  })
})
