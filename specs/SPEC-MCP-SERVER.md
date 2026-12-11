# SPEC-MCP-SERVER — Serveur MCP Polenta

> Introduit par T122 (sprints 1-4). Documente le point d'entrée du serveur MCP stdio
> exposé par `apps/desktop`, tous les tools qu'il expose (contrats entrée/sortie), et
> le mécanisme de génération/régénération d'`AGENTS.md`/`.mcp.json`.

---

## 1. Vue d'ensemble

Le serveur MCP donne à un agent IA externe (Claude Code, Cursor, Codex, Copilot,
Gemini CLI…) une interface programmatique sur un projet Polenta, en couche fine
au-dessus du **même noyau de services** que l'app Electron (`main/services/*` —
`SchemaService`, `RequirementsService`, `TestsService`, `CampaignsService`,
`WorkspaceTreeService`…), sans dupliquer leur logique (génération d'ID, résolution
d'`objectTypeRef`, validation des champs requis, format des fichiers).

- **Transport** : stdio (JSON-RPC), pas de port HTTP — cohérent avec
  `SPEC-ELECTRON-DESKTOP.md` §1 règle 1 ("Pas de serveur HTTP"). Process Node.js
  autonome, lancé à la demande par le client MCP, indépendant du process Electron
  principal (n'appelle jamais `app.whenReady()`, n'ouvre aucune `BrowserWindow`).
- **Scoping** : un repo fixe par instance — `--repo <path>` au démarrage. Un agent
  connecté ne voit/modifie qu'un seul projet Polenta à la fois.
- **Aucun commit/push automatique** — comme le reste de Polenta (`SPEC-ELECTRON-
  DESKTOP.md` §1 règle 3), les tools écrivent sur le filesystem sans jamais committer ;
  l'utilisateur committe/publie explicitement ensuite depuis l'app.
- **Respect des nœuds `readonly: true`** — tout tool d'écriture (import massif,
  mutation de schéma) refuse d'écrire dans un nœud marqué `readonly: true`.
- **Dry-run obligatoire pour l'import massif** — `bulk_import_*` valide et prévisualise
  par défaut (`dryRun: true`), n'écrit qu'avec `dryRun: false` explicite. Même règle pour
  `create_links`/`delete_links` (GH16, §4.4) et pour toutes les écritures de la vue Suivi
  (GH18, §4.5).
- **Enforcement EARS/cohérence** : hors scope (statu quo) — sauf la vérification EARS
  spécifique aux champs `validator: EARS` dans `bulk_import_*` (cf. §4.1), les autres
  règles de `CLAUDE.md` §"Règles de cohérence" restent documentées dans `AGENTS.md`,
  pas enforcées par le serveur.

---

## 2. Point d'entrée

### 2.1 Développement (monorepo source)

```bash
pnpm --filter @polenta/desktop run mcp-server -- --repo <path> [--workspace <path>]
```

Équivalent : `tsx src/mcp-server/dev-entry.ts --repo <path> [--brand <id>]`. Suppose un `node`
sur le PATH (déjà requis pour `pnpm`/le développement de ce repo). GH49 : `dev-entry.ts` pose
la marque (`--brand`, sinon `POLENTA_BRAND`, sinon `polenta`) via `scripts/register-brand.ts`
avant de charger `index.ts` — les services lisent `BRAND` (`src/shared/brand.ts`) dès leur
chargement, et sous `tsx` il n'y a pas de `define` de build. Lancer `index.ts` directement
sous `tsx` échoue (« marque non injectée »).

### 2.2 Arguments / variables d'environnement

| Paramètre | CLI | Variable d'env | Obligatoire | Comportement si absent |
|---|---|---|---|---|
| Repo produit ciblé | `--repo <path>` | `POLENTA_REPO_PATH` | Oui | `process.exit(1)`, message sur **stderr uniquement** (jamais stdout — canal réservé au protocole MCP) |
| Racine workspace multi-repo | `--workspace <path>` | `POLENTA_WORKSPACE_DIR` | Non | Détection (GH447, §2.3) : dossier parent dont `.polenta/workspace.yaml` a pour `rootRepo` ce repo (ou `selfContained` sur le repo lui-même) ; sinon mode mono-repo. Si fourni mais introuvable, avertissement stderr + repli mono-repo (pas un échec) |
| Utilisateur Polenta (GH18) | `--user <login>` | `POLENTA_USER` | Non | Scope **partagé** seulement pour les tools de la vue Suivi (§4.5). Valeur hors `^[A-Za-z0-9][A-Za-z0-9._-]*$` ou contenant `..` → `process.exit(1)`, message stderr. Même login que l'app (nom du fichier `.{login}.pref`). `.mcp.json` généré par l'app ne le pose pas. |

CLI prioritaire si les deux mécanismes sont fournis pour un même paramètre.

### 2.3 Mode mono-repo (workspace absent)

GH447 — le `.mcp.json` généré ne passe que `--repo .` : sans `--workspace`, le serveur reconnaît le
workspace dont ce repo est la racine (`mcp-server/workspace-detect.ts`) ; le mode mono-repo ne
s'applique qu'à un repo hors workspace.

