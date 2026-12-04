# GH88 — Scénarios de test

Réf. : `specs/GH88.md` (AC1–AC12), `specs/GH88-design.md`.

## Unitaires (vitest)

| # | Fichier | Scénario | AC |
|---|---------|----------|----|
| U1 | `src/shared/csp.test.ts` | `appCsp('desktop')` et `appCsp('web')` : `script-src` vaut exactement `'self'` ; ni `unsafe-eval` ni `unsafe-inline` dans `script-src` ni `default-src` | AC10 |
| U2 | idem | `appCsp('web')` contient `frame-ancestors 'self'`, `appCsp('desktop')` non (interdit en meta) | — |
| U3 | idem | `connect-src` couvre `ws:` et `wss:` ; `img-src` = `'self' data: blob:` (pas `https:`) | AC8, D6 |
| U4 | idem | `cspForPath('/drawio-editor/index.html')` → politique draw.io (`unsafe-eval` présent) ; `cspForPath('/drawio-editorX')`, `/`, `/assets/x.js` → politique de l'application | AC7 |
| U5 | idem | `cspHeaderName(false)` = `Content-Security-Policy-Report-Only`, `(true)` = `Content-Security-Policy` | — |
| U6 | `src/main/host/renderer-csp.test.ts` | URL `file://…/out/renderer/index.html?…` → en-tête ; URL du serveur de dev → en-tête toujours `-Report-Only` même si `enforced` (D7) ; URL externe (`https://forge…`), `file://` hors `out/renderer` → `null` | AC2, AC11 |
| U7 | idem | `installRendererCsp` : n'ajoute l'en-tête qu'aux `mainFrame` / `subFrame`, conserve les en-têtes existants | AC2 |
| U8 | `src/web-server/app.test.ts` | `GET /` (build statique de test) → en-tête CSP de l'application, nom selon `CSP_ENFORCED` ; `GET /drawio-editor/index.html` → politique draw.io ; `GET /healthz` → en-tête présent | AC1, AC7 |
| U9 | idem | `GET /auth/logged-out` → `Content-Security-Policy` = politique page d'information (appliquée, `default-src 'none'`), pas réécrite par le hook | AC12 |
| U10 | `src/main/services/forge/loopback-callback.test.ts` (existant ou nouveau) | réponse du `/callback` loopback porte la politique page d'information | AC12 |
| U11 | `scripts/vite-csp-plugin.test.ts` | meta injectée seulement si `enforced`, en tête de `<head>`, contenu = `appCsp('desktop')` | AC2 |

## E2E web (`e2e-web/gh88-csp.spec.ts`)

| # | Scénario | AC |
|---|----------|----|
| E1 | Requêtes HTTP sur `/`, `/web.html`, un asset JS de `index.html` : en-tête CSP présent, `script-src 'self'`, pas d'`unsafe-eval` | AC1 |
| E2 | Ouverture du projet de démo : aucun événement `securitypolicyviolation` (phase 2) | AC4 |
| E3 | Bridge : après ouverture, un événement poussé par `/events` arrive (ex. statut git) et aucune violation `connect-src` | AC8 |
| E4 | `page.evaluate(() => new Function('return 1')())` lève (phase 2) | AC3 |
| E5 | Richtext GH299 coloré : `getComputedStyle(span).color` = couleur enregistrée (repris de `gh299-richtext-colors.spec.ts`) | AC5 |
| E6 | Visionneuse draw.io : un diagramme de la démo s'affiche (SVG rendu), aucune erreur console | AC6 |
| E7 | Éditeur draw.io : la réponse de `/drawio-editor/index.html` porte la politique draw.io ; l'éditeur atteint « Éditeur prêt » (scénario GH46) | AC7 |
| E8 | `/auth/logged-out` : en-tête page d'information, page lisible | AC12 |

**Transverse (AC4)** : `setupSession` relève les violations de chaque test (frames comprises) dans
`e2e-web/.results/csp/*.jsonl`. Phase 1 : relevé seul. Phase 2 : un test qui en relève échoue.

## Relevé de phase 1 (AC9)

1. Suite e2e web complète en report-only.
2. `tsx scripts/csp-violations-report.ts` → `specs/GH88-violations.md`.
3. Relevé desktop (script Playwright `_electron` sur `out/main`, profil isolé) : ouverture de la
   démo, vues Word/Excel, dashboard Suivi, impression PDF, snapshot draw.io → ajouté au même fichier.
4. Présentation à l'humain ; phase 2 après son « Validé ».

## Manuel (après la phase 2)

- Desktop packagé (`pnpm package` ou `out/main`) : ouvrir la démo, Vue Word avec diagramme
  draw.io, impression PDF, dashboard Suivi ; console des outils de développement sans violation.
- `pnpm dev` : l'appli démarre (preamble Fast Refresh non bloqué), violations éventuelles en
  « report-only » seulement (AC11).
- Connexion SSO desktop (GH51) : la page de retour du navigateur s'affiche correctement (AC12).
