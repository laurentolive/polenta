# GH480 — Design

Spec : `specs/GH480.md`. Renderer partagé desktop / web : aucun code propre au web, sauf la liste
blanche des channels (`web-server/channel-policy.ts`).

## 1. Barre d'activité et choix du panneau (sprint 1)

### 1.1 Identifiants

- `Panel` (`components/layout/AppLayout.tsx`) gagne `'versions'` (Versions produit).
- L'id `'version'` est **conservé** pour Modifications : l'ordre et le masquage enregistrés (GH56,
  `polenta.activityBarLayout`) restent valables sans migration.
- `ActivityBar.tsx` `PANELS` : `{ id: 'versions', icon: <Package/>, labelKey: 'layout.activityBar.productVersions' }`
  inséré juste avant `{ id: 'version', icon: <GitBranch/>, labelKey: 'layout.activityBar.modifications' }`.
  Libellés fr : « Versions produit », « Modifications ». La clé `layout.activityBar.version` disparaît.

### 1.2 Ordre personnalisé (`activityBarLayout.ts`)

`applyOrder` ajoute aujourd'hui en fin de barre les panneaux absents de l'ordre enregistré. Nouvelle
règle générique : un panneau absent est inséré **juste avant son successeur dans l'ordre par défaut**
s'il est placé, sinon en fin. `versions` se retrouve donc juste avant `version` pour un ordre enregistré
avant GH480. Les autres panneaux ajoutés plus tard suivent la même règle (plus naturelle que « en fin »).
Rien à faire pour le masquage : `versions` n'est pas dans `hidden`.

Alternative rejetée : migration de la clé localStorage — inutile avec la règle générique.

### 1.3 `deducePanel`

- `isProductVersionsPath(p)` et `/revalidation` → `'versions'`.
- `/graph`, `/diff`, `/version-diff`, `/versioning`, `/local-impact`, `/baseline`, `/to-publish` → `'version'`.

### 1.4 Dernière route par panneau (`AppLayout`)

- `lastVersionRoute` reste pour Modifications ; nouveau `lastProductRoute` pour Versions produit, même
  remise à zéro au changement de projet.
- `handleSelectPanel` :
  - `'versions'` : dernière route produit (`router.history.push(pathname+search)`), sinon `/versions` ;
  - `'version'` : dernière route Modifications (cas existants, plus `/to-publish`), sinon **`/graph`**
    (remplace le défaut GH289 `/versions`).
