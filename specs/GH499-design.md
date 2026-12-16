# GH499 — Design : filtre par champ en Vue Document

Spec : `specs/GH499.md` (Q1–Q4 validées avec les recommandations, 2026-12-15). Un seul sprint.

## Principe

Le filtrage se calcule dans `SystemView`, qui a déjà toutes les données (objets fusionnés avec les
colonnes calculées, liens, couverture, reflets, numéros de section). Il produit l'ensemble des
`objectId` retenus (`fieldFilterKeep`), passé à `WordView` et à l'export docx/pdf. `WordView` ne
connaît pas les filtres par champ : il exclut simplement les éléments absents de l'ensemble.

Le texte comparé est **le même que dans la Vue Tableau** : la règle « texte affiché d'une cellule »
d'`ExcelView` (`getCellText` + `getCellDisplayText`) est extraite en fonctions pures, appelées par
les deux vues.

## Fichiers

| Fichier | Changement |
|---|---|
| `components/system/cellDisplayText.ts` (nouveau ; d'abord prévu dans `lib/`, placé à côté de `ReflectionCell.tsx` dont il dépend) | `linkCellText`, `rawCellText`, `displayCellText` + contexte `CellTextContext` (numéros de section, liens, libellé de couverture, reflets, libellés de statut, enums à libellés). Pur, testé. |
| `components/system/ExcelView.tsx` | `getLinkCellValue`, `getCellText`, `getCellDisplayText` délèguent aux fonctions pures (comportement inchangé). |
| `components/system/documentFieldFilters.ts` (nouveau) | `documentFilterFieldKeys(...)` : clés proposées, ordre de l'onglet Document de 👁, plus les champs d'en-tête (`section`, `name`, `id`, `status`, `version`), sans `steps`. `fieldFilterKeep(root, objectsById, active, textOf)` : `Set` des objectIds retenus, ou `undefined` sans filtre actif. |
| `components/system/DocumentFieldFilterButton.tsx` (nouveau) | Bouton entonnoir + pastille, popup (cases, saisie + `FilterOptionsToggle`, séparateur « Champs non affichés », « Effacer les filtres »). Fermeture : clic extérieur, nouveau clic, `Échap` hors saisie ; `Échap` dans une saisie vide le texte, consommé (GH33). |
| `components/grid/useColumnFilters.ts` | `remove(key)` : décocher retire le filtre du champ. |
| `components/system/SystemView.tsx` | État `useColumnFilters(clés candidates, repo|type)` (survit au passage Tableau ↔ Document, remis à zéro au changement de type et d'onglet, oublié si le champ disparaît du schéma). Bouton dans la barre d'outils (Document, hors campagne). Couverture / reflets / colonnes calculées chargés aussi quand un filtre actif porte sur eux. `fieldFilterKeep` → `WordView` et export Document (objets restreints à l'ensemble). |
| `components/system/WordView.tsx` | Prop `keepIds?: ReadonlySet<string>` combinée en ET avec le filtre global (cartes et sections) ; « Aucun élément » quand rien n'est rendu. |
| `i18n` fr / en | Libellés du bouton et de la popup. |

## Décisions

- **État dans `SystemView` via `useColumnFilters`** (Q1 : propre au Document) : même cycle de vie
  que les filtres de colonne (GH389, GH479) sans code nouveau ; les « clés visibles » passées au
  hook sont les clés candidates (tous les champs du type), donc un champ masqué garde son filtre.
- **Ensemble d'IDs plutôt que prédicat** : stable entre rendus (mémo), réutilisable tel quel pour
  l'export (`exportObjects` restreints, ce que `buildExportRows` et `buildExportOutline` honorent
  déjà en sautant un nœud sans objet).
- **Colonne calculée filtrée non affichée** : ajoutée aux `visibleKeys` de `useComputedColumns` pour
  être exécutée et fusionnée. Effet de bord accepté : le filtre global cherche aussi dans sa valeur
  (comme pour une colonne calculée affichée).
- **Remise à zéro** aussi à la création par « + Nouvel élément » (`filtersResetSeq`, GH463), et
  couverture / reflets / colonnes calculées tirés par un filtre seulement en Vue Document (revue de
  code du sprint 1).
- **Limite** : une sous-colonne de colonne éclatée (GH126) n'est proposée qu'une fois connue
  (affichée ou découverte par 👁) ; documentée dans SPEC-SYSTEM-VIEW.
- Rejeté : filtrer dans `WordView` (il faudrait y redescendre liens, couverture, reflets et
  libellés, et l'export n'en profiterait pas) ; partager l'état avec `ExcelView` (Q1).

## Sprints

Sprint 1 unique : tout le tableau ci-dessus, tests unitaires des fonctions pures, e2e
`e2e-web/gh499-document-field-filter.spec.ts`, mise à jour `SPEC-SYSTEM-VIEW.md`.
