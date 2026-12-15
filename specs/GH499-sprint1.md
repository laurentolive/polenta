# GH499 — Sprint 1 (unique) : filtre par champ en Vue Document

## Fichiers modifiés

- `components/system/cellDisplayText.ts` (nouveau) — texte brut / affiché d'une cellule, extrait
  d'`ExcelView`.
- `components/system/documentFieldFilters.ts` (nouveau) — champs proposés, éléments retenus.
- `components/system/DocumentFieldFilterButton.tsx` (nouveau) — bouton + popup.
- `components/system/SystemView.tsx` — état des filtres, remises à zéro, données à calculer,
  bouton, `keepIds` → `WordView`, export Document filtré.
- `components/system/WordView.tsx` — prop `keepIds`, « Aucun élément » quand rien n'est rendu.
- `components/system/ExcelView.tsx` — délègue à `cellDisplayText.ts` (comportement inchangé).
- `components/grid/columnFilters.ts`, `useColumnFilters.ts` — `removeColumnFilter` / `remove`.
- `i18n/locales/fr.json`, `en.json` — 3 libellés.
- Tests : `documentFieldFilters.gh499.test.ts` (10), `e2e-web/gh499-document-field-filter.spec.ts`.

## Comportement implémenté

Conforme à `specs/GH499.md` (Q1–Q4 : filtres propres au Document, texte pour les enums, pas dans
les vues ⚙️, export filtré).

## Divergences avec le design

- `cellDisplayText.ts` placé dans `components/system/` (dépend de `ReflectionCell.tsx`), pas `lib/`.
- Ajouts issus de la revue de code : remise à zéro à « + Nouvel élément » (GH463) ; données tirées
  par un filtre seulement en Vue Document ; texte blanc = pas de filtre ; `Échap` hors saisie
  consommé (sinon le filtre global était effacé) ; `mousedown` arrêté sur la popup (leçon GH416).
- Limite documentée : sous-colonne de colonne éclatée proposée seulement une fois connue.

## Mises à jour SPEC

- `SPEC-SYSTEM-VIEW.md` §Filtre par colonne : la phrase « Non disponible dans la vue Document » est
  remplacée par un renvoi ; nouvelle section §Filtre par champ de la vue Document ; ligne « Filtre »
  dans §Toolbar de la vue document ; renvoi dans §Vue Word.
- `SPEC-INDEX.md` : lignes §global, §Filtre par colonne (+ §Filtre par champ), §Configuration des
  champs / §Vue Word → MAJ GH499.

## Vérifications

- `pnpm typecheck`, eslint des fichiers touchés : OK.
- `pnpm test` : 2706 passés, 5 ignorés (préexistants).
- e2e : `gh499-document-field-filter` (11 étapes), voisins `gh389-excel-export`,
  `gh224-coverage-filter`, `gh479-tab-filters`, `gh493-link-filter`, `gh136-status-label`,
  `gh389-misc`, `gh389-excel-keyboard`, `gh463-create-top` : tous verts.
- Suite e2e complète : non lancée (niveau 3, au push du lot).

## Tester à la main

1. Exigences → un type → Vue Document : entonnoir à droite de 👁.
2. Cocher Priorité (ou Statut), saisir une partie du libellé : cartes filtrées, pastille.
3. Cocher un champ non affiché (sous « Champs non affichés ») : ET.
4. Passer en Tableau (non filtré) puis revenir : filtres retrouvés.
5. Exporter en Word : seuls les éléments affichés.
6. Autre onglet sur le même type : aucun filtre. Colonne calculée non affichée filtrée (projet
   avec requêtes partagées).
