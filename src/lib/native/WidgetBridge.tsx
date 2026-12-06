/**
 * Appli Android : tient à jour les widgets d'écran d'accueil (lot F11, grand widget « Tableau de bord » 2026-12).
 * Calcule le résumé à partir des données partagées (DataProvider) et l'envoie au natif quand ce qu'il affiche change :
 * 3 s après le dernier changement, ou tout de suite quand l'appli passe en arrière-plan. Ne rend rien.
 */
import { useContext, useEffect } from 'react'
import { emblemFile, packUrl } from '../assets'
import { BoostersContext, CardsContext, OwnedContext, RatesContext, SetsContext, WishlistContext } from '../dataContext'
import { shortEventName } from '../events/display'
import { translateEventName } from '../events/translate'
import { useEvents } from '../../features/events/useEvents'
import { widgetDashboard, widgetKey, widgetSummary } from '../widget/summary'
import { HoloNative } from './holoNative'
import { REMOTE_BASE } from './platform'

const DELAY_MS = 3000
let lastKey = ''
let unsupported = false

// Le natif télécharge les images lui-même : URL absolues du site publié (logos et emblèmes ne sont pas des fichiers qu'il peut lire dans l'APK).
const remoteLogo = (setId: string) => `${REMOTE_BASE}logos/${encodeURIComponent(setId)}.webp`
const remoteEmblem = (boosterId: string) => `${REMOTE_BASE}emblems/${emblemFile(boosterId)}`

export default function WidgetBridge() {
  const cards = useContext(CardsContext)
  const boosters = useContext(BoostersContext)
  const rates = useContext(RatesContext)
  const owned = useContext(OwnedContext)
  const sets = useContext(SetsContext)
  const wishlist = useContext(WishlistContext)
  const { events } = useEvents()

  useEffect(() => {
    if (!cards || !boosters || !rates || !owned || cards.raw.length === 0) return
    let done = false
    const flush = () => {
      if (done || unsupported) return
      done = true
      const s = widgetSummary(cards.raw, boosters.list, rates, owned, packUrl, remoteEmblem)
      if (sets) {
        const ctx = { sets, cards: cards.raw }
        s.dash = widgetDashboard(sets, cards.raw, owned, wishlist ?? [], events, Date.now(), remoteLogo,
          (e) => shortEventName(translateEventName(e.name, ctx)))
      }
      const key = widgetKey(s)
      if (key === lastKey) return
      lastKey = key
      HoloNative.widgetUpdate({ summary: JSON.stringify(s) }).catch(() => { unsupported = true }) // APK sans widget
    }
    const t = setTimeout(flush, DELAY_MS)
    const onHide = () => { if (document.visibilityState === 'hidden') flush() }
    document.addEventListener('visibilitychange', onHide)
    return () => { clearTimeout(t); document.removeEventListener('visibilitychange', onHide) }
  }, [cards, boosters, rates, owned, sets, wishlist, events])

  return null
}
