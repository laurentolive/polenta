# GH88 — Sprint 2 : CSP appliquée (phase 2)

Relevé de phase 1 (`specs/GH88-violations.md`, 0 violation) validé par l'humain le 2026-12-04.

## Fichiers

| Fichier | Modification |
|---------|--------------|
| `apps/desktop/src/shared/csp.ts` | `CSP_ENFORCED = true` |
| `apps/desktop/e2e-web/gh88-csp.spec.ts` | E4 : message console de la violation appliquée autorisé (libellé « Evaluating a string as JavaScript violates… ») |
| `specs/SPEC-WEB.md` §4 | Ligne « CSP (GH88) » dans la table des mesures de sécurité |
| `specs/SPEC-ELECTRON-DESKTOP.md` §1 | Encadré « Content-Security-Policy du renderer (GH88) » |
| `specs/SPEC-INDEX.md` | Lignes SPEC-ELECTRON-DESKTOP §1 et SPEC-WEB §global : mots-clés CSP, `MAJ` → GH88 |

## Comportement

- Desktop buildé : meta CSP en tête d'`index.html` (vérifié dans `out/renderer/index.html`) et
  en-tête `Content-Security-Policy` sur les documents du renderer. `pnpm dev` : en-tête
  `Report-Only` (D7).
- Client web : en-tête `Content-Security-Policy` sur toutes les réponses ; éditeur draw.io sous sa
  politique ; pages d'information sous la leur.
- E2E : un test qui provoque une violation échoue (`setupSession`, AC4).
- `eval` refusé dans le renderer, web et desktop (E4, AC2).

Pas de correction de code applicatif : le relevé n'avait aucune violation. D4 sans objet.

## Couverture des AC

| AC | Preuve |
|----|--------|
| AC1 | E1 (web), U8 |
| AC2 | `e2e-desktop/gh88-csp.spec.ts` AC2 (en-tête en `file://`, eval bloqué), meta du build |
| AC3 | E4 (web), AC2 (desktop) |
| AC4 | contrôle de `setupSession` sur toutes les specs web ; relevé desktop |
| AC5 | `gh299-richtext-colors` (couleurs calculées) sous CSP appliquée, sans violation |
| AC6 | `gh117-static-drawio-teardown` (visionneuse draw.io) sous CSP appliquée, sans violation ni erreur console |
| AC7 | E7, `gh46-drawio-edit` (7 tests) sous CSP appliquée |
| AC8 | E3 |
| AC9 | `specs/GH88-violations.md`, validé |
| AC10 | U1 |
| AC11 | U6 (`rendererCspHeaders` : dev toujours Report-Only), `cspDevHeaderPlugin` ; lancement `pnpm dev` non fait (manuel) |
| AC12 | E8, U9, test loopback GH51 |

## Vérifications

- Unitaires complets : 280 fichiers, 2664 tests passés (5 ignorés). Un premier passage avait
  4 échecs dans des tests git (`sync.service.gh414`, `node-checkout.gh337`…) sous charge ; relancée,
  la suite passe entièrement.
- `tsc`, `eslint . --max-warnings=0` : propres.
- Builds `electron-vite build` (meta présente) et `pnpm build:web` : OK.
- E2E niveau 2 sous CSP appliquée : `gh88-csp`, `gh46-drawio-edit`, `gh299-richtext-colors`,
  `gh117-static-drawio-teardown`, `gh183-constellation`, `gh439-version-export`,
  `gh389-excel-export` (23 tests) et `e2e-desktop/gh88-csp` (2 tests) : passés.
- Non lancée : suite e2e web complète sous CSP appliquée (niveau 3, au push).

## Comment tester manuellement

1. Desktop depuis le dossier principal (`pnpm --filter @polenta/desktop build` puis lancer
   `out/main`, ou `pnpm dev`) : ouvrir la démo, Vue Word avec un diagramme draw.io, dashboard Suivi,
   **impression PDF** et **export avec snapshot draw.io** (fenêtres non couvertes par les tests) ;
   F12 → console sans message « Content Security Policy ».
2. `pnpm dev` : l'application démarre normalement ; d'éventuels messages CSP sont en « [Report Only] ».
3. Client web (`pnpm build:web`, serveur) : ouvrir l'éditeur draw.io, enregistrer ; page
   `/auth/logged-out` lisible.
4. Connexion SSO desktop (GH51) : la page « Connexion terminée » du navigateur est mise en forme.