- `Sidebar.tsx` : `'versions'` → `<ProductVersionsSidebar>` ; `'version'` → `<VersionPanel>` (renommé
  dans l'interface seulement : le fichier garde son nom pour limiter le diff).

### 1.5 Onglets, terminal

- `TabsContext.tsx` : `PANEL_LABEL_KEYS.versions`, et `TITLE_OVERRIDE_KEYS` → `layout.activityBar.modifications`
  pour les routes de Modifications (dont `/to-publish`) ; `/revalidation` → `productVersions`.
- `terminal/terminalShortcut.ts` : `VERSION_ROUTES` retire `/revalidation` et ajoute `/to-publish`. Pour ne
  plus dupliquer la liste, il s'appuie sur `deducePanel(p) === 'version'` (une seule source).

### 1.6 Contenu des panneaux

- **Nouveau `components/sidebar/ProductVersionsSidebar.tsx`** : en-tête « Versions produit » + cadenas,
  entrée « Impact à vérifier » (déplacée depuis `VersionPanel`), `ProductVersionsPanel`.
- **`VersionPanel`** : retire le bouton `Package`, la branche `isProductView`, l'entrée revalidation ;
  ajoute le bouton « À publier » (`FileDiff`, `data-testid="version-to-publish-button"`) en tête de la
  rangée de boutons ; titre par défaut `sidebar.version.title` = « Modifications ».
- `VersionRepoFolder` : libellé de la section non stagée → « Fichiers modifiés » (clé i18n existante
  modifiée, testids inchangés).

## 2. API « à publier » (sprint 2)

### 2.1 Main

`GitBackend` (`main/git/git-backend.ts`) : nouvelle méthode
`diffWorktree(base: string): Promise<{ path; status: 'A'|'M'|'D'; added: number|null; removed: number|null }[]>`
— `git diff --no-renames -z --numstat <base>` + `--name-status` (deux processus, même base) : arbre
de travail comparé à un commit, **commits et modifications non commitées confondus**. Les fichiers non
suivis (`status()` `index === '?'`) s'ajoutent en `A`, `added` = nombre de lignes (fichier texte) ou
`null` (binaire). Binaires : numstat `-` → `null`.

`SyncService.publishChanges(repoPath): Promise<PublishChanges>` :

```ts
interface PublishChanges {
  base: string | null          // sha du point de départ ; null = pas d'intégration résolue
  integrationBranch: string
  files: { path: string; marker: 'A'|'M'|'D'; added: number|null; removed: number|null }[]
}
```

1. `integrationBranch = git.getIntegrationBranch(repoPath)` ; `integ = resolve(refs/heads/<int>)`
   (repli `refs/remotes/origin/<int>`), `head = resolve(HEAD)`.
2. `base = mergeBases(integ, head)[0] ?? integ` ; dépôt sans commit : `base = null` → tout le statut en `A`.
3. `files = diffWorktree(base)` + non suivis, triés par chemin.

Fichiers ignorés exclus (comme `status`). Lecture seule, pas de verrou d'écriture.

IPC `sync:publish-changes` (`ipc/index.ts`), `api.sync.publishChanges` (`packages/api-client` :
`types.ts`, `ipc-client.ts`), channel web exposé avec l'argument 0 gardé par `path-guard`
(`channel-policy.ts`, deux listes). Le contenu d'un fichier réutilise **`sync:diff-element`**
(`diffElement(repo, file, base, null)` : base → disque), déjà exposé.

### 2.2 Choix rejetés

- `diffBetween(base, HEAD)` + `status()` combinés côté renderer : deux sources à réconcilier (fichier
  commité puis remis comme à la base sur le disque) — `git diff <base>` donne directement l'état final.
- Base = tête de l'intégration : ferait apparaître à l'envers les commits poussés par l'équipe (spec §5.1).

## 3. Vue « À publier » (sprint 2)

### 3.1 Fichiers

- `routes/to-publish.tsx` : route `/to-publish` (`projectId`), `ViewHeader` titre « À publier ».
  `routeTree.gen.ts` régénéré par le plugin.
- `components/topublish/ToPublishView.tsx` : la vue (réutilisée par la fenêtre Publier).
- `components/topublish/useToPublish.ts` : périmètre et données.
- `components/topublish/FileSection.tsx` : un fichier (en-tête collant + diff paresseux).

### 3.2 Données (`useToPublish(projectId)`)

- Repos : `useModificationMode(projectId).pendingRepos` — exactement les repos que Publier publiera
  (mêmes requêtes `sync:status` dédupliquées).
- Par repo : `useQuery(['sync:publish-changes', repoPath, signature])`, où `signature` = statut du repo
  (branche + chemins + marqueurs, déjà relu toutes les 3 s) : relu seulement quand le statut change.
- Contenu d'un fichier : `useQuery(['sync:diff-element', repoPath, path, base, null])`, `enabled`
  seulement quand la section est visible (± une hauteur d'écran, `IntersectionObserver` `rootMargin`)
  **et** dépliée. `staleTime: 0` mais **pas** de `refetchInterval` : la requête est invalidée quand la
  ligne du fichier change dans `publishChanges` (`added`/`removed`/marqueur) ou après un enregistrement.
- Fichiers de l'application : `isAppMaintainedFile(path)` (`@polenta/types`, déjà utilisé par l'édition)
  → sous-groupe en fin de repo, repliés par défaut.
- Titre d'un objet : index déjà chargé (`useElementIndex` / ElementNavContext : id → titre) par chemin
  `requirements/<ID>.yaml` / `tests/<ID>.yaml` etc. ; à défaut le chemin. Fichier supprimé : l'ID tiré du
  nom de fichier.

### 3.3 Mise en page

- Grille deux colonnes : gauche redimensionnable (`polenta:toPublishListWidth`, défaut 280 px), droite =
  **un seul conteneur défilant**. Chaque `FileSection` : en-tête `sticky top-0`, `id`/`data-file` pour le
  défilement ; clic à gauche → `scrollIntoView({ block: 'start' })`.
- Surlignage à gauche : `IntersectionObserver` sur les en-têtes, le premier dont le haut est dans le
  premier quart du conteneur est le « courant ».
- Repli : état local `Set<string>` ; > 50 fichiers → tous repliés à l'ouverture ; « Tout replier /
  déplier », bascule Raw / Rendu globale (préférence `diffPrefs`, partagée avec `/diff`).
- Section non visible : hauteur réservée (dernière hauteur mesurée, sinon 120 px) pour un défilement
  stable.

### 3.4 `FileDiffView` en mode intégré

Nouveaux props (tous facultatifs, comportement de `/diff` inchangé par défaut) :

| Prop | Effet |
|---|---|
| `fit` | Hauteur selon le contenu : pas de `h-full`/`overflow` dans `TreeDiffView`, `RawDiffView` (CodeMirror sans `height: 100%`), `DrawioFileDiffView` ; pas de règle de vue d'ensemble ni de navigation `F7` (le conteneur commun défile). |
| `header={false}` | Pas de sous-en-tête interne : la section fournit le sien (mode et options globaux). `mode` et `hideUnchanged` passent en props contrôlés. |
| `onDirtyChange(dirty)` | Remplace `useRegisterTabDirty` (qui suppose une seule instance par onglet : la dernière écrase les autres). La vue agrège et appelle `useRegisterTabDirty(anyDirty)` une fois. |
| `saveShortcut: 'window' \| 'focus'` | `'focus'` : `Ctrl+S` n'enregistre que si le focus est dans la section. |
| `controlsRef` | Expose `save()`, `discard()`, `dirty` à l'en-tête de section (boutons Enregistrer / Annuler / Recharger). |

L'édition elle-même (brouillon, `saveWorkingFile` avec contrôle `changed`, « Recharger ») est
**celle de GH222 §12, inchangée** : l'Avant est la base (merge-base), donc « ← Rétablir » ramène à
l'intégration (spec §5.4). Repo en lecture seule (`useVersioning().isReadonly` pour la racine,
`readonly` du nœud pour un composant) → `editable={false}` (nouveau prop qui force la lecture seule).

