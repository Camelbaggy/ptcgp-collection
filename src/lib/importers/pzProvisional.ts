import type { Booster, Card, CardSet, PackSlotRates } from '../types'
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
export function provisionalFromPz(pages: PzCollectionPage[], sets: CardSet[], knownCards: readonly Card[] = [], today = new Date().toISOString().slice(0, 10)): { sets: CardSet[]; cards: Card[] } {
  const knownById = new Map(knownCards.map((c) => [c.id, c]))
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
      if (promoOnly && knownById.has(id)) continue
      const prev = knownById.get(id)
      // images françaises livrées (Pokékalos, `localImages`) : on ne remet pas celles de Pokémon-Zone
      const pzImage = cur?.localImages ? undefined : r.image
      // carte provisoire déjà connue (noms français de `provisional.json`) : on n'y ajoute que l'image et l'entité
      if (prev) {
        const img = pzImage ? PZ_CARD_IMAGE(pzImage) : prev.image
        cards.set(id, { ...prev, ...(img ? { image: img } : {}), ...(prev.entityId === undefined && r.entityId !== undefined ? { entityId: r.entityId, entityKind: r.entityKind } : {}) })
        continue
      }
      cards.set(id, {
        id, setId, number: r.number, name: r.nameEn || `N° ${r.number}`, nameEn: r.nameEn || undefined,
        rarity: r.rarity ?? (promoOnly ? 'P' : 'D1'), boosterIds: [],
        ...(pzImage ? { image: PZ_CARD_IMAGE(pzImage) } : {}),
        ...(r.entityId !== undefined ? { entityId: r.entityId, entityKind: r.entityKind } : {}),
      })
    }
  }
  // promos d'une extension livrée : remplacées comme les autres cartes quand les données livrées les contiennent
  const withCards = new Set([...cards.values()].map((c) => c.setId))
  return { sets: [...outSets.values()].filter((s) => withCards.has(s.id)), cards: [...cards.values()] }
}

/** `public/data/provisional.json` : extension sortie, absente de la base communautaire, recopiée de Poképédia. */
export interface ProvisionalData {
  sets: { id: string; name: string; nameEn?: string; releaseDate?: string; localImages?: boolean
    /** booster provisoire (même id que les données livrées, ex. `C2-Unique`), taux copiés de `ratesFrom` (« estimés ») */
    booster?: { id: string; name: string; ratesFrom?: string } }[]
  cards: { id: string; number: number; name: string; rarity: Card['rarity']; type?: string }[]
}

/**
 * Lignes à écrire pour les extensions de `provisional.json` qui ne sont pas encore livrées : noms
 * français, rareté et type ; l'image et l'entité lues sur Pokémon-Zone sont gardées. Rien pour une
 * extension livrée (ses vraies données l'emportent). Seulement ce qui change.
 */
export function provisionalRows(
  data: ProvisionalData, sets: CardSet[], cards: readonly Card[],
  ref: { boosters?: readonly Booster[]; rates?: readonly PackSlotRates[] } = {},
): { sets: CardSet[]; cards: Card[]; boosters: Booster[]; rates: PackSlotRates[] } {
  const outBoosters: Booster[] = []
  const outRates: PackSlotRates[] = []
  const byId = new Map(sets.map((s) => [s.id, s]))
  const cardById = new Map(cards.map((c) => [c.id, c]))
  let order = Math.max(0, ...sets.map((s) => s.order)) + 1
  const outSets: CardSet[] = []
  const outCards: Card[] = []
  for (const ps of data.sets ?? []) {
    const cur = byId.get(ps.id)
    if (cur && !cur.provisional) continue
    const next: CardSet = { ...(cur ?? { order: order++ }), id: ps.id, name: ps.name, nameEn: ps.nameEn, releaseDate: ps.releaseDate ?? cur?.releaseDate, provisional: true }
    if (ps.localImages) next.localImages = true
    else delete next.localImages
    if (!cur || cur.name !== next.name || cur.nameEn !== next.nameEn || cur.releaseDate !== next.releaseDate || cur.localImages !== next.localImages) outSets.push(next)
    const pb = ps.booster
    if (pb) {
      const curB = ref.boosters?.find((b) => b.id === pb.id)
      const src = (ref.rates ?? []).filter((r) => r.boosterId === pb.ratesFrom)
      const hasRates = (ref.rates ?? []).some((r) => r.boosterId === pb.id)
      if (!curB || curB.name !== pb.name || curB.setId !== ps.id) outBoosters.push({ id: pb.id, setId: ps.id, name: pb.name, ...(src.length ? { ratesEstimated: true } : {}) })
      if (!hasRates) for (const r of src) outRates.push({ ...r, boosterId: pb.id, slots: r.slots.map((s) => ({ ...s, rates: { ...s.rates } })) })
    }
    const boosterIds = pb ? [pb.id] : undefined
    for (const pc of data.cards ?? []) {
      if (!pc.id.startsWith(ps.id + '-')) continue
      const prev = cardById.get(pc.id)
      const c: Card = { ...(prev ?? { boosterIds: [] }), ...(boosterIds ? { boosterIds } : {}), id: pc.id, setId: ps.id, number: pc.number, name: pc.name, rarity: pc.rarity, ...(pc.type ? { type: pc.type } : {}), nameEn: prev?.nameEn }
      if (c.nameEn === undefined) delete c.nameEn
      // images françaises livrées : l'image de Pokémon-Zone (URL) est retirée, `cardImageUrl` prend la nôtre
      if (ps.localImages && c.image) delete c.image
      if (!prev || prev.name !== c.name || prev.rarity !== c.rarity || prev.type !== c.type || prev.image !== c.image || prev.boosterIds.join() !== c.boosterIds.join()) outCards.push(c)
    }
  }
  return { sets: outSets, cards: outCards, boosters: outBoosters, rates: outRates }
}
