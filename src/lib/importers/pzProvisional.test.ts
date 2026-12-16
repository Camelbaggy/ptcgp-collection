import { describe, expect, it } from 'vitest'
import { provisionalFromPz, provisionalRows } from './pzProvisional'
import type { CardSet } from '../types'

const sets: CardSet[] = [{ id: 'C1', name: 'Fusion Double', order: 30 }, { id: 'P-C', name: 'Promo-C', order: 31 }]
const page = (setSlug: string, rows: [string, number, string, string?][]) => ({
  setSlug, hasMore: false,
  rows: rows.map(([slug, number, nameEn, rarity]) => ({ slug, number, count: 1, nameEn, ...(rarity ? { rarity: rarity as 'D1' } : {}) })),
})

describe('provisionalFromPz', () => {
  it('crée une extension provisoire pour un code inconnu, avec les ids des données livrées', () => {
    const r = provisionalFromPz([page('c2', [['c2', 1, 'Bulbasaur', 'D1'], ['c2', 2, 'Ivysaur', 'D2'], ['c1', 5, 'Reprint']])], sets, [], '2026-12-16')
    expect(r.sets).toEqual([{ id: 'C2', name: 'C2 (provisoire)', nameEn: 'C2', releaseDate: '2026-12-16', order: 32, provisional: true }])
    expect(r.cards.map((c) => [c.id, c.name, c.rarity, c.boosterIds.length])).toEqual([['C2-1', 'Bulbasaur', 'D1', 0], ['C2-2', 'Ivysaur', 'D2', 0]])
  })
  it('ignore une extension déjà livrée, complète une extension provisoire', () => {
    expect(provisionalFromPz([page('c1', [['c1', 1, 'X', 'D1']])], sets).cards).toEqual([])
    const prov: CardSet[] = [...sets, { id: 'C2', name: 'C2 (provisoire)', order: 32, provisional: true }]
    const r = provisionalFromPz([page('c2', [['c2', 7, 'Mew', 'E1']])], prov)
    expect(r.sets[0].order).toBe(32)
    expect(r.cards[0].id).toBe('C2-7')
  })
  it('reprend l\'image de Pokémon-Zone', () => {
    const pg = { setSlug: 'c2', hasMore: false, rows: [{ slug: 'c2', number: 3, count: 0, nameEn: 'Mew', image: 'CardPreviews/cPK_10_1_00_MEW_C.webp' }] }
    expect(provisionalFromPz([pg], sets).cards[0].image).toBe('https://assets.pokemon-zone.com/game-assets/CardPreviews/cPK_10_1_00_MEW_C.webp?width=367&quality=90')
  })
  it('ajoute seulement les promos absentes d\'une extension promo livrée', () => {
    const r = provisionalFromPz([page('promo-c', [['promo-c', 1, 'Old'], ['promo-c', 20, 'New']]), page('b4b', [['b4b', 300, 'Reprint', 'D1']])],
      [...sets, { id: 'B4b', name: 'Deluxe', order: 20 }], [{ id: 'P-C-1', setId: 'P-C', number: 1, name: 'Old', rarity: 'P', boosterIds: [] }])
    expect(r.sets).toEqual([])
    expect(r.cards.map((c) => [c.id, c.rarity, c.setId])).toEqual([['P-C-20', 'P', 'P-C']])
  })
  it('pas d\'extension sans cartes', () => {
    expect(provisionalFromPz([page('c2', [])], sets)).toEqual({ sets: [], cards: [] })
  })
})

