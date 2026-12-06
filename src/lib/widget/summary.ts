/**
 * Résumé affiché par le widget d'écran d'accueil Android (lot F11) : complétion de la collection et boosters
 * à ouvrir en premier, calculés exactement comme l'accueil (`collectionTotals`, tri par `legacyNew`).
 * Pur : le natif ne fait qu'afficher ce que l'appli lui envoie.
 */
import { analyzeBooster, collectionTotals, completionBySet, shareOffers, tradeOffers, type OwnedMap } from '../calc'
import type { GameEvent } from '../events/parse'
import type { Booster, Card, CardSet, PackSlotRates, Wishlist } from '../types'

export interface WidgetBooster {
  id: string
  /** « A4 · Ho-Oh » */
  label: string
  /** chance d'au moins une nouvelle carte dans un pack (0..1), comme « de nouvelle carte » sur l'accueil */
  pNew: number
  /** cartes encore manquantes dans ce booster */
  missing: number
  /** image du pack (URL absolue), vide s'il n'y en a pas */
  image: string
  /** emblème du booster (URL absolue) ; absent des résumés plus anciens */
  emblem?: string
}

/** Une extension du grand widget « Tableau de bord ». */
export interface WidgetSet { id: string; pct: number; owned: number; total: number; logo: string }

/** Un évènement du grand widget ; le natif choisit au moment d'afficher celui qui finit le plus tôt. */
export interface WidgetEvent { name: string; start: string; end: string; missing: number }

/** Données en plus pour le grand widget « Tableau de bord » (pleine page). */
export interface WidgetDashboard {
  trade: number
  share: number
  /** cartes souhaitées pas encore possédées */
  wish: number
  /** extensions les plus récentes d'abord (hors promos), au plus `MAX_WIDGET_SETS` */
  sets: WidgetSet[]
  /** évènements pas encore finis, celui qui finit le plus tôt d'abord, au plus `MAX_WIDGET_EVENTS` */
  events: WidgetEvent[]
}

export interface WidgetSummary {
  /** 0..1 */
  pct: number
  owned: number
  total: number
  /** part des cartes avec une 2e copie (0..1) */
  pct2: number
  /** jusqu'à 3 boosters, le meilleur d'abord ; vide si aucun booster n'a de carte manquante */
  boosters: WidgetBooster[]
  /** grand widget ; absent si l'appli ne l'a pas calculé */
  dash?: WidgetDashboard
}

export function widgetSummary(
  cards: Card[],
  boosters: Booster[],
  rates: PackSlotRates[],
  owned: OwnedMap,
  imageUrl: (boosterId: string) => string,
  emblem?: (boosterId: string) => string,
): WidgetSummary {
  const t = collectionTotals(cards, owned)
  const ranked = boosters
    .filter((b) => !b.entryOnly && rates.some((r) => r.boosterId === b.id))
    .map((b) => ({ b, a: analyzeBooster(b.id, cards, rates, owned) }))
    .filter(({ a }) => a.legacyNew > 0)
    .sort((x, y) => y.a.legacyNew - x.a.legacyNew)
    .slice(0, 3)
  return {
    pct: t.pct,
    owned: t.owned,
    total: t.total,
    pct2: t.pct2,
    boosters: ranked.map(({ b, a }) => ({
      id: b.id,
      label: `${b.setId} · ${b.name}`,
      pNew: a.legacyNew,
      missing: a.total - a.owned,
      image: imageUrl(b.id),
      ...(emblem ? { emblem: emblem(b.id) } : {}),
    })),
  }
}

export const MAX_WIDGET_SETS = 12
export const MAX_WIDGET_EVENTS = 4

/** Extensions promo et spéciales (P-A, SP1…) : pas de barre de progression. */
const isPromoSet = (id: string) => /^(P-|SP)/.test(id)

export function widgetDashboard(
  sets: CardSet[],
  cards: Card[],
  owned: OwnedMap,
  wishlist: Wishlist[],
  events: GameEvent[],
  now: number,
  logo: (setId: string) => string,
  label: (e: GameEvent) => string,
): WidgetDashboard {
  const bySet = completionBySet(cards, owned)
  return {
    trade: tradeOffers(cards, owned).length,
    share: shareOffers(cards, owned).length,
    wish: wishlist.filter((w) => (owned.get(w.cardId) ?? 0) === 0).length,
    sets: [...sets]
      .filter((s) => bySet[s.id]?.total && !isPromoSet(s.id))
      .sort((a, b) => b.order - a.order)
      .slice(0, MAX_WIDGET_SETS)
      .map((s) => ({ id: s.id, pct: bySet[s.id].pct, owned: bySet[s.id].owned, total: bySet[s.id].total, logo: logo(s.id) })),
    events: events
      .filter((e) => e.type !== 'expansion' && Date.parse(e.end) > now)
      .sort((a, b) => a.end.localeCompare(b.end))
      .slice(0, MAX_WIDGET_EVENTS)
      .map((e) => ({
        name: label(e), start: e.start, end: e.end,
        missing: (e.cardIds ?? []).filter((id) => (owned.get(id) ?? 0) === 0).length,
      })),
  }
}

/** Valeurs arrondies : le widget n'est réécrit que si ce qu'il affiche change. */
export function widgetKey(s: WidgetSummary): string {
  return JSON.stringify({
    p: Math.round(s.pct * 1000), o: s.owned, t: s.total, p2: Math.round(s.pct2 * 100),
    b: s.boosters.map((b) => [b.id, Math.round(b.pNew * 1000), b.missing]),
    d: s.dash && {
      ...s.dash,
      sets: s.dash.sets.map((x) => [x.id, x.owned, x.total]),
    },
  })
}
