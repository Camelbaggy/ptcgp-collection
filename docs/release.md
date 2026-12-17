# Sortie d'une nouvelle extension

Marche à suivre pour qu'une nouvelle extension soit complète dans Holothèque le jour même :
cartes en français, images, logo, emblème, image du booster, taux, ajout de boosters et reconnaissance
des captures. Rédigée après la sortie de C2 « Légende des Océans d'Argent » (2026-12-16).

**Qui fait quoi.** Claude (un fil du projet) fait tout, en suivant ce document. Nicolas n'a que trois
gestes, tous facultatifs sauf le premier :

1. Donner la date de sortie dès qu'elle est annoncée (une ligne dans le projet suffit).
2. Le jour J, si les taux ne sont pas dans la base communautaire : envoyer une capture du tableau
   « Offering rates » de Bulbapedia (le site refuse les robots) et dire quelles cartes ne sortent pas
   des boosters (récompenses de mission).
3. Recharger l'appli et dire si quelque chose cloche.

Règles qui ne changent pas : aucune image ni page de Pokémon-Zone dans le dépôt (droits TPC, dépôt
public) ; les images sont téléchargées au déploiement ; ne jamais lancer `android-apk.yml` depuis un
fil (rien ici ne demande un APK : tout passe par la mise à jour dans l'appli).

## 0. Avant la sortie

- Mettre la date dans `public/data/releases.json` (`{ "name": "…", "date": "AAAA-MM-JJ" }`). Effets :
  l'accueil annonce l'extension, les notifications Android préviennent, et `update-sets.yml` vérifie la
  base communautaire **toutes les heures** de J à J+3 (`scripts/release-window.mjs`) au lieu d'une
  fois par jour.
- Programmer un rappel pour Claude à J 9 h (heure de Paris), puis à J 14 h et J 20 h.
- Les extensions sortent vers 2-3 h du matin (heure de Paris).

## 1. Sources, de la plus rapide à la plus lente

| Donnée | Source | Disponible | Lue par |
|---|---|---|---|
| Liste des cartes (anglais), raretés, booster, `entityId` | base communautaire flibustier `dist/cards.json` | J, matin ou soir | `update-sets.mjs` (robot) |
| Détails (PV, stade, type) | flibustier `dist/cards.extra.json` (via dotgg) | J+1 à J+5 | `update-sets.mjs` |
| Taux d'obtention | flibustier `dist/pullRates.json`, sinon Bulbapedia | J à J+5 | robot, sinon à la main |
| Noms français, types, logo | Poképédia (page de l'extension, API MediaWiki) | J | sonde (branche `debug/pocketmads`) |
| Noms français (fiable) | TCGdex | J+1 et plus | robot |
| Images françaises des cartes | Pokékalos `media.pokekalos.fr/img/jeux/pocket/extensions/<slug>/<n>.png` | J après-midi | `fetch-images.mjs` (déploiement) |
| Image du booster | Pokékalos `…/extensions/<slug>/boosters/<fichier>.png` | J | `fetch-pack-images.mjs` |
| Emblème du booster | Serebii `serebii.net/tcgpocket/emblems/…` | J | `fetch-emblems.mjs` |
| Cartes de la collection, en anglais | Pokémon-Zone (synchro dans l'appli) | J, très tôt | appli (extension provisoire) |

Le bac à sable de Claude ne joint ni Poképédia, ni Pokékalos, ni Serebii : pour vérifier une adresse
ou lire une page, pousser un script dans `.github/workflows/probe-pm.yml` de la branche
`debug/pocketmads` (il enregistre sa sortie dans `probe/out/` et la pousse sur la branche), puis
`git pull`. Uniquement des lignes d'état ou des données publiques, jamais de page Pokémon-Zone.

## 2. Jour J : le chemin normal (base communautaire)

1. Vérifier la base : `dist/sets.json` contient le code (ex. `C2`) et son `count` ;
   `dist/cards.json` contient `count` cartes de ce code.
2. Lancer le robot sans attendre : `gh api -X POST repos/Camelbaggy/ptcgp-collection/actions/workflows/update-sets.yml/dispatches -f ref=main`.
   - Si `cards.extra.json` est incomplet mais `cards.json` complet, le robot prend `cards.json`
     (noms anglais sans « ex », types de `provisional.json`). Si les deux sont incomplets, il attend
     (« Extension incomplète, attendue ») pour ne pas remplacer une extension provisoire complète.
   - Les cartes promo (`PROMO-X`) présentes dans `cards.json` mais pas dans `cards.extra.json` sont
     ajoutées aussi.
   - Une nouvelle extension est rangée avant les promos et SP1.
3. Le robot lance `tsc`, `vitest` et `build` sur les données mises à jour, puis ouvre la PR
   `auto/new-sets-<date>`. Si le test `data.test.ts` échoue (nom anglais là où un nom français existe
   déjà, ex. « Mareep / Wattouat ») : ajouter les noms à `NAME_FIX_BY_ID` de
   `src/lib/importers/nameFixes.ts` (promos) ou à `public/data/provisional.json` (extension), fusionner
   ce correctif, relancer le robot.
4. Sur la branche de la PR automatique, ajouter dans le même commit :
   - **Emblème** : `EMBLEMS` de `scripts/fetch-emblems.mjs` (`'<SET>-Unique': '<fichier>.png'`). Le nom
     du fichier se trouve sur la page Serebii des emblèmes, à côté du nom anglais de l'extension
     (C2 : `lugiaver.2emblem.png`).
   - **Image du booster** : table de `scripts/fetch-pack-images.mjs`
     (`'<SET>-Unique': '<slug>/boosters/<slug>.png'`), vérifier l'adresse avec la sonde.
   - **Slug Pokékalos** : `public/data/set-slugs.json` (le robot le déduit du nom français ;
     comparer avec l'adresse de la page Pokékalos de l'extension).
   - **Taux** : si la PR dit « taux ESTIMÉS », remplacer les lignes du booster dans
     `public/data/rates.json` par les taux Bulbapedia et retirer `ratesEstimated` du booster dans
     `boosters.json`. Le format est le **total par rareté** et par emplacement : taux par carte ×
     nombre de cartes **tirables** de cette rareté. Vérifier que chaque emplacement fait 100 % ; sinon
     des cartes ne sortent pas des boosters (C2 : Argent'Aile ★ et Lugia ★★★).
   - **Cartes de mission** : `boosterIds: []` dans `cards.json` et leur id dans `NOT_IN_BOOSTER` de
     `src/lib/data.test.ts`.
5. Attendre le `ci` de la PR, fusionner (merge commit), suivre `deploy.yml`
   (`gh run watch <id> -R Camelbaggy/ptcgp-collection`). Une erreur « No artifacts named github-pages »
   vient de GitHub Pages : relancer une fois les tâches en échec.
6. Lire le journal du déploiement : `Fetch card images … failed 0`, `emblems: written 1`,
   `packs`, `logos`, `fingerprints: N cards, 0 without image` (N doit compter les nouvelles cartes).
7. Prévenir Nicolas (recharger l'appli) ; fermer les PR automatiques plus anciennes devenues inutiles.

## 3. Jour J : si la base communautaire est en retard

L'appli sait vivre avec une **extension provisoire**, remplacée sans perte quand les vraies données
arrivent (mêmes identifiants `<SET>-<n>` et `<SET>-Unique`, exemplaires et boosters saisis conservés).

1. **Dès la sortie, sans rien faire** : la MAJ massive Pokémon-Zone de l'appli Android lit aussi
   l'extension suivante (`nextSetCodes`, C1 → C2) et crée une extension provisoire (noms anglais,
   images Pokémon-Zone). Les nouvelles promos d'une extension promo livrée sont ajoutées de la même façon.
2. **Noms français, types et logo** : lire la page Poképédia de l'extension avec la sonde
   (`api.php?action=parse&page=<titre>&prop=wikitext`), en tirer `public/data/provisional.json` :
   ```json
   { "sets": [{ "id": "C2", "name": "…", "nameEn": "…", "releaseDate": "2026-12-16",
                "localImages": true,
                "booster": { "id": "C2-Unique", "name": "…", "ratesFrom": "B2a-Unique" } }],
     "cards": [{ "id": "C2-1", "number": 1, "name": "Mystherbe", "rarity": "D1", "type": "Plante" }] }
   ```
   Retirer le balisage wiki des noms (`<small>d'Alola</small>` → « d'Alola »). Le logo vient tout seul
   (`fetch-logos.mjs` lit aussi ce fichier).
3. **Booster provisoire** (`booster`) : sans lui, l'extension n'apparaît pas dans l'ajout de boosters
   et les captures ne sont pas reconnues. `ratesFrom` = booster d'une extension de même taille et mêmes
   raretés (taux copiés, marqués estimés). Garder l'id que produira le robot (`<SET>-Unique` pour un
   booster unique).
4. **Images françaises** dès que Pokékalos les publie : ajouter le slug à `set-slugs.json` et
   `"localImages": true` ; le déploiement télécharge les images (`fetch-images.mjs --primary-only
   --cards public/data/provisional.json`), les empreintes de reconnaissance les incluent, et l'appli
   abandonne les images Pokémon-Zone.
5. L'extension provisoire n'est **jamais synchronisée par Drive** : chaque appareil la refait depuis
   `provisional.json` (chargé quand la version des données change).
6. Quand le chemin normal (section 2) passe, l'extension livrée remplace la provisoire. On peut
   laisser l'entrée dans `provisional.json` tant que `cards.extra.json` est incomplet (le robot y
   prend noms et types), puis la retirer.

## 4. Les jours suivants

- Le robot repasse toutes les heures jusqu'à J+3, puis une fois par jour à partir de 5 h 15 : il
  traduit les noms restés en anglais (TCGdex) et ouvre une PR si besoin ; la fusionner quand ses
  vérifications passent.
- Quand `cards.extra.json` est complet : vider l'extension de `provisional.json`. Le stade des cartes
  importées depuis `cards.json` reste vide (le robot ne réécrit pas les cartes existantes) : le compléter
  à la main si un écran en a besoin.
- Mettre à jour `releases.json` avec la prochaine date connue.

## 5. Vérification dans l'appli

Après rechargement (bandeau « Nouvelle version ») : Collection › l'extension (noms français, images,
logo, rangée après la précédente) ; Ajouter › 1 booster (l'extension et son booster avec emblème et
image) ; une capture de fin d'ouverture reconnue ; Accueil « À ouvrir en premier » sans « taux
estimés ».
