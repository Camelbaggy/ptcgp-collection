#!/usr/bin/env node
// Download PTCGP card images, resize to <=300px wide, convert to webp.
// Output: public/cards/<setId>/<cardId>.webp   (cardId = "<setId>-<number>", e.g. A1-1, P-A-5)
// Skips files that already exist. Needs `sharp` (npm i -D sharp, or SHARP_PATH=/path/to/node_modules/sharp).
//
// Usage:
//   node scripts/fetch-images.mjs --all
//   node scripts/fetch-images.mjs --all --cards public/data/cards.json   (ids from the app data; used by CI)
//   --strict : exit 2 if some images failed (default: summary only)
//   node scripts/fetch-images.mjs A1 A2a B4b P-A         # specific sets (promos: P-A, not PROMO-A)
//   options: --width 300 --quality 60 --concurrency 6 --lang fr --quality-effort 5
//            --base https://assets.tcgdex.net   --dataset <url or local cards.json> --out public/cards
import { mkdir, readFile, stat, writeFile } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { loadSharp, sleep, FETCH_TIMEOUT_MS } from './lib/common.mjs'

const POLITE_PAUSE_MS = 50
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const sharp = loadSharp()

const args = process.argv.slice(2)
const opt = (name, def) => { const i = args.indexOf(`--${name}`); return i >= 0 ? args.splice(i, 2)[1] : def }
const flag = (name) => { const i = args.indexOf(`--${name}`); if (i >= 0) args.splice(i, 1); return i >= 0 }
const all = flag('all')
const width = Number(opt('width', 300))
const quality = Number(opt('quality', 60))
const effort = Number(opt('quality-effort', 5))
const concurrency = Number(opt('concurrency', 4))
const lang = opt('lang', 'fr')
const base = opt('base', 'https://assets.tcgdex.net')
const dataset = opt('dataset', 'https://raw.githubusercontent.com/flibustier/pokemon-tcg-pocket-database/main/dist/cards.json')
const strict = flag('strict')
// --primary-only : Pokekalos (français) seulement, pour une extension provisoire (pas d'image anglaise mise en cache)
const primaryOnly = flag('primary-only')
// Optional 2nd source, e.g. FALLBACK_URL_TEMPLATE='https://host/{set}/{n3}.webp' ({set} {num} {n3}); tried after TCGdex.
const fallbackTpl = process.env.FALLBACK_URL_TEMPLATE
// Primary source: Pokekalos (French), https://www.media.pokekalos.fr/img/jeux/pocket/extensions/<set-slug>/<number>.png
const slugs = JSON.parse(await readFile(resolve(root, 'public/data/set-slugs.json'), 'utf8').catch(() => '{}'))
const outDir = resolve(root, opt('out', 'public/cards'))
const wanted = new Set(args.filter((a) => !a.startsWith('--')).map((s) => s.toUpperCase()))
if (!all && !wanted.size) { console.error('Give set ids or --all'); process.exit(1) }

// Card source: --cards public/data/cards.json (app format {id,setId,number}) or the public dataset.
const cardsFile = opt('cards', null)
const toSetId = (code) => (/^PROMO-/i.test(code) ? `P-${code.slice(6).toUpperCase()}` : code)
const exists = (f) => stat(f).then((s) => s.size > 0, () => false)

async function loadDataset() {
  if (/^https?:/.test(dataset)) {
    const r = await fetch(dataset)
    if (!r.ok) throw new Error(`dataset HTTP ${r.status}`)
    return r.json()
  }
  return JSON.parse(await readFile(resolve(dataset), 'utf8'))
}

async function download(urls) {
  for (const url of urls) {
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        const r = await fetch(url, { signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) })
        if (r.status === 404) break
        if (!r.ok) throw new Error(`HTTP ${r.status}`)
        return Buffer.from(await r.arrayBuffer())
      } catch (e) {
        if (attempt === 2) throw e
        await sleep(500 * (attempt + 1))
      }
    }
  }
  return null
}

const parsed = cardsFile ? JSON.parse(await readFile(resolve(cardsFile), 'utf8')) : await loadDataset()
// provisional.json : { sets, cards: [{ id: 'C2-1', number }] }
const raw = Array.isArray(parsed) ? parsed : parsed.cards ?? []
const jobs = raw
  .filter((c) => Number.isInteger(c.number) && c.number !== 0) // negative numbers (SP1--1) exist on Pokekalos only
  .map((c) => ({ setId: c.setId ?? (c.set ? toSetId(c.set) : String(c.id).replace(/-[^-]+$/, '')), number: c.number }))
  .filter((j) => all || wanted.has(j.setId.toUpperCase()))
const missingSets = [...wanted].filter((w) => !jobs.some((j) => j.setId.toUpperCase() === w))
if (missingSets.length) console.warn('Unknown sets:', missingSets.join(', '))

let done = 0, skipped = 0, failed = [], bytes = 0, written = 0
const queue = [...jobs]
async function worker() {
  for (let j; (j = queue.shift()); ) {
    const id = `${j.setId}-${j.number}`
    const file = join(outDir, j.setId, `${id}.webp`)
    if (await exists(file)) { skipped++; continue }
    const n = String(j.number).padStart(3, '0')
    const urls = j.number < 0 || primaryOnly ? [] : [lang, 'en'].filter((v, i, a) => a.indexOf(v) === i)
      .map((l) => `${base}/${l}/tcgp/${j.setId}/${n}/high.webp`)
    if (slugs[j.setId]) urls.unshift(`https://www.media.pokekalos.fr/img/jeux/pocket/extensions/${slugs[j.setId]}/${j.number}.png`)
    if (fallbackTpl && j.number > 0 && !primaryOnly) urls.push(fallbackTpl.replaceAll('{set}', j.setId).replaceAll('{num}', j.number).replaceAll('{n3}', n))
    try {
      const src = await download(urls)
      if (!src) { failed.push(id); continue }
      const out = await sharp(src).resize({ width, withoutEnlargement: true })
        .webp({ quality, effort }).toBuffer()
      await mkdir(dirname(file), { recursive: true })
      await writeFile(file, out)
      bytes += out.length; written++
    } catch (e) { failed.push(`${id} (${e.message})`) }
    await sleep(POLITE_PAUSE_MS) // courtesy pause between two images of the same worker
    if (++done % 50 === 0) console.log(`${done} done...`)
  }
}
await Promise.all(Array.from({ length: concurrency }, worker))
console.log(`written ${written} (${(bytes / 1048576).toFixed(1)} MB, avg ${written ? Math.round(bytes / written / 1024) : 0} KB), skipped ${skipped}, failed ${failed.length}`)
if (failed.length) { const per = {}; for (const id of failed) { const s = id.replace(/-[^-]*$/, ''); per[s] = (per[s] || 0) + 1 } console.log('failed per set:', JSON.stringify(per)); console.log('failed:', failed.slice(0, 40).join(', ')); if (strict) process.exitCode = 2 }
