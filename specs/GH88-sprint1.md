# GH88 — Sprint 1 : CSP en mode rapport (phase 1)

## Fichiers

| Fichier | Rôle |
|---------|------|
| `apps/desktop/src/shared/csp.ts` (+ test) | Source unique : `CSP_ENFORCED` (phase), politiques application / éditeur draw.io / page d'information, `cspForPath`, `injectCspMeta` |
| `apps/desktop/src/main/host/renderer-csp.ts` (+ test) | En-tête CSP des documents du renderer desktop via `session.webRequest.onHeadersReceived` (`file://` et serveur de dev) |
| `apps/desktop/src/main/index.ts` | `installRendererCsp` au démarrage, avant la première fenêtre |
| `apps/desktop/src/main/services/forge/loopback-callback.ts` (+ test GH51) | Page de retour OAuth : politique « page d'information » (D8) |
| `apps/desktop/src/web-server/app.ts` (+ test) | Hook `onSend` : politique selon le chemin sur toutes les réponses ; `sendInfoPage` pour les pages d'information |
| `apps/desktop/scripts/vite-csp-plugin.ts` | `cspMetaPlugin` (meta du build desktop, inactive en phase 1), `cspDevHeaderPlugin` (`pnpm dev:web`, Report-Only) |
| `apps/desktop/electron.vite.config.ts`, `vite.web.config.ts` | Branchement des plugins |
| `apps/desktop/e2e-web/support/csp-violations.ts`, `support/session.ts` | Relevé des violations de chaque test (frames comprises) dans `e2e-web/.csp/*.jsonl` ; en phase 2, échec du test |
| `apps/desktop/scripts/csp-violations-report.ts` | Regroupement du relevé en tableau Markdown |
| `apps/desktop/e2e-web/gh88-csp.spec.ts` | E1, E3, E4, E7, E8 |
| `apps/desktop/e2e-desktop/gh88-csp.spec.ts` | AC2 (desktop, `file://`) et relevé desktop sans forge (`POLENTA_E2E_DESKTOP_WORKSPACE`) |
| `apps/desktop/.gitignore` | `e2e-web/.csp/` |

## Comportement

Toutes les pages de l'application (desktop et web) reçoivent la politique cible en
`Content-Security-Policy-Report-Only` : rien n'est bloqué. L'éditeur draw.io web reçoit sa propre
politique (D5). Les pages d'information (serveur web, retour OAuth du desktop) ont leur politique
dédiée, appliquée (D8).

## Divergences par rapport au design

- `injectCspMeta` lève une erreur sans `<head>` (revue de code) : le build échoue plutôt que de
  livrer une page sans politique.
- Le relevé est écrit dans `apps/desktop/e2e-web/.csp/`, chemin résolu depuis le module (pas le
  dossier courant).
- Observé : `page.evaluate` (CDP) n'est pas soumis au contrôle d'`eval` ; les tests confient le code
  à la page (`setTimeout` avec chaîne). En `file://`, `documentURI` d'une violation vaut `file`.

## Vérifications

- Unitaires complets : 280 fichiers, 2663 tests passés (5 ignorés, préexistants).
- `tsc` et `eslint . --max-warnings=0` : propres.
- E2E web complète (relevé) : 542 passés, 2 échecs instables sans rapport (détail dans
  `GH88-violations.md`), 14 ignorés.
- `gh88-csp.spec.ts` (web) et `e2e-desktop/gh88-csp.spec.ts` : passés.
- Relevé : **0 violation** (`specs/GH88-violations.md`).

## Revue de code (`/code-review`)

Cinq remarques, toutes traitées : erreur console attendue dans E4 en phase 2 ; état du test vidé
avant les contrôles de `afterEach` ; chemin du relevé indépendant du dossier courant ; `<head>`
avec attributs et absence de `<head>`. La remarque « les messages `[Report Only]` feront échouer
le contrôle console » ne s'est pas vérifiée : la suite complète n'en a relevé aucun.

## Reste pour le sprint 2 (phase 2)

`CSP_ENFORCED = true` (meta du build desktop, en-tête appliqué), contrôles AC3/AC4 actifs
(automatiques via `CSP_ENFORCED`), E5/E6 (couleur richtext, visionneuse), mises à jour SPEC
(`SPEC-WEB.md` §4, `SPEC-ELECTRON-DESKTOP.md`), `SPEC-INDEX.md`, vérifications manuelles desktop
(PDF, snapshot draw.io, `pnpm dev`).