Sans workspace, `resolveComponentRepoPath()` ne route jamais vers un vrai
composant **en repo séparé** (nom de montage d'une dépendance de `polenta-repo.yaml`) — seuls `root`
et les composants **locaux** (T113/T123, même repo, imbriqués ou non) sont correctement gérés. Avec
`--workspace`, le serveur lit le cache existant
(`<workspaceDir>/.polenta/tree.cache.yaml`) **sans jamais appeler
`buildTree()`/`openWorkspace()`** (qui peuvent déclencher un clone réseau implicite) —
si le cache est absent, repli silencieux en mode mono-repo (avertissement stderr).

### 2.4 Packaging (app Electron installée, hors monorepo source)

Le point d'entrée doit rester invocable depuis une app Electron packagée
(`electron-builder`), sans dépendre de `pnpm`/`tsx`/Node système sur le poste de
l'utilisateur final :

- **Bundle autonome** : `pnpm --filter @polenta/desktop run build:mcp-server`
  (`scripts/build-mcp-server.ts`, API esbuild, `bundle`/`platform: node`/`format: cjs`) produit
  `out/mcp-server/index.cjs` — un seul fichier CJS, sans dépendance à `tsx`. La marque du build
  (GH49, `POLENTA_BRAND`) y est figée en `define __POLENTA_BRAND__` : le serveur packagé lit les
  comptes (service keytar) de sa marque ; `scripts/package.ts` refuse de packager un bundle MCP
  construit pour une autre marque que l'app. Deux substitutions au bundling :
  - `electron` est **alias-é** vers `src/mcp-server/electron-shim.ts` (objet qui lève
    une erreur explicite si `app`/`shell`/`BrowserWindow` sont réellement invoqués —
    jamais le cas dans les tools MCP de ce ticket, cf. §7 "Limitations connues").
    Évite un `Cannot find module 'electron'` au chargement du bundle packagé (hors
    process Electron, le vrai module `electron` n'est pas résolvable).
  - `keytar` (addon natif `.node`, non bundleable en un seul fichier JS) reste
    `--external`, résolu au runtime par la remontée standard de `node_modules`.
- **`electron-builder.config.ts`** (GH49, ex-`electron-builder.yml`) : `out/mcp-server/**/*` est exclu de `files` (donc de
  `app.asar`) et copié via `extraResources` vers `resources/mcp-server/` — doit
  rester un fichier ordinaire sur disque, lançable comme process séparé. `keytar`
  est copié séparément vers `resources/mcp-server/node_modules/keytar` pour que
  `require('keytar')` le retrouve par résolution Node standard depuis ce dossier.
- **Lancement en build packagé** (`main/services/mcp-launch.util.ts::
  resolveMcpServerLaunchConfig()`, `app.isPackaged === true`) : `command:
  process.execPath` (le binaire Electron packagé lui-même), `args: [
  <resourcesPath>/mcp-server/index.cjs, '--repo', '.']`, `env: {
  ELECTRON_RUN_AS_NODE: '1' }` — fait tourner le binaire Electron packagé comme un
  Node.js ordinaire, sans dépendre d'un Node.js système sur le poste utilisateur
  final (souvent absent, contrairement à un poste de développement).
  Depuis GH26 (installeur NSIS par utilisateur au lieu de l'exe portable), `process.execPath`
  et `resourcesPath` sont stables : `%LOCALAPPDATA%\Programs\<executableName>\…` (`polenta` pour la marque par défaut), inchangés d'une mise
  à jour à l'autre — le `.mcp.json` généré reste valide après une mise à jour auto (l'exe
  portable s'extrayait au contraire dans un dossier temporaire).
- **Lancement en dev** (`app.isPackaged === false`) : `command: 'node'`, `args: [
  <appPath>/node_modules/tsx/dist/cli.mjs, <appPath>/src/mcp-server/dev-entry.ts,
  '--brand', <BRAND.id>, '--repo', '.']`, résolu via `app.getAppPath()` (GH49 : argument
  `--brand` plutôt qu'un bloc `env`, que certains clients MCP substituent à tout
  l'environnement). Un `.mcp.json` de dev antérieur à GH49 (qui lance `index.ts`) est à
  supprimer pour être régénéré à l'ouverture du projet.

**Vérification effectuée (T122 sprint 4)** : le bundle esbuild démarre et répond
correctement à un vrai client MCP (`get_schema`, découverte des 12 tools) à la fois
lancé via `node out/mcp-server/index.cjs` (Node système) et via
`ELECTRON_RUN_AS_NODE=1 node_modules/electron/dist/electron.exe
out/mcp-server/index.cjs` (reproduit exactement le mécanisme packagé, sans nécessiter
un build `electron-builder` complet). **Non vérifié dans cet environnement** : un
build `electron-builder` de bout en bout (génération de l'installeur, exécution du
binaire installé) — nécessiterait un temps d'exécution et des outils de signature/
téléchargement (winCodeSign) hors de portée raisonnable de cette session ; la
configuration (`extraResources`, résolution `process.resourcesPath`) suit le
mécanisme standard `electron-builder` documenté, mais reste à valider une fois sur
une vraie installation par l'humain avant une première release packagée.

---

## 3. DI headless (`mcp-server/container.ts`)

`createMcpContainer(repoPath, workspaceDir?)` construit **exactement les mêmes
classes** que `main/container.ts::createContainer()` pour la partie schéma/exigences/
tests/campagnes (`AuthService`, `GitService`, `SyncService`, `PolentaRepoService`,
`WorkspaceTreeService`, `SchemaService`, `RequirementsIndexService`,
`TestsIndexService`, `RequirementsService`, `TestsService`, `CampaignsService`,
`TreeService`) — sans `RepoWatcherService` (chokidar, inutile pour un process à appels
ponctuels) ni les autres services hors périmètre (`ReviewsService`, `TraceabilityService`,
`DashboardsService`, `ExportService`, `WorkspaceService`,
`BaselineService`, `InterfaceComplianceService`, `SavedQueriesService`,
`DashboardSeedService`).

**GH180 / GH361 : `TreeService`.** T138 l'avait ajouté pour inscrire chaque objet créé dans
`.polenta/trees/<nœud>/<type>.yaml` ; depuis GH180, l'app complète l'arbre à la lecture avec les
objets non classés : créer un objet n'écrit plus l'arbre, côté app comme côté MCP
(`SPEC-ELECTRON-DESKTOP.md` §22.4). GH361 le reconstruit (`tree`), branché comme dans l'app
(`indexObjectLister` exigences + tests + issues, `serviceTitleAdopter`), pour les outils de
rangement en dossiers (§4.12) — il n'écrit toujours rien à la création d'un objet.

Synchrone (pas de `createContainer()` async) — pas de fenêtre à ouvrir, pas d'attente
`app.whenReady()`.

**GH18 / GH74** : le container construit aussi `TraceabilityService`, `DashboardsService`,
`SavedQueriesService`, `GraphService` (**sans cache**), `DashboardLibraryService`,
`ScriptEngineService` (worker QuickJS) et `SuiviService`, et expose `user` —
`DashboardSeedService` et `SuiviUpdatesService` restent exclus (seeds et bandeau propres à
l'app). `TraceabilityService` n'est appelé que via `computeCoverage` (pur).

**GH16** : `McpContainer` expose aussi `reqIndex`/`testsIndex`, pour que `create_links`
puisse invalider ces index quand un ID est introuvable (pas de watcher dans ce process).

**Limitation connue documentée** : `AuthService`/`SyncService` sont construits (requis
transitivement) mais aucun tool de ce ticket n'appelle une méthode qui touche
`app.getPath`/`keytar` (lecture seule, pas de clone/push/pull/commit/token). Ceci
repose sur le comportement actuel du code (pas d'appel agressif dans un constructeur),
pas sur une garantie de type — cf. §7.

**GH44 — `HostContext` headless** : les services ne lisent plus `app.getPath('userData')` ni
`keytar` directement ; ils reçoivent un `HostContext` (`main/host/host-context.ts` :
`userDataDir`, `tokenStore`, `machineConfig`, `deviceLabel`, `openExternal?`). Le serveur MCP
passe `mcpHostContext` (`mcp-server/container.ts`) dont `userDataDir` et `tokenStore` lèvent une
erreur explicite : la limitation ci-dessus n'est plus silencieuse — un accès futur échoue au lieu
d'écrire dans le dossier courant. Le même mécanisme sert au serveur web (`SPEC-WEB.md`), qui
fournit un `HostContext` par utilisateur.

---

## 4. Tools exposés

Chaque tool retourne un `CallToolResult` MCP standard (`{ content: [{ type: 'text',
text: <JSON> }] }` via `jsonToolResult()`) en cas de succès. Les erreurs de validation
métier **attendues** (prefix pris, nœud readonly, champ manquant…) reviennent comme
`{ isError: true, content: [{ type: 'text', text: <message> }] }` (`errorToolResult()`)
— jamais une exception JS non catchée. Les erreurs **inattendues** (FS, YAML corrompu)
remontent telles quelles, traduites par le SDK MCP en erreur de protocole côté client.

**Composants en repo séparé (GH447, `tools/workspace-scope.ts`).** En workspace, un composant en
repo séparé est traité comme l'application le fait quand on le sélectionne : un repo autonome, dont
les objets portent `root::<type>` (relatif à son schéma) et s'écrivent avec le chemin de ce repo
(conteneur `scoped`). Vers l'agent, ses références sont présentées sous le nom de montage
(`<composant>::<type>`, `<composant>::<nœud local>::<type>`) :

- `get_schema` : `workspaceComponents` (noms de montage) ; `component` → schéma de ce composant.
- `list_requirements` / `list_tests` : objets de tous les repos du workspace, triés par ID ; un
  objet de composant porte `component` et son `objectTypeRef` sous le nom de montage (filtre `type`
  sur cette forme).
- `bulk_import_requirements` / `bulk_import_tests` : une entrée `<composant>::<type>` est importée
  dans le repo du composant (schéma, préfixe, numérotation sur ses fichiers et pierres tombales,
  rangement `folder`), écrite `root::<type>` ; les indices du résultat restent ceux de la requête.
  En workspace, un préfixe qui n'est ni un nœud du schéma racine ni un composant est refusé
  (`objectTypeRef inconnu`).
- `update_requirements` / `update_tests`, `delete_requirements` / `delete_tests`, `get_history`
  (exigence, test) : l'ID est cherché dans tous les repos (racine d'abord, index relus une fois si
  introuvable) et traité dans le repo qui le porte, selon son schéma.
- Composant en lecture seule (HEAD détachée, ou monté sous un nœud `readonly`) : écriture refusée
  (`composant '<nom>' en lecture seule`, `NODE_READONLY` pour la suppression), aperçu compris.
- Outils de modification du schéma (§4.3, GH488) : paramètre `component` (nom de montage) → le
  `.polenta/schema.yaml` modifié est celui du composant, `nodeName` un nœud de son schéma (`root` :
  le composant) ; un `nodeName` égal à un nom de montage désigne aussi la racine de ce composant.
  Composant en lecture seule : `NODE_READONLY` ; composant inconnu : `NODE_NOT_FOUND`.

Hors périmètre : campagnes (`list_campaigns`, `bulk_import_campaigns`) — repo ouvert seulement.

### 4.1 Lecture (`tools/schema.tools.ts`, `tools/read.tools.ts`)

#### `get_schema`

Aucun paramètre. Retourne le `.polenta/schema.yaml` résolu (`ProjectSchema` — nœuds,
types d'objets, champs, statuts, types de lien), identique à `SchemaService.get()` —
y compris le repli sur le schéma par défaut (`root` seul, `objectTypes: []`) si le
repo n'a jamais été initialisé comme projet Polenta.

#### `list_requirements` / `list_tests`

```ts
filters?: { type?: string; status?: string; search?: string }
```

- `list_requirements` réutilise `RequirementsService.findAll` (index MiniSearch sur
  `title`/`statement`/`rationale` pour `search`).
- `list_tests` : `TestsService.findAll()` n'accepte aucun filtre côté service — le
  filtrage `type`/`status`/`search` (substring sur `title` uniquement) est fait en
  mémoire par le tool.

Résultat : `{ items: T[]; total: number; truncated: boolean }` — plafonné à
`LIST_RESULT_LIMIT` = 200 objets ; au-delà, `truncated: true` et `total` reflète le
compte réel (jamais une réponse silencieusement incomplète).

#### `list_campaigns`

```ts
filters?: { component?: string; level?: string }
```

Réutilise `CampaignsService.list(repoPath, component?, level?)` tel quel. Même
plafonnement/troncature que ci-dessus.

Les trois listes renvoient `history` tel qu'il est écrit dans les fichiers (GH77).

#### `get_history` (GH77)

```ts
{ kind: 'requirement' | 'test' | 'campaign'; id: string }
```

Historique effectif d'un objet (`readEffectiveHistory`, même calcul que le canal `history:get`) :
une liste par champ suivi, avec l'entrée `implicit: true` quand la valeur courante diffère de la
dernière entrée. Données brutes — voir [SPEC-REQ §4.4](SPEC-REQ-requirements.md#44-historique-des-champs-suivis-gh77).

**Écritures MCP et historique (GH77)** : `createMcpContainer` injecte un acteur
`{ by: --user ?? POLENTA_USER ?? 'mcp', source: 'mcp' }` dans `HistoryService` — toute création
ou modification par un tool porte `source: mcp`. **GH384** : sans utilisateur, l'auteur est `mcp` (et non
plus `local`), pour l'historique, `createdBy` / `updatedBy` des objets et `createdBy` des liens
(`create_links`, auparavant toujours `mcp`) — une seule convention, `mcpActor` (`container.ts`).

### 4.2 Import massif (`tools/bulk-import.tools.ts`)

> **GH196** — `add_field` accepte `list: fields | runFields | stepFields` (champs d'exécution / d'étape, types de test seulement ; nom unique dans le projet : `RUN_FIELD_INVALID`). Aucun outil n'écrit de run.

> **GH195** — un champ `link` accepte l'objet `{label?, url}`, la liste, ou la forme texte `libellé | URL` (une ligne par lien), convertie avant écriture ; URL hors `http(s)://`, `file://`, `\\serveur\partage` refusée. `requiredWhen` est contrôlé comme à l'écriture réelle (`prepareFieldsWrite`), en `dryRun` comme en écriture, et pour `update_requirements` / `update_tests`. `add_field` accepte `type: link`, `multiple`, `requiredWhen` (référence ou valeur inconnue refusée : `REQUIRED_WHEN_INVALID`).

> **GH384** — **toutes** les erreurs d'une entrée sont rapportées (plusieurs `{ index, field, reason }` pour un
> même `index`) : champs requis manquants (une erreur par champ), EARS, statut inconnu, valeurs (une par champ,
> `fieldValuesErrors`) ; type inconnu et nœud `readonly` arrêtent l'entrée, `prepareFieldsWrite` (liens,
> `requiredWhen`) n'est contrôlé que si le reste passe. `summary.failed` compte les **entrées** en erreur.
> Même règle pour `update_requirements` / `update_tests` (§4.6).
>
> **GH384 — `multi_enum`** : stocké au format de l'application, la chaîne « a, b »
> (`serializeMultiEnumValue` — cases à cocher, vues Excel / Word, champs d'exécution, contrat de données).
> Une liste (`["a", "b"]`) ou une chaîne mal espacée (`"a,b"`) est réécrite avant contrôle et écriture
> (`canonicalMultiEnumFields`), à l'import comme à la modification ; une liste aux éléments non chaînes est
> refusée par le contrôle des valeurs.

> **GH372** — valeurs des `fields` contrôlées par entrée, à l'import (`bulk_import_*`, en `dryRun` comme en écriture) comme à la modification (`update_requirements` / `update_tests`), par une seule règle (`field-values.util.ts::fieldValuesError`) : clé déclarée par le type ; `enum` / `multi_enum` dans `values` (catalogue de rôles pour `roles`, T110 ; pas de contrôle si la liste est vide) ; `number` = nombre fini ou chaîne numérique (format enregistré par l'éditeur) ; `boolean` = `true`/`false` ; `date` = `AAAA-MM-JJ` valide. Valeur vide non contrôlée (obligation : contrôle `required`). Refus : `{ index, field, reason }`.

`bulk_import_requirements` / `bulk_import_tests` / `bulk_import_campaigns` :

```ts
{ entries: TDto[]; dryRun?: boolean }   // dryRun par défaut true
```

- `entries` : mêmes DTOs que la création UI (`CreateRequirementDto`/
  `CreateTestCaseDto` — zod schemas réutilisés tel quel depuis `@polenta/zod-schemas` ;
  `CreateCampaignDto` — zod schema local à ce fichier, pas encore exporté ailleurs).
- **`dryRun: true` (défaut)** : valide chaque entrée ; les règles 1-2 arrêtent la validation de
  CETTE entrée, les suivantes rapportent toutes leurs erreurs (GH384) ; une entrée en erreur
  n'empêche pas les autres :
  1. `objectTypeRef` résout vers un type existant — `'unresolvable'` (ref
     cross-composant non vérifiable localement) est **accepté** avec avertissement
     implicite, pas une erreur (une entrée sans `objectTypeRef` du tout, ex.
     campagne non typée, saute directement à "valide").
  2. Le nœud propriétaire du type n'est pas `readonly: true` — vérifié même quand le
     TYPE lui-même est `'unresolvable'` (forme normale d'un nœud de composant en
     repo séparé, sans `objectTypes` dans le schéma local — cf. bug corrigé en revue au sprint 2, `T122-sprint2.md`).
  3. Tous les champs `required: true` du type sont présents et non vides.
  4. Tout champ `validator: EARS` respecte l'un des 5 patterns EARS (réutilise
     `maturity.util.ts::isEarsCompliant`, même heuristique que le dashboard de
     maturité).

  Retourne un aperçu **sans aucune écriture disque** :
  ```ts
  { dryRun: true, summary: { total, ok, failed },
    wouldCreate: [{ index, id /* prévisionnel */ }], created: [], errors: BulkEntryError[] }
  ```
  Les IDs prévisionnels sont calculés par `peekNextCounterId` (lecture seule : listing
  du dossier et des pierres tombales, `counters.yaml` non migré pris en compte — GH20),
  dans le repo qui recevra les fichiers (repo du composant pour un type de composant),
  une fois par préfixe distinct du batch, puis un offset en mémoire par préfixe garantit des IDs
  prévisionnels distincts au sein d'un même batch.

- **`dryRun: false`** : réutilise `RequirementsService.create`/`TestsService.create`/
  `CampaignsService.create` **en série** (jamais `Promise.all` — l'ordre conditionne
  les IDs attribués par `nextCounterId`, T118) pour chaque entrée valide. Une entrée
  qui échoue à l'écriture est reportée dans `errors` **sans annuler** les précédentes
  déjà écrites (best-effort, non transactionnel, conforme au spec) :
  ```ts
  { dryRun: false, summary: { total, ok, failed },
    created: [{ index, id /* réel */ }], wouldCreate: [], errors: BulkEntryError[] }
  ```

`BulkEntryError` : `{ index: number; reason: string; field?: string }`.

**GH361 — champ `folder`** (`bulk_import_requirements` / `bulk_import_tests`) : chemin de dossier
où ranger l'objet créé (§4.12), hors DTO (jamais écrit dans le YAML). Contrôlé avant tout, en aperçu
comme en écriture : chemin invalide / dossier ambigu / type sans rangement → erreur d'entrée
(`field: 'folder'`), entrée exclue de l'import (les IDs prévus des suivantes sont ceux de
l'écriture). `dryRun` : `folders: [{ objectTypeRef, toCreate, locked }]` (dossiers créés pour les
seules entrées qui seraient créées). Écriture : objets créés puis rangés, une écriture d'arbre par
type ; un échec de rangement (`TREE_LOCKED`, erreur d'E/S…) laisse l'objet créé et non classé,
`FOLDER_PLACEMENT_FAILED: <cause>` dans `errors`, hors `summary.failed`.

### 4.3 Mutation de schéma (`tools/schema-mutation.tools.ts`)

**GH77** : `add_object_type` accepte `trackStatusHistory`, `add_field` (et les champs d'un
`add_object_type`) `trackHistory` — clés auparavant retirées par la validation zod.

Un tool par méthode ciblée de `SchemaService` — chacune : `get()` → valide (lève
`SchemaValidationError` AVANT tout `save()` si un invariant est violé) → construit une
copie immuable du schéma → `save()` (réécriture complète du fichier — atomicité au
niveau du fichier). Toutes les 5 méthodes passent par une file de sérialisation par
`repoPath` (`SchemaService::withMutationQueue`, même classe de bug/remède que T118
pour l'attribution des IDs — un agent MCP peut pipeliner plusieurs `add_*` sans attendre la
réponse précédente).

**GH488** — chaque tool de cette section accepte aussi `component` (nom de montage d'un composant en
repo séparé, cf. §4 « Composants en repo séparé ») : le schéma modifié est celui du composant. Le
préfixe d'`add_object_type` est vérifié sur tous les repos du workspace (`PREFIX_TAKEN`).

| Tool | Entrée | Refuse si |
|---|---|---|
| `add_component` | `{ name, label, description?, readonly?, parentName? }` | `name` déjà pris par un `SystemNode` existant à n'importe quelle profondeur (y compris `"root"`) — `NODE_NAME_TAKEN` ; `parentName` fourni mais introuvable dans le repo courant — `NODE_NOT_FOUND` |
| `add_object_type` | `{ nodeName, objectType: ObjectTypeDefinition }` | nœud introuvable (`NODE_NOT_FOUND`) ou `readonly` (`NODE_READONLY`) ; `objectType.name` déjà pris dans ce nœud (`TYPE_NAME_TAKEN`) ; `objectType.prefix` déjà utilisé par un type de **n'importe quel** nœud du projet (`PREFIX_TAKEN`, règle 10 CLAUDE.md) ; type version / validation (GH377, ci-dessous) mal formé (`VERSION_TYPE_INVALID` / `VALIDATION_TYPE_INVALID`, `FIELD_NAME_TAKEN`, `REQUIRED_WHEN_INVALID`) |
| `add_field` | `{ nodeName, typeName, field: SchemaField, list?: 'fields' \| 'runFields' \| 'stepFields' \| 'entryFields' }` | nœud/type introuvables, nœud `readonly`, `field.name` déjà présent (`FIELD_NAME_TAKEN`) ; GH371 — `entryFields` : type non validation (`VALIDATION_TYPE_INVALID`), nom `decision` réservé (`FIELD_NAME_TAKEN`), `requiredWhen` avec clé ou valeur inconnue — clés : autres `entryFields` et pseudo-champ `decision` (valeurs = décisions du type) — (`REQUIRED_WHEN_INVALID`) |
| `add_status` | `{ nodeName, typeName, status: SchemaStatus }` | nœud/type introuvables, nœud `readonly`, `status.name` déjà présent (`STATUS_NAME_TAKEN`) |
| `add_link_type` | `{ linkType: LinkTypeDefinition }` | `linkType.name` déjà pris (`LINK_TYPE_NAME_TAKEN`) |
| `update_link_type` (GH384) | `{ name, labelSourceToTarget?, labelTargetToSource?, defaultVisible?, sourceRefs?: string[] \| null, targetRefs?: string[] \| null }` | type introuvable (`LINK_TYPE_NOT_FOUND`) ; liste de refs vide (`LINK_TYPE_INVALID` — `null` retire la restriction) ; liens existants du type (tous les repos du workspace) qui ne seraient plus acceptés dans aucun sens par les nouvelles refs (`LINK_TYPE_IN_USE`, IDs cités — `delete_links` d'abord ; extrémité introuvable ignorée). `defaultVisible: false` retire la clé. Le nom n'est pas modifiable (écrit dans chaque `links.yaml`). Réponse : le type de lien modifié |

**GH371 — modification d'un type existant.** Méthodes `SchemaService.addDecision`, `updateDecision`,
`removeDecision`, `reorderStatuses`, `updateObjectType`, `updateStatus`, `removeStatus`, sous la même file
`withMutationQueue` ; la migration des objets (`FieldRenameService.renameValues`, port `SchemaValueMigrator`
passé en argument) est faite **dans la même entrée de file**, après l'écriture du schéma. Tout refus est levé
avant la moindre écriture ; le schéma résultant passe par tous les garde-fous de `save` (`assertSaveable`,
aussi appelé seul en `dryRun`). Refus communs : `NODE_NOT_FOUND`, `NODE_READONLY`, `TYPE_NOT_FOUND`. Les
messages citent 5 éléments au plus, puis « … et N autres ». « Au moins une propriété à modifier »
(`update_decision`, `update_status`, `update_object_type`) : erreur d'entrée (`Input validation error`).

| Tool | Entrée | Effet / refuse si |
|---|---|---|
| `add_decision` | `{ nodeName, typeName, decision: { name, label?, color?, isPending?, proposesIssue? } }` | ajout en fin de `decisions` ; type non validation, ou seconde décision en attente (`VALIDATION_TYPE_INVALID`) ; nom pris (`DECISION_NAME_TAKEN`) |
| `update_decision` | `{ nodeName, typeName, name, to?, label?: string \| null, color?: string \| null, isPending?: true, proposesIssue?: boolean }` | `null` / `false` retirent la clé ; `isPending: true` déplace la marque ; `to` renomme la décision et les `requiredWhen.decision` des `entryFields` (aucun objet réécrit). `DECISION_NOT_FOUND`, `DECISION_NAME_TAKEN` ; renommage ou `isPending` d'une décision portée par une entrée (confirmée ou proposée) d'une validation, signées comprises : `DECISION_IN_USE` (IDs) |
| `remove_decision` | `{ nodeName, typeName, name }` | `DECISION_NOT_FOUND` ; décision en attente (`VALIDATION_TYPE_INVALID`) ; portée par une entrée (`DECISION_IN_USE`) ; citée par un `requiredWhen` d'`entryFields` (`REQUIRED_WHEN_INVALID`) |
| `reorder_statuses` | `{ nodeName, typeName, order: string[] }` | permutation exacte, sinon `STATUS_LIST_INVALID` ; premier statut marqué du type validation (`VALIDATION_TYPE_INVALID`) ; aucun objet modifié |
| `update_status` | `{ nodeName, typeName, name, to?, label?: string \| null, color?: string \| null, isApproval?, isTerminal?, dryRun?, includeSchema? }` | `null` / `false` retirent la clé. `to` : transitions, `requiredWhen.status` des `fields` et objets du type migrés (statut courant, `history.status` des exigences, tests, campagnes, issues, validations, versions — GH381 ; copies `testSnapshot` pour un type de test). `STATUS_NOT_FOUND`, `STATUS_NAME_TAKEN`, `VALIDATION_TYPE_INVALID` / `VERSION_TYPE_INVALID` (marques ; statuts marqués figés tant que des validations / versions existent), `TRANSITION_INVALID` |
| `remove_status` | `{ nodeName, typeName, name, replaceWith?, dryRun?, includeSchema? }` | statut courant d'au moins un objet du type sans `replaceWith` : `STATUS_IN_USE` (nombre, IDs) ; avec `replaceWith` : objets migrés (fusion GH82 D4), transitions et `requiredWhen` réécrits vers `replaceWith` (règle devenue invalide : `TRANSITION_INVALID`) ; sans `replaceWith`, statut cité par une transition (`TRANSITION_INVALID`) ou un `requiredWhen` (`REQUIRED_WHEN_INVALID`). `STATUS_NOT_FOUND` ; dernier statut ou `replaceWith = name` (`STATUS_LIST_INVALID`) ; `VALIDATION_TYPE_INVALID` / `VERSION_TYPE_INVALID` |
| `update_object_type` | `{ nodeName, typeName, label?, color?, displayIdField?, trackStatusHistory? }` (`null` retire) | `displayIdField` ni `title` ni champ text / number / enum (`DISPLAY_ID_FIELD_INVALID`) ; `trackStatusHistory: false` (seule valeur écrite) sur le type validation (`VALIDATION_TYPE_INVALID`) |

Statuts d'un type `campaign` (fixes) : `STATUS_LIST_INVALID` ; décisions sur un type non validation :
`VALIDATION_TYPE_INVALID`. Réponse de `update_status` / `remove_status` : `{ type, migration }`
(`FieldRenameResult` : `migrated`, `skipped`, `failed`, `snapshots?` ; vide sans migration) ; `dryRun: true` :
`{ dryRun: true, type, preview: { withOld, withNew } }`, rien d'écrit. `type` = le type modifié seul (GH384 : le
schéma résolu complet saturait le contexte de l'agent) ; `includeSchema: true` rend `schema` à la place. Échec partiel de migration : schéma
enregistré, objets listés dans `failed` / `skipped`. Ces deux outils invalident d'abord les index exigences /
tests / issues du repo (objets écrits par l'application depuis le dernier appel). GH381 : les versions
(`versions/*.yaml`) sont comptées par `STATUS_IN_USE` et l'aperçu, et migrées comme les autres objets, dans
l'éditeur comme ici ; une version released / abandonnée l'est comme une validation signée (son statut marqué ne
change pas, seul son historique suit). Vues
enregistrées, requêtes et dashboards citant un statut ou une décision renommés : non modifiés.

`add_component` mappe vers `SchemaService.addNode` (nom de tool aligné sur le
vocabulaire "composant" du spec/UI, nom de méthode aligné sur `SystemNode`).
`parentName` (T123) imbrique le nouveau composant dans les `children[]` du composant local désigné
(même repo uniquement) au lieu de l'ajouter au niveau racine de `nodes[]` — absent, comportement
T122 inchangé.

Réponse succès : le `ProjectSchema` complet mis à jour (`jsonToolResult`). Réponse
refus : `{ isError: true, content: [{ type: 'text', text: '[<CODE>] <message>' }] }`.

`SchemaValidationErrorCode` : `NODE_NAME_TAKEN | NODE_NOT_FOUND | NODE_READONLY |
TYPE_NAME_TAKEN | TYPE_NOT_FOUND | PREFIX_TAKEN | FIELD_NAME_TAKEN |
STATUS_NAME_TAKEN | LINK_TYPE_NAME_TAKEN | REQUIRED_WHEN_INVALID | RUN_FIELD_INVALID |
VERSION_TYPE_INVALID | VALIDATION_TYPE_INVALID | DECISION_IN_USE | DISPLAY_ID_FIELD_INVALID |
TRANSITION_INVALID | STATUS_NOT_FOUND | STATUS_IN_USE | STATUS_LIST_INVALID | DECISION_NOT_FOUND |
DECISION_NAME_TAKEN` (les cinq derniers : GH371).

**GH377 — type version ou validation par `add_object_type`.** Catégories `version` et `validation` admises,
ainsi que `decisions` (`ValidationDecisionDef[]`) et `entryFields` (`SchemaField[]`) pour le type validation.
Préparation dans `SchemaService.addObjectType` (`prepareNewObjectType`), avant `save` :

- `statuses` absent → statuts par défaut de l'éditeur ; `decisions` absent (validation) → décisions par défaut.
  Source unique `packages/types/src/schema-defaults.ts` (`DEFAULT_VERSION_STATUSES`,
  `DEFAULT_VALIDATION_STATUSES`, `DEFAULT_VALIDATION_DECISIONS`), dont l'éditeur dérive ses constantes. Une
  liste fournie (même vide) est prise telle quelle, sans fusion.
- `prefix` obligatoire (`VERSION_TYPE_INVALID` / `VALIDATION_TYPE_INVALID`) ; type version : exactement un
  statut `isApproval`, premier statut non marqué (`VERSION_TYPE_INVALID`) ; version et validation : noms de
  statuts uniques (`STATUS_NAME_TAKEN`) — contrôles propres au MCP, l'éditeur n'est pas concerné.
- `entryFields` : `trackHistory` / `defaultVisible` retirés, liste vide omise (comme l'éditeur) ; `entryFieldsError`
  (`@polenta/types`) : nom unique et ≠ `decision` (`FIELD_NAME_TAKEN`), `requiredWhen` sans erreur ni
  référence inconnue — clés : autres champs d'entrée et `decision` (valeurs : noms des décisions)
  (`REQUIRED_WHEN_INVALID`).
- `decisions` / `entryFields` sur une autre catégorie → `VALIDATION_TYPE_INVALID`.
- Garde-fous communs de `save` : un seul type de chaque catégorie, sur `root` ; `validationTypeError`.

Les autres catégories ne reçoivent pas de statuts par défaut (comportement inchangé).

### 4.4 Liens (`tools/links.tools.ts`, GH16)

Liens (`ObjectLink`) lus dans les `links/links.yaml` de **tous les repos du workspace**
(`--repo` + composants avec `--workspace`) et écrits dans le repo de leur **source** (GH105,
`WorkspaceLinksService`, cf. `SPEC-REQ-requirements.md` §5.2a). Chaque tool relit ces fichiers
depuis le disque (`RequirementsIndexService.reloadLinks`) : le process MCP n'a pas de `RepoWatcherService`,
son cache peut ignorer un lien créé entre-temps par l'app, et une écriture basée dessus
l'écraserait. `reloadLinks` lève si le fichier a un contenu dont `links` n'est pas un
tableau (fichier absent ou vide → `[]`) ; un YAML invalide lève déjà dans `readYaml`.
Dans l'autre sens, l'app voit les écritures MCP (son watcher invalide l'index sur tout
changement sous `links/`).

#### `list_links`

```ts
{ objectId?: string; type?: string }   →   { links: Array<ObjectLink & { storedIn: string; readonly: boolean }> }
```
`storedIn` : repo dont le `links.yaml` contient le lien ; `readonly` : ce repo est en lecture seule
(GH105).
`objectId` : liens dont l'objet est source **ou** cible ; `type` : `linkTypes[].name`. Filtres
cumulés (ET). Pas de `paginate`.

#### `create_links`

```ts
{ entries: Array<{ type, sourceId, targetId }>; dryRun?: boolean }   // dryRun par défaut true
→ { dryRun, summary: { total, ok, failed },
    wouldCreate: Array<{ index, type, sourceId, targetId, storedIn }>,   // dryRun: true
    created: Array<{ index, id, storedIn }>,                              // dryRun: false
    errors: Array<{ index, code, reason }> }
```

Validation stricte (`main/services/link-validation.util.ts::validateLinkEntries`, pure),
par entrée, première règle en échec retenue :

1. `type` ∈ union des `linkTypes` du workspace (GH105, repo racine prioritaire) — sinon
   `LINK_TYPE_NOT_FOUND`.
2. `sourceId !== targetId` — sinon `SELF_LINK`.
3. Source et cible existent — sinon `OBJECT_NOT_FOUND` (raison : « source »/« cible » + ID).
   Recherche dans `resolveWorkspaceRepoPaths` (repo ciblé seul en mono-repo ; + repos
   composants du cache d'arbre avec `--workspace`) : exigences, tests, campagnes. Si un ID
   du lot est introuvable, les index exigences/tests de ces repos sont invalidés et la
   recherche refaite **une fois** (objet créé par l'app après la construction de l'index).
4. Compatibilité : **catégorie = dossier de stockage** (`requirements/` → `requirement`,
   `tests/` → `test`, `campaigns/` → `campaign`), pas le schéma — un type de composant
   en repo séparé `'unresolvable'` dans le schéma produit a donc une catégorie fiable. Une ref
   `nœud::type` est comparée à l'`objectTypeRef` stocké, sinon à la catégorie ; liste vide
   = tout accepté (même règle que `renderer/.../linkUtils.ts::matchesRefs`, dupliquée).
   Valide si l'un des deux sens est compatible ; le sens fourni est **conservé** (pas de
   normalisation). Sinon `LINK_TYPE_INCOMPATIBLE`.
5. Pas de doublon (même `type`, même paire, quel que soit le sens) avec un lien existant
   **dans le workspace** ou une entrée valide précédente du lot — sinon `DUPLICATE_LINK` (cite
   l'id existant).
6. GH105 — repo de stockage (repo de l'objet côté `sourceRefs`) modifiable, et objet source hors
   nœud `readonly` — sinon `READONLY_REPO`. En mode workspace, les refs `nœud::type` sont résolues
   avec le repo de l'objet (`SPEC-REQ-requirements.md` §5.2a).

`dryRun: false` : `RequirementsIndexService.createLinks(storedIn, dtos, 'mcp')`, un appel par
repo de stockage — sous verrou par repo (`withKeyLock`), relit le fichier, **refait le contrôle de doublon** contre
cet état (appel MCP concurrent, lien ajouté par l'app entre la validation et l'écriture :
l'entrée est alors reportée `DUPLICATE_LINK`), puis **une seule** écriture pour le lot.
Liens créés : `createdBy: 'mcp'`, `createdAt` ISO, id `lnk_<timestamp>_<aléa>` unique.
Ne pose pas `needsRevalidation`. Lot vide → aucune écriture.

#### `delete_links`

```ts
{ ids: string[]; dryRun?: boolean }   // dryRun par défaut true
→ { dryRun, summary, wouldDelete: ObjectLink[] /* dryRun */, deleted: string[] /* réel */,
    errors: Array<{ index, code: 'LINK_NOT_FOUND', reason }> }
```
Id inexistant ou répété dans le lot → `LINK_NOT_FOUND` à son index, les autres sont
traités. GH105 : chaque lien est supprimé dans le repo qui le stocke ; repo en lecture seule →
`READONLY_REPO`. `dryRun: false` : `RequirementsIndexService.deleteLinks` (même verrou, relecture,
une seule écriture) ; un lien disparu entre-temps est reporté `LINK_NOT_FOUND`.

Toutes les erreurs par entrée sont dans `errors[]` (jamais `isError`, même si tout le lot
échoue) ; une erreur inattendue (YAML corrompu) remonte en erreur de protocole, fichier
non modifié.

GH105 : le chemin IPC de l'UI (`requirements:link-create`/`link-delete` avec `workspaceDir`)
applique la même validation et le même stockage (`WorkspaceLinksService`) ; sans `workspaceDir`
(appels historiques), il reste sans validation, dans le repo donné.

### 4.5 Vue Suivi — scripts, requêtes et dashboards (GH18, réécrit par GH74)

Fichiers : `tools/suivi-script.tools.ts` (contrat, modèles, exécution, bibliothèque),
`tools/queries.tools.ts`, `tools/dashboards.tools.ts` ; helpers `tools/suivi-common.ts` ; règles
pures `main/services/suivi-validation.util.ts` ; compilation Vega-Lite `mcp-server/spec-compile.ts`
(bundle ESM séparé `vega-compile.mjs`, chargé par `import()` dynamique depuis le serveur CJS).
Écritures via `SavedQueriesService` / `DashboardsService` (format v1, `SPEC-DASHBOARDS.md` §7),
`createdBy: 'mcp'`. Exécutions par le `ScriptEngineService` du process (worker QuickJS), graphe
**sans cache** (pas de watcher) ; les index sont rafraîchis avant chaque exécution.

**Règles communes aux écritures** : un objet par appel ; `dryRun` par défaut `true` (validation
complète, script exécuté, aperçu sans écriture — l'id partagé prévu est calculé par
`peekNextCounterId`, GH20) ; branche `''`/`prj-*` → `READONLY_BRANCH` même en dryRun ; objet en
lecture seule (SQL d'avant GH74, format plus récent) → `SUIVI_READ_ONLY`. Erreur attendue →
`isError` avec `[CODE] raison`. Un script en erreur n'empêche pas l'enregistrement : avertissement
`SCRIPT_ERROR` (fichier, ligne).

**Scope** : sans `--user`, sentinelle `NO_USER` : lecture `.pref` vide, écriture impossible ; toute
opération privée → `PRIVATE_SCOPE_UNAVAILABLE`. Un id partagé hors format `QUERY-NNNN` /
`DASHBOARD-NNNN` n'est jamais résolu (`*_NOT_FOUND`).

| Tool | Entrée | Points clés |
|---|---|---|
| `get_data_contract` | — | `polenta.d.ts` (types du graphe), version du contrat, conventions (`_ids`, agrégation en JS, `polenta.drill`, `polenta.params` (GH93), fuseau, imports, jetons `var(--…)`, `usermeta.polenta.view` / `seriesColors`, limites) |
| `list_templates` | — | modèles de requête et de widget avec leurs paramètres (`describeTemplates`) |
| `test_script` | `{ script, transform?, drill?, parameters?, params?, limit?, locale?, timezone? }` | exécution sans enregistrement ; `{ columns, rows (≤ limit), total }` ou `SCRIPT_ERROR` (kind, fichier, ligne) ; GH93 : déclaration invalide → `PARAMS_INVALID`, valeurs refusées → `SCRIPT_ERROR` `kind: params` |
| `list_library` / `read_library_module` | `{ path }` | modules de `dashboards/lib/` du repo ouvert et des composants (`<composant>::lib/x.js` en lecture) |
| `write_library_module` | `{ path, content, dryRun? }` | repo ouvert seulement ; chemin `.js` contrôlé (`LIBRARY_PATH_INVALID`) |
| `list_queries` | `{ scope? }` | `script`, `template`, `parameters` (GH93), `column` / `columnError` (GH70 ; `splitColumn` / `splitLabelColumn` GH126), `state` ; historique jamais exposé |
| `run_query` | `{ queryId? \| script?, params?, parameters?, offset?, limit? }` | exactement un des deux (`INVALID_INPUT`) ; `{ columns, rows, total, offset, limit }` ; n'écrit pas l'historique ; GH93 : `params` = valeurs des paramètres déclarés (non fourni → défaut), `parameters` avec `script` seulement ; clé non déclarée / obligatoire manquant → `SCRIPT_ERROR` `kind: params` |
| `create_query` | `{ title, script? \| template?, parameters?, column?, scope='shared', dryRun? }` | `DUPLICATE_TITLE` (même scope) ; modèle validé (`INVALID_TEMPLATE`) ; sortie `{ query, preview, warnings }` ; GH93 : `parameters` avec `script` (généré par un modèle : `template` + `parameters` → `INVALID_INPUT`), déclaration invalide → `PARAMS_INVALID` ; aperçu avec les défauts ; GH70 : `column` (colonne calculée de la Vue Système, `idColumn` / `valueColumn` / `tooltipColumn` facultatifs ; GH126 : `splitColumn` / `splitLabelColumn` → colonne éclatée, `splitLabelColumn` seul → `COLUMN_INVALID`) avec `script` ou `template` (prioritaire sur la colonne que propose le modèle), invalide → `COLUMN_INVALID`, fournie sur une requête privée → `COLUMN_PRIVATE` (dry-run compris) ; colonne proposée par un modèle ignorée en privé |
| `update_query` | `{ id, title?, script? \| template?, parameters?, column?, dryRun? }` | `script` détache du modèle ; `template` régénère (déclaration comprise) ; scope non modifiable ; GH93 : déclaration lue invalide et non remplacée → `PARAMS_INVALID` ; GH70 : `column` (`null` la retire ; ne détache pas du modèle) ; déclaration de colonne lue invalide et non remplacée → `COLUMN_INVALID` ; colonne fournie sur une requête privée → `COLUMN_PRIVATE` |
| `delete_query` | `{ id, dryRun? }` | `QUERY_IN_USE` + widgets dépendants |
| `list_dashboards` | `{ scope? }` | widgets dans l'ordre, `template`, `state` ; **ne déclenche pas le seed** |
| `create_dashboard` / `update_dashboard` / `delete_dashboard` | — | créé vide ; renommage seul ; requêtes conservées à la suppression |
| `add_widget` | `{ dashboardId, title, queryId, template? \| (transform?, spec), size='md', width?, height?, position?, dryRun? }` | règles widget ci-dessous ; `position` = index dans `widgetOrder` ; GH435 : `width` entier 240 à 1104 px et `height` entier 160 à 720 px (hors bornes ou non entier : refus du schéma ; absents : largeur du préréglage `size`, hauteur 256 px, ou tableau ajusté à son contenu) |
| `update_widget` | `{ dashboardId, widgetId, title?, queryId?, template? \| transform? / spec?, size?, width?, height?, dryRun? }` | code fourni → widget personnalisé ; GH435 : `width` / `height` comme `add_widget`, `null` retire la dimension (retour au défaut) ; l'aperçu `dryRun` et l'écriture bornent de la même façon (`clampWidgetWidth` / `clampWidgetHeight`) ; `list_dashboards` renvoie `width` / `height` quand ils sont réglés |
| `delete_widget` / `reorder_widgets` | — | `reorder_widgets` : permutation exacte ; `delete_widget` retire aussi les valeurs de paramètres choisies pour ce widget dans le `.pref` de l'utilisateur (GH125) ; aucun tool ne lit ni n'écrit ces valeurs |

**Règles widget** (dans l'ordre) : `DASHBOARD_NOT_FOUND` / `SUIVI_READ_ONLY` → `INVALID_INPUT`
(`template` exclusif avec `transform` / `spec` ; `spec` requise sans modèle) → `INVALID_TEMPLATE` →
`QUERY_NOT_FOUND` → `PRIVATE_QUERY_IN_SHARED_DASHBOARD` → contrôle de spec (`checkSpec` : JSON,
`"data": { "name": "rows" }`, ni `url` ni `datasets` ; avertissement si `aggregate`) →
`SPEC_INVALID` (compilation Vega-Lite ; compilateur indisponible → avertissement
`SPEC_UNCHECKED`) → exécution requête + transformation (avertissement `SCRIPT_ERROR`, aperçu des
lignes).

**Rafraîchissement de l'app** : cf. `SPEC-DASHBOARDS.md` §8.2.

---

### 4.6 Modification d'objets et base de paramètres (GH150)

`tools/update.tools.ts`, `tools/parameters.tools.ts`. Même contrat que l'import massif (§4.2) :
`dryRun` par défaut `true`, écriture en série, best-effort, erreurs par entrée.

> **GH206** — un changement de statut est soumis aux contraintes de transition du type (SPEC-REQ §4.3),
> sur l'état prévu de l'entrée et **avant toute écriture** : `dryRun` et écriture réelle donnent le même
> résultat, et un statut refusé n'écrit pas le contenu. Refus : erreur `TRANSITION_BLOCKED: <motifs>` ;
> notification : `transitionWarnings` sur la ligne de `preview` ou de `updated`. `bulk_import_requirements`
> / `bulk_import_tests` contrôlent de même le statut de création (`transitionWarnings: [{ index, issues }]`),
> `create_issue` / `update_issue` par le service. Le bloc `transitions` d'un type est accepté par les outils
> de mutation de schéma (`TRANSITION_INVALID` sinon).

#### `update_requirements` / `update_tests`

Entrée `{ entries: [{ id, title?, status?, fields? }], dryRun? }` ; pour un test, en plus
`preconditions`, `postconditions`, `steps`, `equipment` (remplacés en bloc). `fields` est fusionné
avec l'existant, une clé à `null` retire le champ (`mergeFields`, `field-merge.util.ts`).

Validation (`update-validation.util.ts::planUpdate`) : type de l'objet connu
(`'unresolvable'` accepté sans contrôle de champs), nœud pas `readonly` (ces deux règles arrêtent
l'entrée) ; puis, toutes les erreurs rapportées (GH384, une ligne d'`errors` par erreur, `failed`
compte les entrées) : `status` parmi les statuts du type, valeurs de `fields` (§4.2, GH372), et pour
les seuls champs modifiés : `required` non vidé, `validator: EARS` conforme.

#### `delete_requirements` / `delete_tests` (GH384, `tools/delete-objects.tools.ts`)

Entrée `{ ids: string[], dryRun? }` (défaut `true`). Pour corriger un import (doublon, mauvais lot) :
l'application n'a pas de suppression d'un objet seul (un objet abandonné prend le statut terminal de son
type), ces outils ne suppriment donc qu'un objet **inutilisé** du repo ouvert. Refus par objet, sans
bloquer les autres : `OBJECT_NOT_FOUND` (aussi : ID en double dans le lot), `NODE_READONLY`,
`OBJECT_IN_USE` — lié à un objet (liens de tous les repos du workspace : `delete_links` d'abord), présent
dans une campagne (`testCaseIds` ou exécution), inclus dans une version (`changes`), cité par une entrée
de validation ; le motif liste les usages. `dryRun` : `wouldDelete: [{ index, id, title }]`, rien d'écrit.
Écriture, en série, best-effort : pierre tombale puis fichier (`deleteWithTombstone`, GH20 — l'ID n'est
jamais réattribué), puis `test-runs/<ID>` (test) ou `impact-acks/<ID>` (exigence) ; échec :
`DELETE_FAILED`. Réponse `{ dryRun, summary, wouldDelete, deleted: string[], errors: [{ index, id, code,
reason }] }`. Le rangement en dossiers n'est pas réécrit (un objet disparu y est ignoré).

`dryRun: true` → `preview: [{ index, id, changes: { <champ>: { before, after } } }]` (champs de
`fields` notés `fields.<nom>`). `dryRun: false` → contenu écrit par `update()` du service
(`removeNullFields`), puis statut : `RequirementsService.transition()` pour une exigence (version +1
en sortie d'approbation, revalidation T172), `TestsService.update({ status })` pour un test (version
non incrémentée : #164). Une entrée sans changement est renvoyée `changed: false` sans écriture ;
une erreur sur le statut après écriture du contenu est rapportée `partial: true`.
`modificationComment` (GH163) est posé sur les entrées d'historique créées par l'entrée ; sans changement de champ suivi, il n'est conservé nulle part et l'entrée de `updated` porte un `warning`.

#### `list_parameters` / `set_parameters` / `delete_parameter`

Branchés sur `ParametersService` (instancié dans le conteneur MCP, sans `ReqRefsService`).
`repo` = nom de montage (`repoName` de `list_parameters`), absent = repo ouvert ; repo en lecture seule
→ `READONLY_REPO` (`isError`). `set_parameters` crée ou modifie (`create` / `update` du service :
clés triées, marquage des éléments approuvés si `value` / `unit` changent) ; en `dryRun`, `wouldMark`
liste les éléments approuvés qui seraient marqués. `delete_parameter` est refusé tant qu'un élément
non terminal référence le paramètre (`deleted: false` + `usages`).

### 4.7 Changesets (GH198 → retirés par GH243)

Outils `list_changesets`, `get_changeset`, `create_changeset`, paramètre `changesetId` et réponse
`unassigned` des écritures, `changeset` de `bulk_import_campaigns` (et son `baselineRef`) : **retirés**
avec l'objet changeset (`specs/MILESTONE-D.md`). Reste : le contenu d'un élément approuvé est refusé
(`update_requirements` / `update_tests`) ; une entrée qui fait aussi quitter l'approbation écrit
d'abord le statut (réouverture, `version + 1`), puis le contenu. `get_history` : `kind` parmi
`requirement`, `test`, `campaign`.

### 4.8 Versions (GH201, GH245, GH362 — `tools/versions.tools.ts`)

Lecture (SPEC-REQ §11) : `list_versions` (par composant : versions du plus récent au plus
ancien, état, `basedOn`, `freeze`, nombre d'éléments au backlog ; filtre `component`),
`get_version` (`id`, `component` : champs, composants retenus, changements avec `base` et `toSha`, `verification` :
couverture figée au passage released, `null` sinon — GH441 ; `version` ne la porte pas, GH439),
`get_version_backlog` (`component`). `component` = nom du repo dans le workspace, absent = repo
ouvert (résolution commune : `tools/component-repo.ts`). Listés dans `AGENTS.md`.

GH245 : `get_version_impact { id, component? }` (analyse figée ou live : racines, lignes avec statut,
`reached`, `sources` ; arbres omis) et `get_version_tests { id, component? }` (tests à exécuter,
instances, sources, `alreadyIn`, `uncovered`).

GH362 — écriture, par les méthodes de `VersionsService` de l'IPC (mêmes contrôles et erreurs
`CODE: détail`, renvoyées en `isError` par le SDK) :
`create_version { title, basedOn?, components?, fields? }`, `copy_version { id }`,
`update_version { id, title?, basedOn?, components?, fields?, status? }` (statut released →
`RELEASE_REQUIRED` ; released seulement abandonnable, `VERSION_LOCKED`), `include_in_version` /
`remove_from_version { id, elementIds }`, `set_version_impact { id, elementId, status, comment? }`
(version en cours), `get_version_release_preview { id, tag? }` et `release_version { id, tag? }`
(tag suggéré par défaut ; gel, commit du seul fichier, tag annoté — irréversible, refusé sur
`DIRTY_CHANGES`, `TAG_EXISTS`, composant non released, base en cours `BASE_NOT_RELEASED`…). GH451 : `basedOn` accepte une
version released ou en cours (ni abandonnée, ni descendante : `VERSION_NOT_FOUND`). Tous acceptent `component`. `update_version` fusionne
`fields` et remplace `components` ; `include_in_version` renvoie `notFound` (IDs introuvables, ignorés). Chaque
écriture relit le schéma et les index du repo (`freshComponentRepoResolver` : pas de watcher dans ce process).
Auteur du commit de release : §7.

### 4.9 Issues (GH244, `tools/issues.tools.ts`)

`list_issues` (filtres `component`, `status`), `get_issue`, `create_issue`, `update_issue` (SPEC-REQ §12).
Écritures avec `source: mcp`, refus `READONLY_REPO` sur un composant en lecture seule. Les exigences impactées
passent par `create_links`, type `issue-impact` (`NOT_OWN_ELEMENT` hors du composant). Pas de popup.

### 4.10 Validations (GH204, `tools/validations.tools.ts`)

`list_validations`, `get_validation` (lignes, décisions restantes, motifs de refus), `propose_validation_decision`.
Une proposition (`proposed`, `proposedBy` = `--user`) n'écrit que sur une exigence sans décision confirmée d'une
validation en cours, et bloque la signature.

GH362 : `create_validation { versionId, title, fields? }`, `update_validation { id, title?, fields? }`,
`decide_validation { id, requirementId, decision, comment?, fields? }` (décision confirmée directement,
`decidedBy` = `--user`), `confirm_validation_decision` / `reject_validation_decision { id, requirementId }`,
`cancel_validation { id }`. **Le MCP ne signe pas** : aucun outil n'appelle `sign` et aucun ne prend de `status`
(le seul changement de statut est l'annulation) ; la signature reste un geste humain (SPEC-REQ §13).

### 4.11 Import de résultats JUnit (GH129, `tools/results-import.tools.ts`)

`import_test_results` : `files` (chemins ou motifs glob, absolus ou relatifs au repo), `campaignId?`,
`testedVersion?`, `executedBy?` (défaut : `--user`, sinon `git config user.name`), **`dryRun` (défaut
`true`)**. Même service et même rapport (`ResultsImportReport`, `@polenta/types`) que la commande
`polenta-cli.cjs import-results --json` (§9) ; règles d'import : SPEC-TESTS §3.5. Résultats non
importés : succès, détaillés dans le rapport ; erreur globale (`no_files`, `invalid_xml`,
`campaign_closed`, `tested_version_required`…) : `isError`. Le container construit désormais
`TestedConfigService` (version testée d'un run de campagne, GH202) et `ResultsImportService`.

### 4.12 Rangement en dossiers (GH361, `tools/tree.tools.ts`)

Types de catégorie `requirement`, `test`, `issue` (sinon `TYPE_NOT_SUPPORTED` ; inconnu :
`TYPE_NOT_FOUND`). Arbre visé : celui qu'affiche l'app — pour un composant en repo séparé, le
fichier du repo du composant, nœud de son schéma qui porte le type. Opérations pures :
`main/services/tree-ops.util.ts`, sur le rangement stocké (`TreeService.readLayout`), écrit par
`TreeService.save` (règles GH180 inchangées).

- **Chemin** `A/B` : segments nettoyés (`trim`), comparaison exacte ; segment vide →
  `FOLDER_PATH_INVALID` ; deux dossiers frères homonymes → `FOLDER_AMBIGUOUS` ; ne traverse que des
  dossiers (dossier sous un élément, nom avec `/` : non désignable, `path: null`).
- `get_tree { objectTypeRef }` → `{ objectTypeRef, locked, root: TreeEntry[], unclassified }`.
- `create_folders { paths }` (intermédiaires créés, existants réutilisés, ajout en fin de parent) ;
  `rename_folder { renames: [{ path, name }] }` (`FOLDER_EXISTS`) ; `move_folder { moves: [{ path,
  parent | null }] }` (`FOLDER_CYCLE`, `FOLDER_EXISTS`) ; `delete_folders { paths, recursive? }`
  (`FOLDER_NOT_EMPTY` ; récursif : objets rendus non classés, jamais supprimés) ;
  `move_to_folder { moves: [{ id, folder | null }], createMissing? }` (élément déplacé avec ses
  enfants ; `null` = non classé, ses enfants prennent sa place ; `OBJECT_NOT_FOUND`,
  `OBJECT_AMBIGUOUS`) ; `reorder_tree { folder | null, order: [{ folder } | { id }] }` (cités en
  tête ; `NOT_A_CHILD`, `DUPLICATE_ENTRY` ; à la racine, un non classé cité est rangé).
- Écritures : `dryRun` par défaut ; entrées dans l'ordre, une entrée en erreur sans effet ni
  blocage des autres ; une seule écriture du fichier ; `READONLY_BRANCH` / `READONLY_REPO` (nœud
  `readonly`, repo épinglé) refusés aussi en aperçu ; aucun commit.
- **Verrou** (`main/services/tree-lock.util.ts`, fichiers sous `<gitdir>/polenta/locks/`, jamais
  versionnés) : toute écriture prend le verrou court de l'arbre (fichier `.write` exclusif à jeton,
  attente max 5 s), puis contrôle le verrou long de l'application ; tenu → `TREE_LOCKED` (message :
  demander à l'utilisateur d'afficher un autre type), sans rien écrire. Aperçus et `get_tree`
  signalent le verrou (`locked: { by: 'app', since }`). Verrou d'un processus mort ou échu : ignoré.
  Côté application : `SPEC-ELECTRON-DESKTOP.md` §22.4.

## 5. Génération/régénération d'`AGENTS.md` et `.mcp.json`

### 5.1 À la création d'un nouveau projet

`WorkspaceService.createNewProject()` écrit `AGENTS.md` (`buildAgentsMdTemplate(BRAND)`,
`agents-md.template.ts` — GH49 : produit présenté sous le `productName` de la marque, lien
`website` s'il existe ; noms de format `.polenta/`, `polenta-repo.yaml` inchangés ;
`AGENTS_MD_TEMPLATE_VERSION` laissée à 3, le texte de la marque polenta étant identique — un
projet garde le nom de la marque qui a écrit son AGENTS.md) et `.mcp.json` (`buildMcpJsonContent`,
`mcp-server/mcp-json.template.ts`, avec la commande résolue par
`mcp-launch.util.ts::resolveMcpServerLaunchConfig()`) à côté de `.gitignore`, tous
inclus dans le commit initial `init: create project` — `git status` après création
est propre (rien laissé non suivi).

### 5.2 À l'ouverture d'un projet existant (T122 sprint 4, absorbe T121)

`WorkspaceService.openWorkspace()` appelle `ensureAgentFiles(rootRepoPath)` à
**chaque** ouverture (nouveau projet, projet existant, projet cloné — y compris le
court-circuit "cache de tree valide"), avant tout autre traitement. Best-effort : une
erreur de lecture/écriture (permissions, repo en lecture seule) est journalisée sur
stderr mais n'empêche jamais l'ouverture du projet.

Pour chacun des deux fichiers, `ensureAgentFiles` (factorisé dans
`ensureVersionedFile`) :

1. Lit le fichier existant (s'il existe) et en extrait le marqueur de version
   embarqué :
   - `AGENTS.md` : commentaire en première ligne, `<!-- polenta:agents-md-version:N -->`
     (`extractAgentsMdVersion`).
   - `.mcp.json` : champ JSON racine `_polentaTemplateVersion` (`extractMcpJsonVersion`)
     — les clients MCP ignorent les clés inconnues à la racine, ce champ ne perturbe
     pas la découverte des tools.
2. Compare ce marqueur à la constante courante (`AGENTS_MD_TEMPLATE_VERSION` /
   `MCP_JSON_TEMPLATE_VERSION`, toutes deux `1` au sprint 4 ; `AGENTS_MD_TEMPLATE_VERSION`
   passée à `2` par GH16 — ajout des tools de liens, `4` par T173/GH77, `5` par GH60 — format
   d'objet YAML pur au lieu de `.md` + frontmatter, exemples d'exigence et de test) :
   - **Égal** → **aucune écriture** (mtime/hash strictement inchangés — vérifié
     manuellement, cf. `specs/T122-sprint4.md`).
   - **Absent** (fichier pré-T122/T106, ou créé/édité à la main sans le marqueur) ou
     **périmé** (marqueur < constante courante) → régénération complète (réécriture
     intégrale du fichier).
3. GH447 — `.mcp.json` est aussi **périmé** quand un chemin absolu de sa commande (`command`, ou
   un élément d'`args`) n'existe pas sur ce poste (`extractMcpJsonAbsolutePaths`,
   `WorkspaceService.mcpJsonPathMissing`) : fichier écrit sur un autre poste ou par un ancien build
   (dossier d'extraction `%TEMP%` d'un exécutable portable). Il est alors proposé par la mise en
   conformité (`pendingAgentFiles`, GH336). Le fichier étant commité, deux postes aux chemins
   d'installation différents se le proposent l'un l'autre (choix accepté, #447).

**Pas une comparaison de contenu byte à byte** : si l'utilisateur a ajouté des notes
personnelles en bas d'`AGENTS.md`, elles ne sont PAS effacées tant que la version du
gabarit n'a pas changé (aucune écriture dans ce cas). En revanche, une régénération
déclenchée par un changement de version **écrase tout le fichier** (pas de merge de
contenu, résolution 3-way explicitement hors scope — cf. `specs/T122.md` "Hors
scope") : des notes ajoutées survivent tant que la version ne bouge pas, mais sont
perdues à la prochaine régénération réelle. Vérifié manuellement (cf.
`specs/T122-sprint4.md`) : marqueur à jour → fichier identique byte pour byte,
mtime inchangé ; marqueur périmé → fichier entièrement régénéré (note utilisateur
ajoutée en bas perdue, comme documenté).

À incrémenter (`AGENTS_MD_TEMPLATE_VERSION`/`MCP_JSON_TEMPLATE_VERSION`) à chaque
changement de contenu du gabarit correspondant qui doit se propager aux projets déjà
créés.

---

## 6. Convention d'erreur

Deux catégories (cf. §4) :

- **Erreur de validation métier attendue** → `{ isError: true, content: [...] }`,
  jamais une exception non catchée.
- **Erreur inattendue** (FS, YAML corrompu, bug) → remonte telle quelle, traduite par
  le SDK MCP en erreur de protocole côté client.

---

## 7. Limitations connues

- **Rangement (GH361)** : verrou propre à un clone sur un poste (le client web et un autre poste
  travaillent sur d'autres clones : conflits par fusion git). Une écriture MCP est refusée tant que
  l'application affiche le type ; les services du main qui réécrivent un arbre hors affichage
  (renommage / déplacement / suppression de type) ne prennent pas le verrou court.
  Un bail de l'app expiré (veille de plus de 30 s) laisse, jusqu'à sa reprise, une fenêtre où un
  enregistrement de l'app peut écraser une écriture MCP faite entre-temps.

- **Mode mono-repo par défaut** (§2.3) : sans `--workspace`, un `objectTypeRef` vers un
  composant en repo séparé (nom de montage) retombe silencieusement sur le repo
  produit — pas une erreur, mais pas le comportement attendu pour un tel composant.
  Pour `create_links` (GH16), un objet vivant dans un repo composant n'est pas trouvé
  sans `--workspace` → `OBJECT_NOT_FOUND`.
- **Liens : fenêtre de course inter-process résiduelle** (GH16) — le verrou de
  `createLinks`/`deleteLinks` est propre au process MCP ; une écriture de l'app sur
  `links.yaml` entre la relecture sous verrou et l'écriture MCP (quelques ms) serait
  perdue. Même niveau de risque que les autres écritures YAML read-modify-write.
- **`add_object_type.prefix`** — levée par GH488 : en workspace, le préfixe est vérifié sur tous
  les repos (racine et composants en repo séparé). Sans workspace détecté, seul le repo ouvert est vu.
- **`readonly` non vérifié dans `RequirementsService.create`/`TestsService.create`/
  `CampaignsService.create` eux-mêmes** — le refus `readonly` (bulk import) est une
  garde de la seule couche de validation MCP (`bulk-import-validation.util.ts`),
  appliquée uniquement au chemin MCP ; l'UI reste, comme avant ce ticket, sans
  protection `readonly` sur l'écriture directe (constat préexistant, hors scope).
- **`AuthService`/`SyncService` construits mais jamais réellement invoqués par les
  tools de ce ticket** (§3) — repose sur le comportement actuel du code, pas une
  garantie de type. Un futur sprint qui élargirait l'usage de
  `WorkspaceTreeService`/`SchemaService` au point d'appeler `app.getPath`/`keytar`
  devra vérifier l'absence d'appel réel depuis un tool MCP, ou durcir avec des
  `Noop*Service` typés (alternative déjà envisagée, rejetée par simplicité).
- **Repli silencieux de `SchemaService.readFromDisk()` sur `DEFAULT_SCHEMA`** en cas
  d'échec de lecture/parse (fichier absent ET YAML corrompu traités pareil) —
  désormais exploité par des écritures autonomes (`add_*` depuis un agent MCP, sans
  supervision humaine) : un `schema.yaml` transitoirement illisible pourrait voir un
  `add_*` réussir silencieusement sur un schéma quasi vide et écraser le fichier
  réel. Risque réel, documenté au sprint 3, non corrigé (cross-cutting, partagé par
  tous les appelants de `SchemaService`, hors périmètre de ce ticket).
- **Vue Suivi (GH18)** : `delete_query` ne voit pas les widgets des dashboards privés d'un
  *autre* utilisateur (même limite que l'app) ; course inter-process résiduelle sur
  l'attribution d'un id partagé (mémoire de session propre à chaque process, garde-fou
  anti-écrasement — GH20) et sur un même fichier de dashboard (écriture app + MCP
  simultanées) ; `run_query` reconstruit les index à chaque appel (coûteux sur un très gros
  workspace).
- **Bundles GH74** : `build:mcp-server` produit aussi le worker QuickJS autonome (avec son
  `.wasm`), copie la bibliothèque de départ (`dashboard-lib/`) à côté du bundle, et un bundle ESM
  `vega-compile.mjs` (Vega 6 est ESM seul, avec `await` de premier niveau) chargé par `import()`
  dynamique depuis le serveur CJS — absent : spec non compilée, avertissement `SPEC_UNCHECKED`.
- **Packaging non vérifié de bout en bout** (§2.4) : bundle + mécanisme
  `ELECTRON_RUN_AS_NODE` vérifiés directement ; un build `electron-builder` complet
  (installeur réel) ne l'a pas été dans cet environnement.
- **Passage released par le MCP (GH362)** : seul commit écrit par le serveur. Auteur du commit et du tag :
  config git du repo, sinon `--user` (`McpAuthService`), sinon l'auteur par défaut de la marque — jamais le
  compte de forge de l'app (`auth.json` hors de portée). Les files d'attente des services sont propres à
  chaque process : un commit de l'app au même instant qu'un `release_version` peut se croiser avec lui
  (branche, index, `polenta-pending-tags`) — même classe de course inter-process que ci-dessus.

---

## 8. Fichiers

| Fichier | Rôle |
|---|---|
| `apps/desktop/src/mcp-server/index.ts` | Point d'entrée exécutable (parse args, construit le container, enregistre les tools, connecte `StdioServerTransport`) |
| `apps/desktop/src/mcp-server/container.ts` | DI headless (`createMcpContainer`) |
| `apps/desktop/src/mcp-server/mcp-types.ts` | `paginate`, `jsonToolResult`, `errorToolResult`, `LIST_RESULT_LIMIT` |
| `apps/desktop/src/mcp-server/mcp-json.template.ts` | Contenu/version de `.mcp.json` (`buildMcpJsonContent`, `extractMcpJsonVersion`) |
| `apps/desktop/src/mcp-server/electron-shim.ts` | Substitut d'`electron` pour le bundle packagé (esbuild `--alias`) |
| `apps/desktop/src/mcp-server/tools/schema.tools.ts` | `get_schema` |
| `apps/desktop/src/mcp-server/tools/read.tools.ts` | `list_requirements`, `list_tests`, `list_campaigns` |
| `apps/desktop/src/mcp-server/tools/bulk-import.tools.ts` | `bulk_import_requirements`, `bulk_import_tests`, `bulk_import_campaigns` |
| `apps/desktop/src/mcp-server/tools/schema-mutation.tools.ts` | `add_component`, `add_object_type`, `add_field`, `add_status`, `add_link_type` |
| `apps/desktop/src/mcp-server/tools/links.tools.ts` | `list_links`, `create_links`, `delete_links` (GH16) |
| `apps/desktop/src/mcp-server/tools/results-import.tools.ts` | `import_test_results` (GH129) |
| `apps/desktop/src/cli/index.ts`, `cli/import-results.ts` | CLI `import-results` (GH129, §9) |
| `apps/desktop/src/main/services/results-import.service.ts`, `junit-report.util.ts`, `results-import-files.util.ts` | Import JUnit : correspondance, écriture ; lecture XML ; motifs de fichiers (GH129) |
| `apps/desktop/src/mcp-server/tools/suivi-common.ts` | Helpers vue Suivi : `NO_USER`, `resolveUser`, `assertWritableBranch`, `freshenIndexes`, `runDefinition`, `findVisibleQuery`/`findVisibleDashboard`, `peekSharedId` (GH18) |
| `apps/desktop/src/mcp-server/tools/queries.tools.ts` | `list_queries`, `run_query`, `create_query`, `update_query`, `delete_query` (GH18) |
| `apps/desktop/src/mcp-server/tools/dashboards.tools.ts` | `list_dashboards`, `create/update/delete_dashboard`, `add/update/delete_widget`, `reorder_widgets` (GH18) |
| `apps/desktop/src/main/services/suivi-validation.util.ts` | Validation pure vue Suivi : codes, définition de requête, titres, widget, ordre (GH18) |
| `apps/desktop/src/main/services/readonly-branch.util.ts` | `isReadonlyBranch` (GH18, partagé avec `DashboardSeedService`) |
| `apps/desktop/src/main/services/link-validation.util.ts` | `validateLinkEntries`, `matchesRefs` (GH16, logique pure) |
| `apps/desktop/src/main/services/requirements-index.service.ts` | `reloadLinks`/`createLinks`/`deleteLinks` (GH16 — relecture disque, verrou par repo, écriture unique par lot) |
| `apps/desktop/src/main/services/bulk-import-validation.util.ts` | `validateBulkEntries` (logique métier pure) |
| `apps/desktop/src/main/services/id-counter.util.ts` | `nextCounterId` (T118) + `peekNextCounterId`/`formatCounterId` (T122) |
| `apps/desktop/src/main/services/schema.service.ts` | `addNode`/`addObjectType`/`addField`/`addStatus`/`addLinkType`, `SchemaValidationError`, `withMutationQueue` |
| `apps/desktop/src/main/services/agents-md.template.ts` | `AGENTS_MD_TEMPLATE`, `AGENTS_MD_TEMPLATE_VERSION`, `extractAgentsMdVersion` |
| `apps/desktop/src/main/services/mcp-launch.util.ts` | `resolveMcpServerLaunchConfig` (dev vs packagé) |
| `apps/desktop/src/main/services/workspace.service.ts` | `createNewProject` (écriture initiale), `ensureAgentFiles`/`ensureVersionedFile` (contrôle/régénération à l'ouverture) |
| `apps/desktop/electron-builder.yml` | `extraResources` (bundle mcp-server + `keytar`) |
| `apps/desktop/package.json` | Scripts `mcp-server` (dev), `build:mcp-server` (bundle esbuild), dépendance `@modelcontextprotocol/sdk` |

## 9. Ligne de commande (GH129)

`src/cli/index.ts` → bundle `out/mcp-server/polenta-cli.cjs` (produit par `build:mcp-server`, même
dossier que le serveur, donc copié dans l'application installée ; publié seul en asset de chaque
release GitHub). Node.js 20+ seul : ni Electron, ni `keytar` (jamais chargé : seul `electron-host.ts`
l'importe), ni réseau. Réutilise `createMcpContainer`. Garde stdout comme le serveur (les services
journalisent sur stderr). Commande unique `import-results` (`--repo`, `--junit` répétable, motifs
développés par Polenta, `--campaign`, `--tested-version`, `--executed-by`, `--workspace`, `--dry-run`,
`--json`) ; sortie en anglais ; codes 0 / 1 / 2 (SPEC-TESTS §3.5). Dev : `pnpm --filter @polenta/desktop
cli import-results …` (`src/cli/dev-entry.ts`, marque comme §2.1). Les dépendances ESM qui lisent
`import.meta.url` (fdir, via tinyglobby) reçoivent une valeur par bannière esbuild, dans les deux bundles.
