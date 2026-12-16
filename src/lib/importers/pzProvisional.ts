import type { Card, CardSet } from '../types'
import { setIdFromSlug } from '../events/pokemonZone'
import type { PzCollectionPage } from './pzCollection'

/** Image anglaise de Pokémon-Zone (leur CDN), en attendant les images des données livrées. */
export const PZ_CARD_IMAGE = (asset: string) => `https://assets.pokemon-zone.com/game-assets/${asset}?width=367&quality=90`

/**
 * Extension provisoire tirée d'une page « extension » du profil Pokémon-Zone, quand elle n'est pas
 * encore dans les données livrées (sortie du jour : Pokémon-Zone l'a en anglais avant la base
 * communautaire). Les cartes gardent l'identifiant `<extension>-<numéro>` des données livrées
 * (C2-12) : à leur arrivée, `seedIfNeeded` remplace l'extension et ses cartes (même id) et les
 * exemplaires saisis restent. Pas de booster ni de taux : elles ne comptent pas dans les calculs.
 * Images : celles de Pokémon-Zone (anglaises), lues sur leur CDN. Même chose pour les nouvelles promos
 * d'une extension promo déjà livrée (P-C) : seules les cartes absentes sont ajoutées.
 */
export function provisionalFromPz(pages: PzCollectionPage[], sets: CardSet[], knownCardIds: ReadonlySet<string> = new Set(), today = new Date().toISOString().slice(0, 10)): { sets: CardSet[]; cards: Card[] } {
  const ids = sets.map((s) => s.id)
  const byId = new Map(sets.map((s) => [s.id, s]))
  let order = Math.max(0, ...sets.map((s) => s.order)) + 1
  const outSets = new Map<string, CardSet>()
  const cards = new Map<string, Card>()
  for (const page of pages) {
    if (!page.setSlug) continue
    const setId = setIdFromSlug(page.setSlug, ids)
    const cur = byId.get(setId)
    // extension livrée : seulement les nouvelles promos (P-C…), jamais les autres (rééditions Deluxe rangées ailleurs)
    const promoOnly = !!cur && !cur.provisional
    if (promoOnly && !/^P-[A-Z]$/.test(setId)) continue
    if (!/^[A-Z][A-Za-z0-9-]{0,9}$/.test(setId)) continue
    if (!promoOnly && !outSets.has(setId)) {
      outSets.set(setId, cur ?? {
        id: setId, name: `${setId} (provisoire)`, nameEn: setId, releaseDate: today, order: order++, provisional: true,
      })
    }
    for (const r of page.rows) {
      if (setIdFromSlug(r.slug, ids) !== setId || !Number.isInteger(r.number)) continue
      const id = `${setId}-${r.number}`
      if (promoOnly && knownCardIds.has(id)) continue
      cards.set(id, {
        id, setId, number: r.number, name: r.nameEn || `N° ${r.number}`, nameEn: r.nameEn || undefined,
        rarity: r.rarity ?? (promoOnly ? 'P' : 'D1'), boosterIds: [],
        ...(r.image ? { image: PZ_CARD_IMAGE(r.image) } : {}),
        ...(r.entityId !== undefined ? { entityId: r.entityId, entityKind: r.entityKind } : {}),
      })
    }
  }
  // promos d'une extension livrée : remplacées comme les autres cartes quand les données livrées les contiennent
  const withCards = new Set([...cards.values()].map((c) => c.setId))
  return { sets: [...outSets.values()].filter((s) => withCards.has(s.id)), cards: [...cards.values()] }
}
