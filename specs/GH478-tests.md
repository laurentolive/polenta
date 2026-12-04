# GH478 — Scénarios de test

Arbre de test : `Groupe A { A1, Sous-groupe { A2 } }`, `Groupe B { B1 }`, `Vide {}`, `R` (racine).

| # | Scénario | Attendu | Couvert par |
|---|---|---|---|
| 1 | Tableau, tout déplié, clic sur le bouton | A1, A2, B1 et « Sous-groupe » masqués ; Groupe A, Groupe B, Vide, R visibles ; bouton → « Tout déplier » | e2e `gh478-fold-all` |
| 2 | Rechargement de la page | toujours replié | e2e |
| 3 | Clic « Tout déplier » | toutes les lignes, sous-dossier compris | e2e |
| 4 | Un seul sous-dossier replié au chevron | bouton « Tout déplier », qui le déplie | e2e |
| 5 | Document après « Tout replier » dans le Tableau | Document déplié (état propre) ; son bouton replie / déplie le Document seul ; retour Tableau toujours replié | e2e |
| 6 | Titres de dossiers masqués (Tableau et Document) | pas de bouton | e2e |
| 7 | Aucun dossier non vide ; liste vide ; ID obsolètes ou dossier vide dans la liste | pas de bouton / « Tout replier » | unitaire `foldAll.gh478.test.ts` |
| 8 | Sélecteur de tests d'une campagne (mode sélection) | pas de colonne d'action, pas de bouton | manuel (code : `<th>` rendu seulement avec `onEditOpen`) |
| 9 | Filtre actif puis « Tout replier » | dossiers repliés, y compris ceux masqués par le filtre | manuel |