### 3.5 Rafraîchissement d'un fichier en cours d'édition

Le brouillon garde sa `baseline` : une relecture de `diff-element` ne le perd pas (comportement
existant). La section affiche « Recharger » quand `contents.newContent !== draft.baseline`
(fichier changé sur le disque) — détection ajoutée à `FileDiffView` (aujourd'hui seulement à l'échec
`changed` de l'enregistrement).

## 4. Fenêtre Publier (sprint 3)

- `ModificationControl.tsx` : le popover de titre (`showPublishPopup`) devient `PublishDialog` (nouveau
  `components/layout/PublishDialog.tsx`), fenêtre modale `fixed inset-0` fond assombri, boîte
  `w-[90vw] h-[90vh]` ; bandeau = contenu actuel du popover (avertissements GH133, case, Désigner GH106,
  titre, repos, note des parents, boutons) ; corps = `<ToPublishView embedded onDirtyCount={…} />`.
- `title` reste dans l'état de `ModificationControl` : conservé à la fermeture, vidé après publication
  réussie (déjà le cas) et au changement de projet (ajout).
- Publier désactivé si `dirtyCount > 0`, message `layout.modificationControl.unsavedEdits`. Fermeture
  (Échap, Annuler, clic sur le fond) avec `dirtyCount > 0` → `confirm` interne (pas de
  `window.confirm`, convention §19.8b) : « Abandonner les modifications non enregistrées ? ».
- `submitPublish` inchangé ; les popovers d'erreur / conflit restent des `PublishPopover` ancrés au
  bouton.
- `/to-publish` ouverte dans un onglet et la fenêtre : deux instances, mêmes requêtes (dédupliquées) ;
  brouillons propres à chaque instance (clé `useTabDraft` incluant l'onglet, inchangé).

## 5. Fichiers modifiés (récapitulatif)

| Fichier | Sprint | Changement |
|---|---|---|
| `renderer/components/layout/AppLayout.tsx` | 1 | `Panel`, `deducePanel`, routes mémorisées, `handleSelectPanel` |
| `renderer/components/layout/ActivityBar.tsx` | 1 | entrées `versions` / `version` |
| `renderer/components/layout/activityBarLayout.ts` (+ test) | 1 | insertion avant le successeur |
| `renderer/components/layout/Sidebar.tsx` | 1 | panneau `versions` |
| `renderer/components/sidebar/ProductVersionsSidebar.tsx` | 1 | nouveau |
| `renderer/components/sidebar/VersionPanel.tsx` | 1 | contenu Modifications, bouton À publier |
| `renderer/contexts/TabsContext.tsx` | 1 | libellés d'onglets |
| `renderer/components/terminal/terminalShortcut.ts` | 1 | routes du terminal via `deducePanel` |
| `renderer/i18n/locales/fr.json` | 1–3 | libellés |
| e2e qui cliquent `[title="Version"]` | 1 | « Modifications » ou « Versions produit » selon la route visée |
| `main/git/git-backend.ts`, `main/services/sync.service.ts`, `main/ipc/index.ts` | 2 | `diffWorktree`, `publishChanges`, IPC |
| `packages/api-client/src/{types,ipc-client}.ts`, `web-server/channel-policy.ts` | 2 | API, channel web |
| `renderer/routes/to-publish.tsx`, `renderer/components/topublish/*` | 2 | vue |
| `renderer/components/diff/FileDiffView.tsx`, `RawDiffView.tsx`, `treediff/TreeDiffView.tsx`, `DrawioFileDiffView.tsx` | 2 | mode intégré |
| `renderer/components/layout/ModificationControl.tsx`, `PublishDialog.tsx` | 3 | fenêtre Publier |
| `specs/SPEC-ELECTRON-DESKTOP.md`, `SPEC-FORKS-BRANCHES-BASELINES.md`, `SPEC-INDEX.md` | 3 | mises à jour SPEC |

## 6. Sprints

1. **Panneaux** — §1 ; e2e `gh480-panels.spec.ts` ; mise à jour des e2e existants (titre « Version »).
2. **Vue À publier** — §2, §3 ; tests vitest de `publishChanges` (repo git réel temporaire, scénario
   de la spec §5.1) ; e2e `gh480-to-publish.spec.ts`.
3. **Fenêtre Publier** — §4 ; e2e `gh480-publish-dialog.spec.ts` ; adaptation des e2e qui publient
   (`support/ui.ts` `publish()`) ; mises à jour SPEC.
