# GH499 — Scénarios de test

## Unitaires

- `cellDisplayText` : section, nom, ID d'un nœud sans objet, champ brut, lien `link::` (deux sens
  séparés par ` | `), `link-out::` / `link-in::`, statut → libellé, enum à libellés → libellé,
  couverture → libellé fourni, reflet → texte.
- `documentFilterFieldKeys` : en-tête + champs système + champs du type + colonnes calculées +
  `link::<type>` ; pas de `steps` ; vérification / reflets pour une exigence seulement.
- `fieldFilterKeep` : sans filtre → `undefined` ; un filtre ; deux filtres (ET) ; nœud sans objet
  exclu ; regex invalide ignorée (pas de filtre actif).
- `useColumnFilters.remove` (via la logique pure : clé retirée, objet inchangé si absente).

## e2e — `e2e-web/gh499-document-field-filter.spec.ts`

Type d'exigence créé par IPC (champ enum `priority` à libellés, champ texte `note` non affiché,
deux dossiers), quatre exigences.

1. Vue Tableau : pas de bouton filtre. Vue Document : bouton à droite de 👁.
2. Popup : champs affichés d'abord, puis « Champs non affichés » ; pas d'« Étapes ».
3. Cocher Priorité, saisir `Haute` : seules les cartes « high » ; pastille 1 ; la section sans
   carte retenue disparaît.
4. Cocher Note (non affiché), saisir un mot : ET avec Priorité ; pastille 2.
5. `Échap` dans la saisie de Note : texte vidé, popup encore ouverte ; clic à l'extérieur : popup
   fermée, filtre Priorité toujours actif.
6. Document → Tableau (aucune ligne filtrée par ces filtres) → Document : filtre retrouvé.
7. Combinaison avec le filtre global du panneau.
8. Export docx depuis le Document filtré : seuls les éléments affichés (payload d'export).
9. « Effacer les filtres » : toutes les cartes, pastille absente.
10. Regex invalide (option regex, `(`) : aucune carte exclue.

## Manuel (non automatisé)

- Autre onglet sur le même type : aucun filtre (mécanisme GH479 du hook, déjà couvert par
  `gh479-tab-filters`).
- Filtre sur une colonne calculée non affichée (projet avec requêtes partagées).
- Client desktop : même renderer, vérification visuelle.
