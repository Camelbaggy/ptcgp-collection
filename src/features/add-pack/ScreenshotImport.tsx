import { useEffect, useRef, useState } from 'react'
import { cardImageUrl } from '../../lib/db'
import { Icon } from '../../components/Icon'
import CardSearchSelect from '../../components/CardSearchSelect'
import type { Card } from '../../lib/types'
import NativeCapture from './NativeCapture'
import { pendingLabel } from '../../lib/native/captureQueue'
import { isNative } from '../../lib/native/holoNative'
import { originsOf } from '../../lib/native/gallery'
import { usePhoneFiles } from './usePhoneFiles'
import { recognizeScreenshot, SHOT_DOUBT, type ShotDetection } from '../../lib/videoScan/browser'
import { isDoubtful } from '../../lib/recapPlan'

/** Booster lu sur une capture, prêt à rejoindre la liste à valider. */
export type ShotRead = { cards: Card[]; origins: string[] }
/** Capture en attente de vérification (lecture déjà faite si `res`). */
type Queued = { blob: Blob; res?: ShotDetection[] }

const NO_CARD = 'Aucune carte repérée sur cette image. Envoie la capture de fin d\'ouverture du booster, cartes bien visibles.'

/**
 * Ajout d'un booster depuis une capture d'écran de fin d'ouverture : on repère les cartes,
 * on les reconnaît, l'utilisateur vérifie, puis elles rejoignent le pack en cours.
 * Plusieurs captures choisies d'un coup : toutes sont lues à la suite, une capture = un booster ;
 * celles dont toutes les cartes sont sûres vont directement dans la liste à valider, les autres
 * passent par la vérification une par une.
 */
