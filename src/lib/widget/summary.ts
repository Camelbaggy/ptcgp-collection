/**
 * Résumé affiché par le widget d'écran d'accueil Android (lot F11) : complétion de la collection et boosters
 * à ouvrir en premier, calculés exactement comme l'accueil (`collectionTotals`, tri par `legacyNew`).
 * Pur : le natif ne fait qu'afficher ce que l'appli lui envoie.
 */
import { RARITY_LABEL, analyzeBooster, collectionTotals, goldFrameShare, packHitProbability, shareOffers, tradeOffers, type OwnedMap } from '../calc'
import { isFullPack, luckSummary, luckVerdict, onlyPacks, periodStart, scopeEvents } from '../stats'
import type { GameEvent } from '../events/parse'
import type { Booster, Card, HistoryEvent, PackSlotRates, Rarity, Wishlist } from '../types'

export interface WidgetBooster {
  id: string
  /** « A4 · Ho-Oh » */
  label: string
  /** chance d'au moins une nouvelle carte dans un pack (0..1), comme « de nouvelle carte » sur l'accueil */
  pNew: number
  /** cartes encore manquantes dans ce booster */
  missing: number
  /** cartes du booster (complétion = (total − missing) / total) */
  total: number
  /** image du pack (URL absolue), vide s'il n'y en a pas */
  image: string
  /** emblème du booster (URL absolue) ; absent des résumés plus anciens */
  emblem?: string
  /** cartes manquantes du booster, la plus probable d'abord (au plus `MAX_BOOSTER_CARDS`) */
  cards?: WidgetCard[]
}

/** Une carte manquante sous un booster du grand widget : image et chance de la tirer dans un pack. */
export interface WidgetCard { id: string; img: string; p: number }

/** Une ligne de rareté de la jauge « Chance » (comme l'écran Statistiques). */
export interface WidgetLuckRow { label: string; color: string; actual: number; expected: number }

/** Chance des 30 derniers jours, toutes extensions (même calcul que Statistiques › Activité). */
export interface WidgetLuck { packs: number; percentile: number; verdict: string; rows: WidgetLuckRow[] }

/** Un évènement du grand widget ; le natif choisit au moment d'afficher celui qui finit le plus tôt. */
export interface WidgetEvent { name: string; start: string; end: string; missing: number }

/** Données en plus pour le grand widget « Tableau de bord » (pleine page). */
export interface WidgetDashboard {
  trade: number
  share: number
  /** cartes souhaitées pas encore possédées */
  wish: number
  /** chance des 30 derniers jours ; absente s'il n'y a aucun pack complet */
  luck?: WidgetLuck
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
  /** part des ◆ à ◆◆◆ en 10 exemplaires ou plus, « cadres dorés » (0..1) */
  pctGold: number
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
  cardImage?: (c: Card) => string,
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
    pctGold: goldFrameShare(cards, owned).pct,
    boosters: ranked.map(({ b, a }) => ({
      id: b.id,
      label: `${b.setId} · ${b.name}`,
      pNew: a.legacyNew,
      missing: a.total - a.owned,
      total: a.total,
      image: imageUrl(b.id),
      ...(emblem ? { emblem: emblem(b.id) } : {}),
      ...(cardImage ? { cards: missingByChance(b.id, cards, rates, owned, cardImage) } : {}),
    })),
  }
}

export const MAX_WIDGET_EVENTS = 4
export const MAX_BOOSTER_CARDS = 8
export const LUCK_DAYS = '30'

/** Couleurs des raretés (thème sombre de l'appli, `--rar-*` de styles.css). */
const RARITY_COLOR: Record<Rarity, string> = {
  D1: '#8397ad', D2: '#5f93c4', D3: '#4a95d6', D4: '#2f7fd0', E1: '#f2cc5a', E2: '#f2b536', E3: '#ef7a35',
  S1: '#c4a2e8', S2: '#a76ee0', C1: '#f06a96', P: '#8b93a5',
}

/** Cartes manquantes d'un booster triées par chance de les tirer dans un pack, la plus probable d'abord. */
export function missingByChance(
  boosterId: string, allCards: Card[], rates: PackSlotRates[], owned: OwnedMap, img: (c: Card) => string,
  max = MAX_BOOSTER_CARDS,
): WidgetCard[] {
  const inBooster = allCards.filter((c) => c.boosterIds.includes(boosterId))
  const r = rates.filter((x) => x.boosterId === boosterId)
  return inBooster
    .filter((c) => (owned.get(c.id) ?? 0) === 0)
    .map((c) => ({ c, p: packHitProbability(r, inBooster, (x) => x.id === c.id) }))
    .filter((x) => x.p > 0)
    .sort((a, b) => b.p - a.p || a.c.id.localeCompare(b.c.id))
    .slice(0, max)
    .map(({ c, p }) => ({ id: c.id, img: img(c), p }))
}

/** Chance sur les 30 derniers jours, toutes extensions : packs complets du journal (`isFullPack`), comme Statistiques. */
export function widgetLuck(
  history: HistoryEvent[], cardById: Map<string, Card>, boosterSet: (boosterId: string) => string,
  rates: PackSlotRates[], today: string,
): WidgetLuck | undefined {
  const evs = scopeEvents(history, { from: periodStart(LUCK_DAYS, today), setId: null }, { cardById, boosterSet })
  const l = luckSummary(onlyPacks(evs).filter(isFullPack), cardById, rates)
  if (!l.packs) return undefined
  return {
    packs: l.packs,
    percentile: l.percentile,
    verdict: luckVerdict(l.percentile),
    rows: l.rows.filter((r) => r.expected > 0 || r.actual > 0).map((r) => ({
      label: RARITY_LABEL[r.rarity], color: RARITY_COLOR[r.rarity], actual: r.actual, expected: r.expected,
    })),
  }
}

export function widgetDashboard(
  cards: Card[],
  owned: OwnedMap,
  wishlist: Wishlist[],
  events: GameEvent[],
  now: number,
  label: (e: GameEvent) => string,
  luck?: WidgetLuck,
): WidgetDashboard {
  return {
    trade: tradeOffers(cards, owned).length,
    share: shareOffers(cards, owned).length,
    wish: wishlist.filter((w) => (owned.get(w.cardId) ?? 0) === 0).length,
    ...(luck ? { luck } : {}),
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
    p: Math.round(s.pct * 1000), o: s.owned, t: s.total, p2: Math.round(s.pct2 * 100), g: Math.round(s.pctGold * 100),
    b: s.boosters.map((b) => [b.id, Math.round(b.pNew * 1000), b.missing, b.cards?.map((c) => c.id)]),
    d: s.dash && {
      ...s.dash,
      luck: s.dash.luck && [Math.round(s.dash.luck.percentile), s.dash.luck.rows.map((r) => [r.actual, Math.round(r.expected * 10)])],
    },
  })
}
