# GH480 — Scénarios de test

Spec : `specs/GH480.md` (critères §7). Design : `specs/GH480-design.md`.

## Unitaires (vitest)

### activityBarLayout (sprint 1)
- U1 — ordre enregistré sans `versions` (`[…, 'search', 'version']`) → `versions` juste avant `version`.
- U2 — ordre enregistré où `version` a été déplacé en tête → `versions` juste avant lui, en tête.
- U3 — `version` masqué → `versions` visible, `version` masqué.
- U4 — sans disposition enregistrée → ordre par défaut (`versions`, `version` en fin).

### deducePanel (sprint 1)
- U5 — `/versions`, `/versions/backlog`, `/version/V-1`, `/revalidation` → `versions`.
- U6 — `/graph`, `/diff`, `/version-diff`, `/versioning`, `/baseline`, `/local-impact`, `/to-publish` → `version`.

### publishChanges (sprint 2, repo git réel)
- U7 — scénario spec §5.1 : intégration `main` avec SYS-0003, SYS-0007, TEST-0002 ; branche `dev-auto`
  avec SYS-0003 modifié et commité ; disque : SYS-0007 modifié, TEST-0002 supprimé ; `main` avance avec
  SYS-0010 modifié → fichiers exactement `SYS-0003 M`, `SYS-0007 M`, `TEST-0002 D`.
- U8 — fichier non suivi → `A`, `added` = nombre de lignes, `removed` = 0.
- U9 — fichier modifié et commité puis remis sur le disque comme à la base → absent.
- U10 — sur la branche d'intégration, sans commit d'avance, une modification non commitée → la seule ligne.
- U11 — dépôt sans intégration résolvable / sans commit → `base` null, fichiers du statut en `A`, pas d'erreur.
- U12 — fichier binaire modifié → `added`/`removed` null.

### Vue (sprint 2)
- U13 — `isAppMaintainedFile` → sous-groupe « Fichiers de l'application », replié.
- U14 — plus de 50 fichiers → tous repliés à l'ouverture ; 50 → dépliés.

## e2e web

### gh480-panels.spec.ts (sprint 1)
- E1 — barre d'activité : « Versions produit » puis « Modifications », pas de « Version ».
- E2 — clic Modifications (premier de la session) → `/graph` ; clic Versions produit → `/versions` ;
  ouvrir le backlog, aller sur Modifications, revenir sur Versions produit → backlog.
- E3 — panneau Modifications : boutons À publier, Baselines, Graphe, Comparer (et terminal en desktop),
  pas de bouton Versions produit ; l'arbre des repos montre « Fichiers modifiés » quand un fichier est modifié.
- E4 — avec un élément signalé (`needsRevalidation`) : « Impact à vérifier » dans Versions produit, pas
  dans Modifications ; `/revalidation` sélectionne l'icône Versions produit.
- E5 — ordre personnalisé enregistré (localStorage) avant GH480 → `Versions produit` juste avant `Modifications`.

### gh480-to-publish.spec.ts (sprint 2)
- E6 — deux exigences modifiées sur le disque, une créée, une supprimée → 4 lignes à gauche avec
  `ID — titre`, marqueurs A/M/D, `+n / −m` ; 4 sections à droite dans le même ordre.
- E7 — clic sur la 4e ligne → son en-tête en haut de la colonne droite ; défiler vers le haut → la ligne
  surlignée change.
- E8 — repli d'une section : son diff disparaît ; « Tout replier » / « Tout déplier ».
- E9 — édition en Rendu d'un champ d'exigence → en-tête « non enregistré », onglet marqué modifié ;
  « Enregistrer » → fichier écrit (relu par l'API), `updatedAt` posé, diff recalculé ; « Annuler »
  sur une autre section → valeur d'origine.
- E10 — `.polenta/trees/...` modifié → sous-groupe « Fichiers de l'application », replié, sans édition.
- E11 — aucun changement → « Rien à publier ».
- E12 — fichier en cours d'édition modifié sur le disque (écriture directe par l'API de test) →
  « Recharger » dans son en-tête ; le brouillon n'est pas perdu tant qu'on ne recharge pas.

### gh480-publish-dialog.spec.ts (sprint 3)
- E13 — Publier ouvre la fenêtre : titre focalisé, liste des repos, diffs des fichiers modifiés.
- E14 — saisir un titre, Annuler, rouvrir → titre retrouvé.
- E15 — modifier un champ dans la fenêtre sans enregistrer → Publier désactivé avec le message ;
  Échap → confirmation ; « Enregistrer » → Publier actif → publication réussie (commit avec le titre,
  contenu corrigé dans l'intégration) ; fenêtre fermée, titre vidé.
- E16 — branche de travail hors intégration (GH133) : avertissement et case « Fusionner dans … » dans
  le bandeau ; comportement de publication inchangé.
- E17 — non-régression : les specs qui publient (`support/ui.ts` `publish()`, gh468 conflits) passent
  par la fenêtre.

## Manuel (validation finale)

- M1 — desktop : terminal depuis Modifications ; absent depuis Versions produit.
- M2 — projet réel volumineux (> 50 fichiers modifiés) : fluidité du défilement, sections repliées.
- M3 — multi-repo (composant modifié + produit) : groupes par repo, publication des deux.