describe('provisionalRows', () => {
  const data = { sets: [{ id: 'C2', name: "Légende des Océans d'Argent", nameEn: 'Legend of the Silver Ocean', releaseDate: '2026-12-16' }],
    cards: [{ id: 'C2-1', number: 1, name: 'Mystherbe', rarity: 'D1' as const, type: 'Plante' }] }
  it('crée l\'extension en français, puis garde l\'image lue sur Pokémon-Zone', () => {
    const r = provisionalRows(data, sets, [])
    expect(r.sets[0]).toMatchObject({ id: 'C2', name: "Légende des Océans d'Argent", provisional: true, order: 32 })
    expect(r.cards).toEqual([{ boosterIds: [], id: 'C2-1', setId: 'C2', number: 1, name: 'Mystherbe', rarity: 'D1', type: 'Plante' }])
    const fromPz = { id: 'C2-1', setId: 'C2', number: 1, name: 'Oddish', nameEn: 'Oddish', rarity: 'D1' as const, boosterIds: [], image: 'https://x/a.webp', entityId: 5, entityKind: 'PK' as const }
    const r2 = provisionalRows(data, [...sets, { ...r.sets[0] }], [fromPz])
    expect(r2.sets).toEqual([])
    expect(r2.cards[0]).toMatchObject({ name: 'Mystherbe', nameEn: 'Oddish', image: 'https://x/a.webp', entityId: 5 })
    expect(provisionalRows(data, [...sets, { ...r.sets[0] }], r2.cards)).toEqual({ sets: [], cards: [], boosters: [], rates: [] })
  })
  it('booster provisoire : cartes rattachées, taux copiés et marqués estimés, une seule fois', () => {
    const withB = { ...data, sets: [{ ...data.sets[0], booster: { id: 'C2-Unique', name: 'Légende', ratesFrom: 'B2a-Unique' } }] }
    const rates = [{ boosterId: 'B2a-Unique', packType: 'normal', packTypeRate: 100, slots: [{ slot: 1, rates: { D1: 100 } }] }]
    const r = provisionalRows(withB, sets, [], { boosters: [], rates })
    expect(r.boosters).toEqual([{ id: 'C2-Unique', setId: 'C2', name: 'Légende', ratesEstimated: true }])
    expect(r.rates).toEqual([{ ...rates[0], boosterId: 'C2-Unique' }])
    expect(r.cards[0].boosterIds).toEqual(['C2-Unique'])
    const again = provisionalRows(withB, [...sets, r.sets[0]], r.cards, { boosters: r.boosters, rates: [...rates, ...r.rates] })
    expect(again).toEqual({ sets: [], cards: [], boosters: [], rates: [] })
  })
  it('images françaises livrées : retire l\'image Pokémon-Zone et ne la remet pas à l\'import', () => {
    const local = { ...data, sets: [{ ...data.sets[0], localImages: true }] }
    const fromPz = { id: 'C2-1', setId: 'C2', number: 1, name: 'Mystherbe', rarity: 'D1' as const, type: 'Plante', boosterIds: [], image: 'https://x/a.webp' }
    const prov: CardSet = { id: 'C2', name: "Légende des Océans d'Argent", nameEn: 'Legend of the Silver Ocean', releaseDate: '2026-12-16', order: 32, provisional: true }
    const r = provisionalRows(local, [...sets, prov], [fromPz])
    expect(r.sets[0].localImages).toBe(true)
    expect(r.cards[0].image).toBeUndefined()
    const pg = { setSlug: 'c2', hasMore: false, rows: [{ slug: 'c2', number: 1, count: 1, nameEn: 'Oddish', image: 'CardPreviews/x.webp' }] }
    expect(provisionalFromPz([pg], [...sets, r.sets[0]], r.cards).cards[0].image).toBeUndefined()
  })
  it('rien quand l\'extension est livrée', () => {
    expect(provisionalRows(data, [...sets, { id: 'C2', name: 'Vraie', order: 32 }], [])).toEqual({ sets: [], cards: [], boosters: [], rates: [] })
  })
  it('import Pokémon-Zone d\'une carte provisoire : garde le nom français', () => {
    const known = [{ id: 'C2-1', setId: 'C2', number: 1, name: 'Mystherbe', rarity: 'D1' as const, boosterIds: [] }]
    const prov: CardSet[] = [...sets, { id: 'C2', name: "Légende des Océans d'Argent", order: 32, provisional: true }]
    const r = provisionalFromPz([{ setSlug: 'c2', hasMore: false, rows: [{ slug: 'c2', number: 1, count: 1, nameEn: 'Oddish', image: 'CardPreviews/x.webp' }] }], prov, known)
    expect(r.cards[0]).toMatchObject({ name: 'Mystherbe', image: expect.stringContaining('CardPreviews/x.webp') })
  })
})
