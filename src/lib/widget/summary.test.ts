import { describe, expect, it } from 'vitest'
import { ownedMap } from '../calc'
import type { Booster, Card, PackSlotRates, Rarity } from '../types'
import type { GameEvent } from '../events/parse'
import { widgetDashboard, widgetKey, widgetSummary } from './summary'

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
    expect(s.boosters.map((b) => b.id)).toEqual(['B2', 'B1'])
    expect(s.boosters[0]).toMatchObject({ label: 'S · Deux', missing: 2, image: 'https://x/B2.webp' })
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
  const sets = [
    { id: 'S', name: 'Une', nameEn: 'One', releaseDate: '', order: 1 },
    { id: 'T', name: 'Deux', nameEn: 'Two', releaseDate: '', order: 2 },
    { id: 'P-A', name: 'Promo', nameEn: 'Promo', releaseDate: '', order: 3 },
  ]
  const all: Card[] = [...cards, { ...mk('t1', 'D1', ['X']), setId: 'T' }, { ...mk('pa', 'P', []), setId: 'P-A' }]
  const ev = (id: string, type: GameEvent['type'], end: string, cardIds?: string[]): GameEvent =>
    ({ id, type, name: id, start: '2026-12-01T06:00:00Z', end, cardIds })
  const now = Date.parse('2026-12-06T10:00:00Z')

  it('extensions récentes hors promos, compteurs et évènements pas finis', () => {
    const o = ownedMap([{ cardId: 'a', quantity: 3 }, { cardId: 't1', quantity: 1 }])
    const d = widgetDashboard(sets, all, o, [{ cardId: 'b', priority: 1 }, { cardId: 'a', priority: 1 }], [
      ev('fini', 'wonderpick', '2026-12-05T06:00:00Z'),
      ev('tard', 'special', '2026-12-20T06:00:00Z'),
      ev('tot', 'wonderpick', '2026-12-08T06:00:00Z', ['a', 'b', 'c']),
      ev('ext', 'expansion', '2026-12-10T06:00:00Z'),
    ], now, (id) => `L/${id}`, (e) => e.name.toUpperCase())
    expect(d.sets.map((s) => s.id)).toEqual(['T', 'S'])
    expect(d.sets[0]).toMatchObject({ pct: 1, owned: 1, total: 1, logo: 'L/T' })
    expect(d.wish).toBe(1)
    expect(d.trade).toBe(1)
    expect(d.events.map((e) => e.name)).toEqual(['TOT', 'TARD'])
    expect(d.events[0].missing).toBe(2)
  })
})