export default function ScreenshotImport({ setCards, allCards, setName, onAdd, nativeOff, pending = 0, onReview }: {
  setCards: Card[]
  allCards: Card[]
  setName: string
  /** un booster par capture ; `origins` : fichiers du téléphone d'où vient la capture (à supprimer une fois le booster enregistré) */
  onAdd: (packs: ShotRead[]) => void
  /** désactive la lecture des captures natives (le panneau « récap » les lit à la place) */
  nativeOff?: boolean
  /** boosters déjà prêts (non validés) : chaque capture devient un booster de plus */
  pending?: number
  /** une vérification est ouverte (le parent masque sa barre « Valider » pendant ce temps) */
  onReview?: (open: boolean) => void
}) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [found, setFound] = useState<ShotDetection[] | null>(null)
  const [picks, setPicks] = useState<string[]>([])
  const [queue, setQueue] = useState<Queued[]>([])
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null)
  const shot = useRef<Blob | null>(null)
  const byId = new Map(allCards.map((c) => [c.id, c]))
  const reviewing = !!found
  useEffect(() => { onReview?.(reviewing) }, [reviewing, onReview])

  const topPicks = (res: ShotDetection[]) => res.map((d) => d.candidates[0]?.card.id ?? '')
  const run = async (file: Blob, known?: ShotDetection[]) => {
    setBusy(true); setError(''); setFound(null)
    shot.current = file
    try {
      const res = known ?? await recognizeScreenshot(file, setCards, allCards)
      if (!res.length) throw new Error(NO_CARD)
      setFound(res)
      setPicks(topPicks(res))
    } catch (e) {
      setError((e as Error).message || String(e))
    } finally { setBusy(false) }
  }
  const runRef = useRef(run)
  useEffect(() => { runRef.current = run })

  // plusieurs captures : lecture de toutes, les sûres partent dans la liste, les douteuses en vérification
  const runBatch = async (files: Blob[]) => {
    setBusy(true); setError(''); setFound(null)
    const sure: ShotRead[] = [], doubtful: Queued[] = []
    let empty = 0, failed = 0
    for (let i = 0; i < files.length; i++) {
      setProgress({ done: i, total: files.length })
      try {
        const res = await recognizeScreenshot(files[i], setCards, allCards)
        if (!res.length) { empty++; continue }
        if (res.some((d) => isDoubtful(d.candidates, SHOT_DOUBT))) { doubtful.push({ blob: files[i], res }); continue }
        const cards = topPicks(res).flatMap((id) => (byId.get(id) ? [byId.get(id)!] : []))
        if (cards.length) sure.push({ cards, origins: originsOf([files[i]]) })
      } catch { failed++ }
    }
    setProgress(null)
    if (sure.length) onAdd(sure)
    const skipped = empty + failed
    if (skipped) setError(`${skipped} capture${skipped > 1 ? 's' : ''} sans carte repérée, ignorée${skipped > 1 ? 's' : ''}.`)
    setBusy(false)
    if (doubtful.length) setQueue((q) => [...q, ...doubtful])
  }
  const onFiles = (fs: Blob[]) => {
    if (fs.length > 1 && !busy && !found) void runBatch(fs)
    else setQueue((q) => [...q, ...fs.map((blob) => ({ blob }))])
  }

  // captures natives en file : une à la fois, quand rien n'est en cours de lecture ou de vérification
  useEffect(() => {
    if (busy || found || !queue.length) return
    const [next, ...rest] = queue
    // oxlint-disable-next-line react/set-state-in-effect -- file d'attente : une capture à la fois
    setQueue(rest)
    void runRef.current(next.blob, next.res)
  }, [queue, busy, found])

  // coller une capture (Ctrl+V sur PC)
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const item = [...(e.clipboardData?.items ?? [])].find((it) => it.type.startsWith('image/'))
      const f = item?.getAsFile()
      if (f) { e.preventDefault(); void runRef.current(f) }
    }
    window.addEventListener('paste', onPaste)
    return () => window.removeEventListener('paste', onPaste)
  }, [])

  const add = () => {
    const cards = picks.flatMap((id) => (id && byId.get(id) ? [byId.get(id)!] : []))
    onAdd([{ cards, origins: shot.current ? originsOf([shot.current]) : [] }])
    setFound(null)
  }

  // plusieurs captures d'un coup : chacune devient un booster
  const pick = usePhoneFiles({ kind: 'image', multiple: true, onFiles, onError: setError })
  const native = nativeOff ? null : <NativeCapture hidden={!!found} onBlob={(b) => setQueue((q) => [...q, { blob: b }])} />
  const waitingLabel = queue.length ? pendingLabel(queue.length) : ''
  const busyLabel = progress ? `Lecture ${progress.done + 1} / ${progress.total}…` : 'Lecture de la capture…'

  if (!found) {
    return (
      <>
      <div className="shot-bar">
        <button className={'btn' + (isNative ? '' : ' primary')} disabled={busy} onClick={pick.open}>
          <Icon name={busy ? 'sync' : 'upload'} />{busy ? busyLabel : pending ? 'Ajouter des boosters' : 'Choisir des captures'}
        </button>
        <span className="muted small shot-hint">ou colle-la ici (Ctrl+V)</span>
        {pick.input}
        {error && <p className="vimp-error"><Icon name="warn" />{error}</p>}
        {waitingLabel && <p className="muted small shot-hint-queue">{waitingLabel}</p>}
      </div>
      {native}
      </>
    )
  }

  const nOk = picks.filter(Boolean).length
  return (
    <>
    {native}
    <div className="card shot-panel">
      <h3><Icon name="cards" />{found.length} carte{found.length > 1 ? 's' : ''} repérée{found.length > 1 ? 's' : ''}</h3>
      {waitingLabel && <p className="muted small">{waitingLabel} après celle-ci.</p>}
      {error && <p className="vimp-error"><Icon name="warn" />{error}</p>}
      <p className="muted small">Vérifie chaque carte : les cartes surlignées sont incertaines.</p>
      <div className="bulklist">
        {found.map((d, i) => {
          const best = d.candidates[0]
          const doubt = isDoubtful(d.candidates, SHOT_DOUBT)
          const pick = picks[i] ? byId.get(picks[i]) : undefined
          return (
            <div key={i} className={'vimp-line' + (doubt ? ' doubt' : '')}>
              <img className="vimp-thumb" src={d.thumb} alt="" title="Carte sur la capture" />
              {pick ? <img className="vimp-thumb" src={cardImageUrl(pick)} alt="" title="Carte reconnue" /> : <span className="vimp-thumb" />}
              <span className="grow vimp-name">
                <CardSearchSelect label={`Carte ${i + 1}`} value={picks[i]} suggestions={d.candidates.map((c) => c.card)} cards={allCards} preferred={setCards} noneLabel="Ignorer cette carte"
                  onChange={(id) => setPicks((p) => p.map((v, k) => (k === i ? id : v)))} />
                {doubt && <span className="muted small"><b className="vimp-flag">À vérifier</b>{!best || best.dist > SHOT_DOUBT ? ` · peu ressemblante aux cartes de ${setName}` : ' · deux cartes proches'}</span>}
              </span>
            </div>
          )
        })}
      </div>
      <div className="row shot-actions">
        <button className="btn ghost" onClick={() => setFound(null)}>Annuler</button>
        <button className="btn primary" disabled={!nOk} onClick={add}><Icon name="plus" />{pending ? `Ajouter un autre booster (${pending + 1}e)` : 'Ajouter ce booster'}</button>
      </div>
    </div>
    </>
  )
}
