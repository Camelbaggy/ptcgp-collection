import { describe, expect, it } from 'vitest'
import { provisionalFromPz } from './pzProvisional'
import type { CardSet } from '../types'

const sets: CardSet[] = [{ id: 'C1', name: 'Fusion Double', order: 30 }, { id: 'P-C', name: 'Promo-C', order: 31 }]
const page = (setSlug: string, rows: [string, number, string, string?][]) => ({
  setSlug, hasMore: false,
  rows: rows.map(([slug, number, nameEn, rarity]) => ({ slug, number, count: 1, nameEn, ...(rarity ? { rarity: rarity as 'D1' } : {}) })),
})

describe('provisionalFromPz', () => {
  it('crée une extension provisoire pour un code inconnu, avec les ids des données livrées', () => {
    const r = provisionalFromPz([page('c2', [['c2', 1, 'Bulbasaur', 'D1'], ['c2', 2, 'Ivysaur', 'D2'], ['c1', 5, 'Reprint']])], sets, new Set(), '2026-12-16')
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
      [...sets, { id: 'B4b', name: 'Deluxe', order: 20 }], new Set(['P-C-1']))
    expect(r.sets).toEqual([])
    expect(r.cards.map((c) => [c.id, c.rarity, c.setId])).toEqual([['P-C-20', 'P', 'P-C']])
  })
  it('pas d\'extension sans cartes', () => {
    expect(provisionalFromPz([page('c2', [])], sets)).toEqual({ sets: [], cards: [] })
  })
})
