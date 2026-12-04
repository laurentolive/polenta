# GH88 — Design : Content-Security-Policy (desktop et client web)

Spec : `specs/GH88.md` (décisions D1–D8 validées selon recommandation, 2026-12-04).

## Vérification préalable (faite au design)

Point d'architecture dont dépend D3, vérifié par un essai sous Electron 45 (version du repo,
pas 31 comme l'écrit #78) : `session.webRequest.onHeadersReceived` est appelé pour les pages et
scripts chargés en `file://` (`loadFile`), et un en-tête `Content-Security-Policy-Report-Only`
posé là est appliqué (`new Function` et un `<style>` injecté produisent chacun un
`securitypolicyviolation` de disposition `report`, sans blocage). `'self'` couvre les scripts du
même dossier en `file://` (aucune violation `script-src-elem` sur le script local).

Conséquence : la phase 1 desktop marche en production comme en dev, sans dépendre du serveur Vite.

## Vue d'ensemble

Une seule source pour les politiques, `src/shared/csp.ts`, lue par trois poseurs :

| Contexte | Poseur | Phase 1 (rapport) | Phase 2 (appliquée) |
|----------|--------|-------------------|---------------------|
| Desktop, build (`file://`) | `src/main/host/renderer-csp.ts` (webRequest) | en-tête `…-Report-Only` | meta dans `index.html` (D3) + en-tête `Content-Security-Policy` |
| Desktop, dev (`ELECTRON_RENDERER_URL`) | idem | en-tête `…-Report-Only` | en-tête `…-Report-Only` (D7) |
| Client web (serveur) | hook `onSend` de `src/web-server/app.ts` | en-tête `…-Report-Only` | en-tête `Content-Security-Policy` |
| Client web, dev (`pnpm dev:web`, Vite 5180) | plugin Vite `cspDevHeader` | `…-Report-Only` | `…-Report-Only` (D7) |
| Éditeur draw.io web `/drawio-editor/*` (D5) | hook `onSend` | sa politique, `…-Report-Only` | sa politique, appliquée |
| Pages d'information (serveur web, loopback OAuth) (D8) | `infoPage` / `loopback-callback.ts` | politique « page d'information », appliquée dès la phase 1 | idem |

Le passage de phase 1 à 2 = une constante : `CSP_ENFORCED` dans `src/shared/csp.ts`.

## `src/shared/csp.ts` (nouveau)

```ts
export const CSP_ENFORCED = false               // phase 1 ; true au sprint 2 (phase 2)
export type CspDirectives = Record<string, string[]>
export const APP_CSP: CspDirectives             // politique cible de la spec (§ Politique cible)
export const DRAWIO_EDITOR_CSP: CspDirectives   // D5
export const INFO_PAGE_CSP: CspDirectives       // D8
export function serializeCsp(d: CspDirectives): string   // "a b; c d" (ordre stable)
export function appCsp(target: 'desktop' | 'web'): string
export function cspHeaderName(enforced: boolean): 'Content-Security-Policy' | 'Content-Security-Policy-Report-Only'
```

- `APP_CSP` : `default-src 'self'`, `script-src 'self'`, `style-src 'self' 'unsafe-inline'` (D1),
  `img-src 'self' data: blob:` (D6), `connect-src 'self' ws: wss:`, `font-src 'self' data:`,
  `worker-src 'self' blob:`, `frame-src 'self'`, `object-src 'none'`, `base-uri 'self'`,
  `form-action 'self'`.
