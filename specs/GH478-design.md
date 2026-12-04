# GH478 — Design

Un sprint.

## Fichiers

| Fichier | Changement |
|---|---|
| `components/system/foldAll.ts` (nouveau) | `collapsibleFolderIds(root)` : dossiers ayant au moins un enfant, tous niveaux. `foldAllAction(root, collapsed)` : `expand` → `[]` si un dossier repliable est replié, sinon `collapse` → tous les dossiers repliables ; `null` s'il n'y en a aucun. Fonctions pures, testées unitairement. |
| `components/system/FoldAllButton.tsx` (nouveau) | Bouton à bascule (icônes `ChevronsUpDown` / `ChevronsDownUp`), `title` / `aria-label` = action à venir, `data-testid="fold-all"`, `data-action`. Ne rend rien si `foldAllAction` vaut `null`. |
| `components/system/ExcelView.tsx` | Le `<th>` vide de la colonne d'action (rendu seulement avec `onEditOpen`) reçoit le bouton, sauf en liste plate (`foldersHidden`). État et écriture : `collapsedFolders` / `onCollapsedFoldersChange` existants. |
| `components/system/SystemView.tsx` | Barre d'outils, vue Document seulement (titres affichés) : bouton sur `collapsedFoldersWord` / `stableCollapsedFoldersWordChange`. |
| `i18n/locales/{fr,en}.json` | `system.systemView.expandAll` / `collapseAll`. |

## Décisions

- **Arbre complet** : `root` vient de `SystemViewContext` (non filtré) ; le filtre n'agit qu'au rendu
  des vues. « Tout replier » replie donc aussi les dossiers masqués par un filtre.
- **Dossiers vides exclus** : les replier ne change rien à l'affichage, et un dossier vide resté dans
  la liste ne doit pas faire basculer le bouton sur « Tout déplier ».
- **Persistance** : même chemin qu'un clic sur un chevron (`persistPrefs`) — rien de nouveau dans le
  format de préférence.
- Rejeté : deux boutons séparés (décision humaine), état partagé Tableau / Document (états
  distincts depuis GH24).
