# GH88 — Relevé des violations de CSP (phase 1, AC9)

Date : 2026-12-04. Politique en `Content-Security-Policy-Report-Only` (`CSP_ENFORCED = false`),
politiques de `apps/desktop/src/shared/csp.ts`.

## Résultat

**Aucune violation relevée.** Rien n'est à corriger avant la phase 2.

| Parcours | Périmètre | Violations |
|----------|-----------|------------|
| Suite e2e web complète (`npx playwright test`, 4 workers) | 134 specs (`setupSession`), 542 tests passés ; ouverture sur le dashboard Suivi (Vega-Lite) à chaque spec, vues Exigences/Tests/Word/Excel, richtext coloré GH299, visionneuse draw.io (GH117), éditeur draw.io dans son iframe (GH46), merge, impression PDF (headless), bridge `/events` | 0 |
| Desktop buildé (`out/main`, `file://`, profil isolé), `e2e-desktop/gh88-csp.spec.ts` | Démarrage, ouverture d'une copie de la démo, clic sur chaque vue de la barre d'activité | 0 |

Rapport généré : `npx tsx scripts/csp-violations-report.ts` → « Specs relevées : 134 — violations : 0 — groupes : 0 »
(plus `desktop-gh88-csp.jsonl`, vide).

Échecs de la suite, sans rapport avec la CSP (une politique `Report-Only` ne bloque rien) :
- `gh439-version-export` X1 : passe à la relance (`--last-failed`) — instable.
- `gh222-tree-merge` R8 : dépassement de délai en suite complète ; le fichier seul passe (5/5).
  `--last-failed` le relance sans les tests précédents du fichier, dont il dépend, d'où un second
  échec non significatif.

## Le relevé fonctionne

Un relevé vide ne vaut que si le collecteur voit les violations. Vérifié :
- web : `E4` (`gh88-csp.spec.ts`) déclenche un `eval` depuis la page → violation `script-src`
  relevée, disposition `report` ; un essai ponctuel `<img src="https://…">` → violation `img-src`
  relevée ;
- desktop : `AC2` (`e2e-desktop/gh88-csp.spec.ts`) → violation `script-src` relevée en `file://`
  (la politique est bien posée par `webRequest` sur la fenêtre principale).

## Points de la spec tranchés par le relevé

- **R1–R3 (styles inline, `<style>` de React et de vega)** : couverts par `style-src 'unsafe-inline'` (D1), aucune violation.
- **R4 / D4 (visionneuse draw.io, `eval(` dans le fichier vendorisé)** : jamais exécuté sur les
  parcours relevés (rendu Word/Excel, GH117) → **pas de décision D4 à prendre**, la visionneuse
  reste en l'état.
- **R5 / D5 (éditeur draw.io web)** : sa politique dédiée suffit (aucune violation dans l'iframe).
- **R6 (WebSocket)** : `connect-src 'self' ws: wss:` suffit.
- **R7 / D6 (images)** : aucune image distante dans la démo ; `img-src 'self' data: blob:` suffit.
- **R8 / D7 (dev)** : non mesuré par la suite (elle tourne sur le build) ; le dev reste en
  `Report-Only` par construction (`rendererCspHeaders`, `cspDevHeaderPlugin`).
- **R9 / D8 (pages d'information)** : politique dédiée appliquée dès la phase 1 (`E8`, test
  loopback GH51).

## Non couvert par le relevé

- Desktop : fenêtres d'impression PDF et de snapshot draw.io (même `index.html`, même politique,
  mais non ouvertes par le relevé), et R10 (pied de page de `printToPDF`). À vérifier à la main en
  phase 2 (`GH88-tests.md` § Manuel).
- Données réelles des clients : images distantes dans des richtext (D6), diagrammes draw.io avec
  des formes étendues (chemin de la visionneuse qui pourrait appeler `eval`).