- `appCsp('web')` ajoute `frame-ancestors 'self'` (en-tête seulement : interdit en meta, et ignoré
  en report-only — il ne vaut qu'en phase 2). `appCsp('desktop')` ne l'ajoute pas (la meta le
  rejetterait avec un avertissement console).
- `DRAWIO_EDITOR_CSP` : `default-src 'self'`, `script-src 'self' 'unsafe-inline' 'unsafe-eval'`,
  `style-src 'self' 'unsafe-inline'`, `img-src 'self' data: blob:`, `connect-src 'self'`,
  `font-src 'self' data:`, `worker-src 'self' blob:`, `frame-src 'self'`, `object-src 'none'`,
  `base-uri 'self'`, `frame-ancestors 'self'`. Les ajouts nécessaires (si la phase 1 en relève)
  restent limités à cette politique.
- `INFO_PAGE_CSP` (D8, option « politique dédiée ») : `default-src 'none'`,
  `style-src 'unsafe-inline'`, `base-uri 'none'`, `form-action 'none'`, `frame-ancestors 'none'`.
  Aucun script n'est autorisé : `unsafe-inline` sur les styles n'ouvre rien. Choix de l'option
  « politique dédiée » plutôt que « classes » : une classe demande une feuille de style, donc un
  `<style>` inline (même directive) ou un fichier servi en plus, pour deux pages d'une ligne.
  Appliquée dès la phase 1 : ces pages n'ont ni script ni ressource externe, rien à mesurer.

Pas d'import Node ni DOM : le module est lu par le main, le serveur web, les configs Vite et les
tests e2e.

## Desktop — `src/main/host/renderer-csp.ts` (nouveau)

```ts
export function rendererCspHeaders(url: string, opts: { rendererRoot: string; devUrl?: string; enforced: boolean }):
  Record<string, string[]> | null
export function installRendererCsp(ses: Electron.Session, opts: …): void
```

- `rendererCspHeaders` (pure, testée) : `null` si l'URL n'est pas une page du renderer (préfixe
  `devUrl`, ou `file://` sous `out/renderer/`), sinon `{ [cspHeaderName(enforced && !devUrl)]: [appCsp('desktop')] }`.
- `installRendererCsp` : `ses.webRequest.onHeadersReceived` sur `defaultSession` (les trois
  fenêtres l'utilisent, aucune `partition` dans `src/main`), ajout seulement pour
  `resourceType === 'mainFrame' | 'subFrame'` (la CSP d'un en-tête ne vaut que pour les documents).
  Appelé dans `app.whenReady()` de `src/main/index.ts`, avant la création de la première fenêtre.
- Un seul écouteur `onHeadersReceived` est permis par session : vérifié, aucun autre dans `src/main`.

## Desktop — meta (phase 2)

Plugin Vite `cspMetaPlugin()` (nouveau, `scripts/vite-csp-plugin.ts`) dans la section `renderer`
d'`electron.vite.config.ts`, `apply: 'build'`, `transformIndexHtml` : injecte
`<meta http-equiv="Content-Security-Policy" content="${appCsp('desktop')}">` en tête de `<head>`
**seulement si `CSP_ENFORCED`**. En phase 1 il n'injecte rien (une meta ne peut pas être en
rapport). Absent en dev (D7). Non branché sur le build web : le serveur pose l'en-tête.

## Client web — serveur

Hook `onSend` enregistré dans `buildServer` (avant les routes), sur toutes les réponses :

- chemin `/drawio-editor/…` → `DRAWIO_EDITOR_CSP` ;
- sinon `appCsp('web')` ;
- nom d'en-tête `cspHeaderName(CSP_ENFORCED)` ;
- une réponse qui porte déjà un en-tête CSP (pages d'information) n'est pas réécrite.

`infoPage()` est rendue par une fonction `sendInfoPage(reply, code, html)` qui pose
`Content-Security-Policy: serializeCsp(INFO_PAGE_CSP)` ; les cinq appels existants passent par elle.

Fonction pure `cspForPath(pathname: string): { name: string; value: string }` exportée pour le test.

## Client web — dev (`pnpm dev:web`)

Plugin `cspDevHeader()` dans `scripts/vite-csp-plugin.ts`, `apply: 'serve'`, `configureServer` :
middleware qui pose `Content-Security-Policy-Report-Only` (politique par chemin, même `cspForPath`
déplacé dans `src/shared/csp.ts` pour être partagé). Ajouté à `vite.web.config.ts`.

## Loopback OAuth (desktop)

`src/main/services/forge/loopback-callback.ts` : `res.writeHead(200, { …, 'Content-Security-Policy': serializeCsp(INFO_PAGE_CSP) })`.

## Relevé des violations (phase 1, AC4/AC9)

`e2e-web/support/csp-violations.ts` (nouveau) :

- `watchCspViolations(context, testInfo)` : `context.exposeBinding('__polentaCspViolation', …)` +
  `context.addInitScript` qui écoute `securitypolicyviolation` sur `document` (frames comprises,
  donc l'iframe de l'éditeur draw.io) et transmet `{ directive, blockedURI, sourceFile, line,
  disposition, documentURI, sample }`.
- Chaque violation est ajoutée à `e2e-web/.results/csp/<workerIndex>.jsonl` avec le titre du test.
- Branché dans `setupSession` (`support/session.ts`), qui crée le contexte de 133 specs sur 135.
- Phase 2 : en fin de test (`afterEach` de `setupSession`), échec si le test a relevé une
  violation (AC4), avec la liste dans le message.

`scripts/csp-violations-report.ts` (nouveau, `tsx`) : lit les `.jsonl`, regroupe par
(directive, URI bloquée, fichier source), écrit `specs/GH88-violations.md` : une ligne par groupe
(directive, URI bloquée, source, nombre, exemples de tests et pages).

Desktop : la suite `e2e-desktop` exige une forge distante (`POLENTA_E2E_SSH`). Le relevé desktop
de la phase 1 se fait par un pilotage Playwright `_electron` du build (`out/main`, profil isolé
`POLENTA_USER_DATA_DIR`) : même écouteur `securitypolicyviolation`, parcours d'ouverture, vues
Word/Excel, dashboard. Le renderer est le même code que le web ; les écarts attendus portent sur
`file://` et les fenêtres PDF/snapshot.

## Sprints

**Sprint 1 — phase 1 (rapport)** : `csp.ts` + tests ; `renderer-csp.ts` + tests + branchement ;
hook serveur + `sendInfoPage` + tests (`app.test.ts`) ; loopback ; plugins Vite (meta inactive,
en-tête dev) ; collecte e2e + rapport ; spec e2e `gh88-csp.spec.ts` (AC1, AC7, AC8, en-têtes) ;
relevé desktop ; exécution de la suite e2e web pour le relevé → `specs/GH88-violations.md`.
**Arrêt (AC9)** : la liste est présentée à l'humain avant la phase 2 — stop prévu par la spec.

**Sprint 2 — phase 2 (application)** : corrections des violations validées, D4 si la visionneuse
exécute `eval`, `CSP_ENFORCED = true`, meta, assertions AC3/AC4/AC5/AC6 en e2e, mises à jour SPEC
(`SPEC-WEB.md` §4, `SPEC-ELECTRON-DESKTOP.md` §2–3), `SPEC-INDEX.md`.

## Alternatives rejetées

- **Desktop en en-tête seulement (pas de meta)** : l'en-tête suffit depuis la vérification ci-dessus,
  mais D3 a validé la meta ; elle reste comme seconde ligne (une fenêtre future créée dans une autre
  session ne serait pas couverte par l'écouteur).
- **Point de collecte `report-uri` côté serveur** : hors scope (spec) ; l'écouteur Playwright couvre
  aussi les iframes et le desktop n'a pas de serveur.
- **Politique par route dans `@fastify/static` (`setHeaders`)** : ne couvre ni `/`, ni le fallback
  SPA, ni les réponses JSON ; le hook `onSend` couvre tout au même endroit.
