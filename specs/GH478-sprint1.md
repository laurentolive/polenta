# GH478 — Sprint 1 (résumé)

## Fichiers modifiés
- `apps/desktop/src/renderer/components/system/foldAll.ts` (nouveau) : logique pure (dossiers repliables, action du bouton).
- `apps/desktop/src/renderer/components/system/foldAll.gh478.test.ts` (nouveau) : 5 tests unitaires.
- `apps/desktop/src/renderer/components/system/FoldAllButton.tsx` (nouveau) : bouton à bascule.
- `apps/desktop/src/renderer/components/system/ExcelView.tsx` : bouton dans l'en-tête de la colonne des chevrons (hors liste plate).
- `apps/desktop/src/renderer/components/system/SystemView.tsx` : bouton dans la barre d'outils de la vue Document.
- `apps/desktop/src/renderer/i18n/locales/{fr,en}.json` : `expandAll`, `collapseAll`.
- `apps/desktop/e2e-web/gh478-fold-all.spec.ts` (nouveau) : 3 tests e2e.
- `specs/GH478.md`, `specs/GH478-design.md`, `specs/GH478-tests.md`, `specs/SPEC-SYSTEM-VIEW.md`, `specs/SPEC-INDEX.md`.

## Comportement implémenté
Bouton à bascule : au moins un dossier replié → « Tout déplier » ; sinon « Tout replier » (tous niveaux, dossiers vides exclus). Enregistré comme un repli à la main. Absent sans dossier, en liste plate, et hors mode sélection.

## Divergences par rapport au design
Aucune.

## Mises à jour SPEC
- `SPEC-SYSTEM-VIEW.md` §Vue Excel et §Vue Word : description du bouton.
- `SPEC-INDEX.md` : colonne MAJ = GH478 pour la section Configuration / Vue Excel / Vue Word.

## Vérifications
- `pnpm typecheck`, `pnpm lint` : OK.
- `pnpm test` : 2651 OK, 5 ignorés. Un premier passage a donné 3 échecs (git-core P3, sync R9, tree-edit-locks D2), qui passent seuls et à la relance complète : blocage / collision de temps, sans rapport avec le ticket.
- e2e `gh478-fold-all` + voisins (gh479, gh389 export/clavier, gh463, gh230, gh300, gh203, gh139, gh361, gh476) : 48/48.
- Non lancé : suite e2e complète (réservée au merge de `main`).

## Comment tester à la main
1. Exigences, type avec dossiers imbriqués, vue Tableau : cliquer le bouton de l'en-tête de la colonne des chevrons → tout se replie ; recliquer → tout se déplie.
2. Vue Document : même bouton dans la barre d'outils, indépendant du Tableau.
