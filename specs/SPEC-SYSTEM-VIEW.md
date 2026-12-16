# SPEC-SYSTEM-VIEW — Vue Système

## Contexte

La vue Système permet d'explorer, créer, organiser et éditer les éléments d'un composant. Elle remplace l'ancienne organisation en onglets Exigences / Tests / Campagne par un modèle générique piloté par le data model du composant.

> **Note de nettoyage** : Les références aux domaines (SYS, SW, HW, MECA, BAT, PROD) sont des reliquats de l'ancien modèle et doivent être supprimées du code et des autres specs.

---

## Structure générale

```
┌──────────────────┬────────────────────────────────────────────────────┐
│  Panel Système   │  [Composant X / Élément Y]  [↩][↪][🔍][⚙️][vue]  │
│                  ├────────────────────────────────────────────────────┤
│  [Composant / Élément ▼]  ← un seul combobox filtrable (T129)         │
│                  │                                                    │
│                  │         Vue document                               │
│  🔍 [filtre   ]  │     (Excel / Word / Édition)                       │
│                  │                                                    │
│  ▼ Dossier A     │                                                    │
│    ├ elem 1      │                                                    │
│    └ elem 2      │                                                    │
│  ▷ Dossier B     │                                                    │
└──────────────────┴────────────────────────────────────────────────────┘
```

Le panel système (gauche) contient : le combobox Composant / Élément, le filtre et l'arbre. La
zone principale (droite) contient uniquement la vue document et sa toolbar.

---

## État initial

Au premier chargement : l'entrée correspondant au composant racine et à son premier type
disponible est sélectionnée dans le combobox.

---

## Panel Système (gauche)

### Combobox Composant / Élément (T72+T113+T120+T123, puis fusion Élément — T129)

Un seul combobox **filtrable par texte libre** fixe en une action le contexte d'édition — quel
`SystemNode` et quel type d'élément (`ObjectTypeDefinition`) de ce nœud. Avant T129, cette
sélection nécessitait deux comboboxes séquentiels (Composant, puis Élément) ; ils sont fusionnés
ici en un seul, chaque entrée étant une paire (`SystemNode`, type).

- **Entrées** : produit cartésien de la liste des `SystemNode` (racine + toutes les dépendances
  récursives, composants et interfaces confondus, à n'importe quelle profondeur d'imbrication
  locale — T123, cf. §3 `SPEC-TEMPLATES.md`) × les types d'éléments définis sur chacun. Un
  `SystemNode` **sans aucun type défini ne produit aucune entrée** — il n'est pas sélectionnable
  depuis ce combobox (à configurer via l'onglet Structure). Un composant en repo séparé et un
  composant local sont présentés de la **même manière** — aucune notion de "sous-composant"
  n'est exposée à l'utilisateur (T120).
- **Libellé d'une entrée** : chemin du composant (identique au libellé de l'ancien combobox
  Composant — mount name du repo, `label` du `SystemNode`, chemin `›` séparé par des ancêtres
  locaux pour un composant imbriqué, ex. `Boîtier › Capteurs`) suivi de `" / "` puis du `label`
  du type (ex. `Boîtier › Capteurs / Exigence Système`).
- **Groupement** : dans un workspace à **plusieurs repos**, un séparateur visuel (en-tête de
  section) identifie le repo d'origine, regroupant toutes ses entrées (y compris ses composants
  locaux imbriqués). En **mono-repo**, aucun en-tête n'apparaît (rien à désambiguïser) — le
  chemin `›` des composants imbriqués reste affiché, lui, dans tous les cas.
- **Filtrage** : taper du texte filtre la liste par sous-chaîne insensible à la casse sur le
  libellé complet (repo + chemin composant + type). Aucun résultat → message générique "Aucun
  résultat" (`common.noResults`), distinct du message "Aucun composant configuré" affiché quand
  le workspace entier n'a aucune entrée (combobox alors désactivé, ce message devient le
  placeholder du champ).
- **Navigation clavier** : Flèche haut/bas déplace la sélection surlignée dans la liste filtrée
  (avec défilement automatique si elle sort du cadre visible), Entrée valide, Échap referme sans
  changer la sélection.
- Sélectionner une entrée recharge en une seule action tout le contexte (schéma, arbre, index
  requirements/tests/liens) sur le `SystemNode` et le type choisis — plus d'étape intermédiaire
  "type non encore sélectionné".
- Un repo dont le pin (`polenta-repo.yaml`) résout vers un tag/SHA (HEAD détaché) plutôt qu'une
  branche est affiché en lecture seule (bandeau explicite, actions de création/édition
  désactivées) — le repo racine du projet ouvert reste toujours éditable.
- Persisté dans l'URL (`repo`+`node`/`component`+`type`/`level`) et dans la dernière sélection
  restaurée (T52) — format d'URL inchangé par T129, seule la présentation en un unique combobox
  filtrable change.
- Chaque type possède sa propre arborescence indépendante (inchangé).

### Filtre

- Barre de filtre sous les combobox, avec les options de la vue Recherche existante : sensibilité à la casse, mot entier, expression régulière.
- **Mode et périmètre identiques pour l'arbre et les vues document** (T166) : les trois options
  (casse / mot entier / regex) sont honorées de la même façon par l'arbre latéral, la Vue Tableau
  et la Vue Document ; toutes cherchent dans le **nom du nœud + l'`objectId` + toutes les valeurs
  de champs** (champs masqués de la vue inclus), chaque valeur testée séparément. Une expression
  régulière invalide (mode regex) n'exclut aucune ligne ni aucun nœud (pas d'erreur affichée),
  comme pour le filtre par colonne.
- Quand un filtre est actif :
  - Seuls les éléments correspondants sont affichés dans l'arbre, **avec leurs dossiers parents** (hiérarchie préservée).
  - Les groupes collapsés contenant des résultats s'auto-expandent.
  - Les éléments non visibles ne peuvent pas être sélectionnés.
  - La vue document n'affiche que les résultats filtrés.
- **État vide** : si aucun élément ne correspond, afficher `Aucun élément`.
- **Propre à l'onglet et au type** (GH479, GH493) : texte et options du filtre appartiennent à
  l'onglet et au type (repo / nœud / type) où ils ont été saisis ; les autres onglets et les autres
  types du même onglet ne sont pas filtrés. Un lien d'élément vers un autre type arrive donc sans
  filtre sur la cible, et Précédent (ou le retour au type) retrouve le filtre du type d'origine. La
  visibilité de la barre de filtre reste propre à l'onglet. Non persisté (un onglet rouvert ou
  glissé dans une autre fenêtre repart sans filtre).

### Filtre par colonne (vue Tableau — T51 ; toutes les grilles — GH389)

Le même filtre équipe toutes les grilles de l'application (§ Grilles communes) : il porte sur le
**texte affiché** de la cellule (libellé d'un statut, d'une décision, d'un badge ; ID affiché d'un
lien) et se combine en ET avec les filtres propres à l'écran.


- Chaque colonne filtrable de la vue Tableau (toutes sauf `Étapes`) porte une icône
  discrète dans son en-tête. Cliquer dessus ouvre un popover ancré sous l'en-tête,
  avec un champ texte et les mêmes 3 options que la barre de filtre globale
  (sensibilité à la casse, mot entier, expression régulière).
- La colonne `Vérification` (`coverageStatus`, libellée « Couverture » avant GH210) est filtrée sur le libellé affiché par son badge
  (Non couvert / Couvert / Validé / En échec / À revalider, langue de l'interface), comme
  `Statut` sur son libellé (GH136) ; une ligne sans badge a un texte vide. En recherche
  « contient », `couvert` garde aussi « Non couvert » : la regex `^couvert` l'isole (GH224).
- Le filtre se réévalue en direct à la frappe ou au changement d'option (recherche
  "contient" par défaut). Une expression régulière invalide n'exclut aucune ligne
  (pas d'erreur affichée).
- Plusieurs filtres de colonnes actifs simultanément se combinent en **ET** entre eux,
  et en **ET** avec le filtre global de la barre de recherche.
- Les dossiers restent toujours affichés, comme pour le filtre global.
- L'icône d'une colonne filtrée se distingue visuellement (couleur active) de celle
  d'une colonne sans filtre, y compris popover fermé.
- `Échap` dans le popover vide le texte du filtre de la colonne (les options sont
  conservées) et ferme le popover ; un clic en dehors ferme le popover sans vider
  le texte. La touche est consommée par le popover (GH33) : elle ne ferme pas une modale
  qui héberge la vue (sélecteur de tests d'une campagne).
- État local à la vue Tableau, non persisté : réinitialisé au changement de
  composant/type, au changement d'onglet (GH479 : deux onglets sur le même type ne partagent pas
  leurs filtres de colonne ; vaut pour toutes les grilles), ou à la fermeture du projet. Un filtre sur une colonne masquée
  (via la configuration des colonnes visibles) est oublié.
- Vue Document : pas d'en-têtes de colonne ; le même filtre y passe par le bouton « Filtrer par
  champ » (§Filtre par champ de la vue Document, GH499), avec un état propre au Document.

### Filtre par champ de la vue Document (GH499)

- Bouton entonnoir dans la barre d'outils, juste à droite de 👁, en Vue Document seulement (pas pour
  les campagnes). Avec au moins un filtre actif : icône en couleur active et pastille du nombre de
  champs filtrés.
- Popup ancrée sous le bouton : une case par champ du type — d'abord les champs affichés (en-tête de
  carte : section, nom, ID, statut, version ; puis les champs cochés de l'onglet Document de 👁),
  puis, sous « Champs non affichés », les autres (champs système, champs du type, colonnes calculées,
  un type de lien par case). `Étapes` n'est pas proposé. Case cochée : saisie + options casse / mot
  entier / regex ; décocher retire le filtre ; « Effacer les filtres » décoche tout.
- Règle identique au filtre de colonne de la Vue Tableau : texte affiché (libellés de statut,
  d'enum, du badge de vérification, reflets, IDs liés), « contient », regex invalide sans effet, ET
  entre champs et avec le filtre global. Le texte est calculé par les mêmes fonctions
  (`cellDisplayText.ts`) que la Vue Tableau. Une section sans élément retenu n'est pas affichée ;
  aucun élément retenu : « Aucun élément ».
- `Échap` dans une saisie vide son texte (popup ouverte, touche consommée — GH33) ; `Échap` hors
  saisie, clic extérieur ou nouveau clic sur le bouton ferment la popup sans rien vider ni toucher au
  filtre global.
- État propre au Document (pas partagé avec les filtres de colonne du Tableau, qui oublient une
  colonne masquée), non persisté, absent des vues enregistrées : gardé au passage Tableau ↔ Document
  et au changement des champs affichés ; remis à zéro au changement de repo / nœud / type, d'onglet
  (GH479) et à la création par « + Nouvel élément » (GH463) ; oublié si le champ quitte le schéma.
- La couverture, les reflets et les colonnes calculées sont calculés pour un champ filtré même non
  affiché. Limite : une sous-colonne de colonne éclatée (GH126) n'est proposée qu'une fois connue
  (affichée ou découverte par 👁).
- Export depuis la Vue Document (docx, pdf, gabarit) : seuls les éléments retenus.

### Arbre

#### Structure

- Arborescence hiérarchique de **dossiers** et d'**éléments**, profondeur illimitée.
- Hétérogène : un dossier peut contenir à la fois d'autres dossiers et des éléments.
- Les noms peuvent être identiques ; l'unicité est garantie par l'**ID**, généré automatiquement à la création et immuable.

#### Création

Le bouton **`+`** est contextuel et apparaît au survol :
- Au survol d'un **dossier** : crée un élément à l'intérieur.
- Au survol de l'**espace entre deux éléments** : insère un élément à cette position.

Un bouton **`+ Nouvel élément`** permanent est affiché en fin d'arbre (création à la racine).

Le type de l'élément créé est celui sélectionné dans le combobox Composant / Élément. Disponible aussi via clic droit.

#### Menu contextuel (clic droit)

**Sur dossier ou élément :**

| Action | Comportement |
|--------|-------------|
| Créer un élément | À la racine de l'emplacement sélectionné |
| Créer un dossier | À la racine de l'emplacement sélectionné |
| Renommer | Édition inline du nom |
| Supprimer | Avec confirmation (voir ci-dessous) |
| Copier | Ctrl+C |
| Couper | Ctrl+X — remplace le déplacement |
| Coller | Après Copier ou Couper, sur dossier ou élément destination (Ctrl+V) |

**Sur zone vide de l'arbre :**

| Action | Comportement |
|--------|-------------|
| Créer un élément | À la racine |
| Créer un dossier | À la racine |
| Coller | Si presse-papier non vide |

**Règles du Coller**
- Disponible uniquement sur une destination dossier ou élément (pas zone vide).
- Ctrl+V fonctionne si le focus est dans l'arbre et qu'un dossier ou élément est sélectionné.
- Copier un élément : génère un nouvel ID unique.
- Copier un dossier : deep copy avec nouveaux IDs pour le dossier et tous ses enfants.
- Couper : déplace avec tout le contenu.

**Règles de Suppression**
- Élément seul : confirmation simple.
- Dossier non vide : confirmation explicite (suppression en cascade).
- Dossier vide : suppression directe sans confirmation.
- Suppression multi-sélection : opération atomique — un Ctrl+Z restaure l'intégralité.

#### Sélection

La sélection dans l'arbre n'a **aucun impact sur le _contenu_** de la vue document (celui-ci
ne dépend que du filtre global). Elle en pilote en revanche la **navigation** : un clic simple
fait défiler la vue jusqu'à l'élément et l'y encadre (« goto », T164 — voir §Vue Excel / §Vue
Word).

| Geste | Comportement |
|-------|-------------|
| Clic simple | Sélection simple + **goto** dans la vue document (Word/Excel) : scroll jusqu'à la ligne/carte/section de l'élément — ou du dossier — et contour persistant sur celle-ci. Sans effet en Vue Édition. |
| Shift + Clic | Sélection contiguë (pas de goto) |
| Ctrl + Clic | Sélection discrète (toggle) (pas de goto) |
| Double-clic | Ouvre la Vue Édition (sélection simple uniquement) |
| Clic droit | Menu contextuel |
| Clic dans zone vide | Désélectionne tout + efface le contour « goto » |

**Goto (T164)** — déclenché par un clic simple **sans modificateur** sur un item ou un
dossier, et par le **dépôt** d'un drag & drop (recale la vue sur le 1er nœud déplacé). Jamais
par une sélection multiple, ni par la navigation clavier, ni en Vue Édition. Le contour
« élément courant » est retiré au prochain goto, au clic dans le vide de l'arbre, au
changement de composant/type et à l'entrée en Vue Édition. Si l'élément visé n'est pas rendu
dans la vue (dossier replié dans la vue document) : défilement jusqu'au nœud rendu le plus proche
— ancêtre (dossier replié), descendant (titres de dossiers masqués), sinon voisin — sans contour
(GH230, `scrollCandidates` ; avant : no-op silencieux). Depuis GH230, le goto place l'élément **en haut** de la zone
de défilement (sous l'en-tête figé du Tableau), **sans animation**, en ne faisant défiler que la
zone de la vue (pas de `scrollIntoView`, qui décalait aussi le cadre de l'application). Un goto
retire l'ancrage `top` de l'URL (sinon la vue s'y recalait au rendu complet des lignes). Depuis T166, l'arbre et la
vue document appliquent le même filtre (mode + périmètre) — un résultat visible dans l'arbre
l'est aussi dans la vue, il n'y a plus de divergence de filtre en mode regex.

Le même mécanisme (`useScrollToNode` + contour persistant) est réutilisé par la **Vue
Recherche** au clic simple sur un résultat (`SPEC-ELECTRON-DESKTOP` §19.17, T167).

#### Drag & Drop

- Déplacer un ou plusieurs éléments ou dossiers (avec tout leur contenu).
- **Restriction** : drag & drop uniquement si tous les éléments sélectionnés sont au **même niveau**.
- **Feedback** : image fantôme semi-transparente + badge compteur (ex. `3 éléments`) ; ligne indicatrice pour la position de dépôt.
- **Ordre de dépôt** : suit l'ordre de l'arbre (pas l'ordre de sélection).
- Dépôt sur un dossier : déplace à l'intérieur.
- Dépôt entre deux éléments : réordonne à cette position.
- Dépôt sur un élément non-dossier : aucune action.
- Pas de drag & drop entre composants.
- **Echap** annule le drag.
- **Goto au dépôt (T164)** : à la fin d'un dépôt réussi, la vue document est défilée jusqu'au
  1er nœud déplacé (dans l'ordre de l'arbre) et l'encadre — la vue reste synchronisée avec
  l'élément que l'utilisateur vient de déplacer.

#### Navigation clavier

| Touche | Action |
|--------|--------|
| ↑ / ↓ | Naviguer entre les éléments visibles |
| → | Expand dossier |
| ← | Collapse dossier |
| Entrée | Vue Édition (sélection simple uniquement) |
| F2 | Renommer inline |
| Suppr | Supprimer la sélection |
| Ctrl+C/X/V | Copier / Couper / Coller |
| Ctrl+Z/Y | Annuler / Rétablir (Ctrl+Z natif prioritaire dans les champs) |
| Echap | Annuler l'opération en cours |

Navigation clavier de la vue Tableau (grille) : § Grilles communes — Clavier (GH389).

---

## Toolbar de la vue document

Ligne unique en haut de la zone principale, maximisant la densité de la vue document.

```
[Composant X / Élément Y]        [↩] [↪] [🔍] [⚙️] [↕▯] [vue]
```

| Élément | Rôle |
|---------|------|
| **Composant X / Élément Y** | Titre contextuel — nom du composant sélectionné et nom du type d'élément sélectionné |
| **Retour (lien interne)** | GH228 : plus de bouton propre ni de pile `backHistory`. Un lien interne est une nouvelle page de l'historique de l'onglet (`showObject` : `repo`/`node`/`type`/`view`/`item` dans l'URL), et le bouton Précédent `<` de la barre d'onglets y revient, y compris vers un autre repo du workspace (GH105). La vue Édition n'a plus de bouton « Retour » : `Échap` revient à la page précédente de l'onglet si c'est encore la vue système, sinon au dernier mode Tableau / Document positionné sur l'élément. GH229 : tout lien interne est un lien d'élément (§Liens d'élément). |
| **↩ ↪** | Undo / Redo |
| **🔍** | Activer / désactiver le filtre dans le panel gauche |
| **👁** | Configuration des champs visibles (icône œil depuis GH235, anciennement ⚙️) |
| **Filtre** | Vue Document : filtre par champ (GH499, §Filtre par champ de la vue Document) |
| **↕▯** | Hauteur max des lignes — Vue Excel uniquement, masqué pour les campagnes (T168, cf. §Vue Excel) |
| **[vue]** | Sélecteur de vue : Excel / Word (le mode Édition s'active par double-clic ou icône inline, pas par ce sélecteur) |
| **Enregistrer** | Apparaît uniquement si des modifications sont en attente |

---

## Undo / Redo

- **Ctrl+Z** : annule. Les Ctrl+Z natifs des champs texte sont prioritaires.
- **Ctrl+Y** : rétablit.
- **Portée** : toutes les opérations sur l'arbre (créer, renommer, supprimer, copier/couper/coller, drag & drop) + éditions inline Excel et Word.
- **Vue Édition** : pile interne propre. Une fois enregistré, le delta entre dans la pile globale.
- **La pile est conservée après sauvegarde.**
- **Profondeur** : 20 actions.

---

## Liens d'élément (GH229)

Partout où l'interface affiche l'ID d'**un autre** élément (colonnes et sections de liens, puces
de la fiche Édition, campagnes, sélecteur de tests, report, paramètres « Utilisé par », analyse
d'impact, constellation, drill-down et résultats de requêtes, ID écrits dans le texte —
`SPEC-REQ-requirements.md` §3.2g), l'ID est un **lien d'élément** (`components/element/ElementLink`,
navigation et index dans `contexts/ElementNavContext`, monté dans `AppLayout`). Ne sont pas des
liens : l'ID d'un élément dans sa propre ligne / son en-tête, les impressions et exports, un ID
introuvable (texte simple, marqueur « introuvable » dans les puces).

- **Texte** : l'ID affiché du type (`SPEC-REQ-requirements.md` §6.2). Pas d'infobulle native :
  elle recouvrirait la popup d'aperçu, qui donne l'ID Polenta (GH250).
- **Clic** : nouvelle page de l'historique de l'onglet. Exigence / test → vue système, repo /
  composant / type de l'élément (bascule de repo GH105, catégorie suivie), **type de vue** = mode
  courant de l'onglet s'il est sur la vue système (Tableau, Document ou Édition), sinon dernier
  mode Tableau / Document mémorisé du repo de la cible (`objectPage`, `viewModeForLink` de
  `SystemViewContext`). L'élément est ciblé (goto, contour), sélectionné dans le Tableau et dans
  l'arbre de la barre latérale (dossiers parents dépliés, ligne défilée). Campagne → sa fiche.
  Lien vers la page affichée : re-goto sans nouvelle entrée. Cible masquée par un filtre actif du
  Tableau : le filtre est conservé, message « <ID> est masqué par le filtre ».
- **Ctrl / Cmd+clic, clic du milieu** : la même page dans un nouvel onglet ; l'onglet source ne
  change pas (#236). Les fiches `/req` et `/test` ne sont plus la cible des liens.
- **Geste du conteneur** : le `mousedown` / clic sur le lien ne sélectionne ni la ligne ni la
  cellule et n'entre pas en édition ; le double-clic ne déclenche pas l'édition des liens.
- **Popup d'aperçu** : après 500 ms d'immobilité sur le lien ; reste ouverte tant que le pointeur
  est sur le lien ou la popup (grâce de 200 ms), fermée par Échap, un clic, le défilement de la
  page ; une seule à la fois ; ni au toucher ni pendant un glisser. En-tête (ID, ID affiché, type,
  statut, repo s'il diffère, ⚠ revalidation), titre, puis les champs de l'onglet « Popup » du
  ⚙️ du type de l'élément (lecture seule, affichage dense ; liens cliquables sans popup imbriquée).
  Campagne : en-tête et nombre de tests.
- Exception de geste : listes internes à un écran (constellation : recentrer le graphe ; analyse
  d'impact : fiche de l'élément) — le clic simple garde le geste de l'écran, Ctrl+clic et
  l'aperçu suivent la règle commune.
- **Lien d'exécution (GH399)** : une exécution (`TestRun`, ID `<ID du test>-run-NNNN`) est une cible
  de l'index (catégorie `run`), rangée dans le repo de son test. L'index liste les ID de chaque repo
  du workspace (`executions:run-ids`) ; une exécution d'un test introuvable n'est pas indexée.
  - **Clic** : la page d'exécution si sa campagne est ouverte, la relecture sinon. Une exécution
    isolée, une entrée retirée, un essai remplacé ou une campagne introuvable ne naviguent pas, mais
    gardent la popup. La ligne de l'exécution est relue (`executions:history`, cible `{ runId }`) ;
    si la page a changé entre-temps, rien ne se passe.
  - **Popup** : un en-tête (ID, test, verdict, date, testeur, campagne et entrée avec badges, repo
    s'il diffère), puis les colonnes de l'onglet Popup de la vue Exécutions pour le type du test
    (`runPopup`, § Vue Exécutions). Sans notes, sans étapes, sans compte des étapes (GH79).
  - **Emplacements** :
    - Entrée de la grille d'historique (section de l'éditeur, Tableau et Document de la vue
      Exécutions) ; pour une exécution isolée, son ID en grisé. Une entrée en attente reste un bouton
      vers la page d'exécution.
    - Date d'une exécution dépliée dans la vue Validation.
    - Exécutions à l'origine d'une issue.
    - Pastille de résultat d'une entrée exécutée, dans la grille d'une campagne.
    - ID écrits dans le texte (SPEC-REQ §3.2g).
  - **Pas de lien** : l'exécution sur sa propre page, les impressions et les exports.

---

## Grilles communes (GH389)

Toute grille de l'application se comporte comme la vue Tableau. Briques dans
`renderer/components/grid/` : `DataGrid` (grille plate générique, colonnes `GridColumn`), filtres
(`useColumnFilters`), largeurs / gel / ordre (`useColumnLayout`, `GridHeaderCell`), hauteur des lignes
(`RowClamp`), clavier (`gridKeyboard`, `useGridKeyboard`), sélection (`rowSelection`,
`useRowSelection`), préférences (`useGridPrefs`), panneau 👁 (`ColumnPickerPanel`, `ColumnChecklist`),
barre d'outils (`GridToolbar`), export (`exportTable`). La vue Tableau (`ExcelView`) garde son arbre et
ses éditeurs et consomme les mêmes hooks. Une grille peut ne pas proposer une fonction sans objet ;
quand elle la propose, c'est à l'identique (icône, geste, texte). **Aucun tri** nulle part.

- **Barre d'outils**, dans cet ordre : filtres et actions de l'écran, 👁 Colonnes, vues enregistrées
  (grilles rattachées à un type : vue Tableau, Validation), ↕▯ hauteur des lignes (valeur unique du
  poste `polenta:excelRowMaxLines`), Exporter, puis à droite « affichées / total ».
- **Colonnes** : filtre par colonne (§ Filtre par colonne) ; largeur par la poignée (auto avant tout
  réglage, la dernière remplit) ; clic droit sur un en-tête : « Figer jusqu'à cette colonne » /
  « Libérer » ; glisser un en-tête : ordre. Colonnes de tête techniques (chevron de dépli, case) ni
  déplaçables ni redimensionnables, toujours figées.
- **Panneau 👁** : colonnes par groupes, colonnes verrouillées (case grisée), Réinitialiser (colonnes
  seulement) ; cocher / décocher ne déplace que cette colonne (GH235).
- **Préférences** : colonnes visibles et ordre, largeurs, colonnes figées, par utilisateur dans le
  `.pref` du repo affiché, écriture partielle (GH176). Grille rattachée à un type : clé du type
  (Validation : vue `excel` ; historique des exécutions : `executions` ; vue Exécutions : `runExcel`,
  GH400). Grille sans type :
  `grid::<gridId>`, vue `columns` (`version-changes`, `version-tests`, `version-analysis`, `backlog`,
  `campaign-entries`, `campaign-carry`, `campaign-list`, `query-result`, `drilldown`, `parameters`
  — `.pref` de chaque repo —, `compliance`). Les filtres ne sont jamais mémorisés.
- **Clavier** (focus dans la grille, jamais dans un champ ou un éditeur ouvert) : cellule active
  (contour bleu) dès le premier clic ; ↑ / ↓ ligne au-dessus / en dessous (la ligne devient la
  sélection) ; ← / → cellule précédente / suivante, sur un dossier de la vue Tableau ou sur la colonne
  de dépli : replier / déplier ; Tab / Maj+Tab cellule suivante / précédente avec passage de ligne,
  et dans un éditeur ouvert (sauf richtext) valide puis passe ; Maj+↑ / ↓ étend la sélection ;
  Entrée / F2 ouvre l'éditeur d'une cellule éditable, sinon suit le lien de la cellule, sinon l'action
  de la ligne (ouvrir, déplier) ; Espace coche / décoche dans une grille à cases ; Échap : popover de
  filtre, éditeur, cellule active, sélection, puis la modale qui héberge la grille (GH33). La cellule
  active est ramenée dans la zone visible.
- **Sélection** : clic, Maj+clic (plage), Ctrl+clic ; un clic dans une sélection multiple ne la
  réduit pas. Double-clic ou Entrée : action de la ligne (ouvrir l'entrée, le paramètre, le détail
  d'un widget…) ; le simple clic ne fait que sélectionner. Grille à cases : le clic sur la ligne
  coche, la sélection survit aux filtres (GH33). Édition d'une cellule d'une ligne de la sélection :
  appliquée à toute la sélection (T149), échecs listés par ligne.
- **Liens** : tout ID d'un autre élément est un lien d'élément (§ Liens d'élément) ; version et
  validation d'un repo : lien de page (`PageLink`, popup d'en-tête seul) quand l'index les connaît
  dans ce repo, sinon bouton vers la page.
- **Export** (xlsx, `ExportButton` kind `table`) : ce qui est affiché — lignes filtrées dans l'ordre,
  colonnes visibles dans l'ordre avec leur titre, texte affiché (liens = ID séparés par « , » ; une
  valeur `link` reste un hyperlien), colonnes figées figées, largeurs approchées ; nom de feuille /
  fichier = titre de la grille. Lignes dépliées et lignes de groupe non exportées. Une grille peut n'avoir
  **aucun** bouton Exporter (`noExport`) quand sa page porte un export global : page d'une version (GH439 — toutes
  les lignes, colonnes visibles dans l'ordre, sans filtre).
- **Défilement** : mémoire GH300 par onglet + page + grille (`useGridScrollKey`) ; retour par
  l'onglet, Précédent / Suivant ou la barre d'activité sans peindre d'abord le haut. Une grille de
  page qui change d'entité sur la même route est remontée (`key`).

| Grille | Écran | Particularités |
|--------|-------|----------------|
| Validation | Page d'une validation | Vues enregistrées, édition décision / commentaire, lot (`specs/GH204.md` §7, SPEC-REQ §13) |
| Historique des exécutions | Section « Exécutions » | Groupes du panneau 👁, étapes en ligne dépliée, tri retiré |
| Exécutions d'un type de test | Vue Exécutions (GH400) | Même grille ; 👁 de la vue (onglets Tableau / Document / Popup), filtres tenus par la vue, colonne forcée par le lien d'une campagne |
| Changements, tests à exécuter, analyse figée | Page d'une version | Cases ; analyse : statut / commentaire éditables (SPEC-REQ §11.3) ; **sans bouton Exporter** : l'export est celui de la page (GH439, SPEC-REQ §11.5) |
| Exigences d'une version | Page d'une version (section fermée par défaut) | Lecture seule, vérification figée à la release, ni Exporter ni vues d'équipe (GH439, SPEC-REQ §11.5) |
| Backlog | Backlog d'un composant | Cases, inclusion (SPEC-REQ §11.4) |
| Entrées d'une campagne | Page d'une campagne | Pastilles de statut en barre d'outils, actions en dernière colonne, paramètres / duplicata en ligne dépliée (SPEC-TESTS §4) |
| Report depuis une campagne | Sélecteur de tests | Cases, filtre texte de l'écran, entrée indisponible sans case |
| Liste des campagnes | Barre d'activité « Campagnes » | Filtre global de la vue système, « + Nouvelle campagne » |
| Résultat de requête | Page Requête | Colonnes du script (pas de 👁) ; widget table : mode compact (liens et clavier seulement) ; impression : tableau statique (SPEC-DASHBOARDS) |
| Détail d'un widget | Modale | Filtre, largeurs, clavier, liens ; ni 👁, ni export, ni gel |
| Paramètres | Page Paramètres | Une grille par repo, recherche globale, double-clic / Entrée → dialogue |
| Matrice de conformité | Page Conformité | Pas de 👁 ni d'ordre ; lignes de groupe par rôle ; première colonne figée par défaut |

---

## Vue document (zone principale)

Le _contenu_ reflète l'état du filtre — **la sélection dans l'arbre n'a aucun impact
dessus**. Elle en pilote seulement le défilement : un clic simple sur un nœud de l'arbre fait
un « goto » (scroll + contour) vers cet élément dans la vue courante (T164, cf. §Panel
Système › Arbre › Sélection).

| État | Contenu affiché |
|------|----------------|
| Pas de filtre | Tous les éléments de l'arbre (lazy load) |
| Filtre actif | Résultats du filtre uniquement (lazy load) |

**Historique Git (GH446).** Clic droit sur un élément de l'arbre, de la vue Excel ou de la vue Word (exigence,
test, campagne, issue ; version et validation depuis leur panneau) → « Historique » ouvre une popup modale : les
commits qui modifient le fichier de l'objet (`requirements/`, `tests/`, `campaigns/`, `issues/`, `versions/`,
`validations/`), du plus récent au plus ancien. Un commit est sélectionné pour voir le diff du fichier, en Brut ou
Rendu (le choix est mémorisé, `diffPrefs`) ; lecture seule. L'entrée est désactivée quand plusieurs lignes sont
sélectionnées. L'historique GH77 reste dans la section repliée des éditeurs.

### Vue Excel

- Tableau : une ligne par élément, une colonne par champ visible.
- Les dossiers sont des **lignes de groupe collapsables**.
- **Tout déplier / tout replier (GH478)** : bouton à bascule dans l'en-tête de la colonne des
  chevrons. Au moins un dossier replié (même imbriqué) → « Tout déplier » (plus rien de replié) ;
  sinon « Tout replier » (tous les dossiers non vides, à tous les niveaux). Enregistré comme un
  repli à la main (`collapsedFoldersExcel`). Absent sans dossier non vide, en liste plate (titres
  masqués) et sans colonne d'action (mode sélection du sélecteur de tests). Arbre latéral non
  concerné (état propre).
- **Titres de dossiers masquables (T162)** : la case « Afficher les titres des dossiers » du
  panneau ⚙️ (onglet Tableau) retire toutes les lignes de groupe. Les éléments s'affichent
  alors en **liste plate** dans l'ordre de l'arbre, l'état collapsé/déplié des dossiers étant
  ignoré (tous les éléments sont listés). La numérotation de section reste affichée sur les
  éléments (colonne `section` si visible). Le drag & drop de réordonnancement reste possible
  **entre éléments de même dossier parent uniquement** — plus de dépôt « dans un dossier » ni
  de déplacement inter-dossiers (passer par l'arbre latéral ou réafficher les titres).
- **Édition inline (T176)** :
  - **Gestes** : clic simple = sélection de la cellule (contour bleu) et, par remontée, de la ligne —
    n'ouvre jamais d'éditeur ; **double-clic** = ouverture directe (sélectionnée ou non) ; **F2** =
    ouverture de la cellule sélectionnée, curseur en fin (convention Excel ; ignoré si le focus est dans
    un champ de saisie). Toutes les cellules éditables : texte / nombre / date, nom d'élément, richtext,
    enum / statut (liste), `multi_enum` (popover), liens (popover), étapes (dépliage), nom de dossier
    (renommage — le double-clic sur le chevron replie toujours la ligne). Cellules non éditables :
    sélection seulement. Pas de sélection de mot native au double-clic. Un double-clic sur une référence
    de paramètre `{nom}` ou un lien du rendu garde son propre geste (T171).
  - **Éditeur texte iso-typographique** : `<textarea>` transparent dans le `<td>`, qui garde ses marges
    et sa typographie de lecture (le texte ne bouge pas), hauteur = contenu (`field-sizing: content`,
    sans clamp de hauteur), contour de sélection. Champs `text` / `textarea` **multi-lignes** (retours à
    la ligne conservés : une liste `- …` reste sur plusieurs lignes) ; nom, nombre, date : mono-ligne.
    Entrée = retour à la ligne (mono-ligne : valider) ; `Ctrl/Cmd+Entrée` = valider ; `Échap` = annuler ;
    clic extérieur = valider. Valider sans modification n'écrit rien. Après validation / annulation au
    clavier, le focus revient au tableau (F2 / Échap réutilisables).
  - **Curseur au point double-cliqué** : texte — offset calculé sur le rendu lecture avant montage
    (`caretRangeFromPoint`, une référence de paramètre compte pour sa forme brute `{nom}`) ;
    richtext — `posAtCoords` Tiptap au montage (`RichTextField` prop `initialCaret`). Hors du texte →
    fin. Une référence `{nom}` affichée par sa valeur en lecture apparaît en brut en édition (le texte
    autour peut se décaler, le curseur reste au bon caractère).
  - **Réactivité** : la cellule sélectionnée est tenue hors de l'état React de la vue
    (`excelCellStore`, `useSyncExternalStore`) ; les cellules sont mémoïsées (`memo`) et reçoivent des
    actions stables par contexte : un changement de ligne sélectionnée ne re-rend que les lignes, pas les
    cellules. Mesures (300 éléments, 10 colonnes, hauteur max 10) : changement de ligne ~20 ms,
    double-clic → éditeur texte ~28 ms, → richtext ~50–100 ms.
  - **Ouverture de la vue (correctif T176)** : les vues Tableau et Document ne s'affichent qu'une
    fois réunis les colonnes visibles du type (prefs, lues **après** résolution de l'identité),
    l'arbre du type, ses objets, et les liens / la couverture s'ils sont affichés — zone vide en
    attendant (« Chargement… » au-delà de 400 ms). Un seul affichage, directement final : plus de
    colonnes par défaut à cellules vides puis de changement de colonnes. Les libellés des cellules
    sont traduits une fois par la vue (pas de `useTranslation` par cellule) ; le remplissage de la
    largeur par la dernière colonne est en CSS (`min-width: 100%`, dernière colonne sans largeur
    fixe), sans mesure JS du conteneur. Rendu progressif : les 50 premières lignes au premier
    affichage, les suivantes juste après en transition React. Mesure (handstickProduct, 180
    exigences, 27 colonnes, build de production) : tableau affiché ~350 ms après le clic (contre
    ~850–930 ms en 4 états successifs).
- Champs système (ID, date de création, auteur…) : lecture seule, visuellement distincts.
- **Sélection multiple de lignes** : clic simple (sélection simple), Shift+clic (sélection contiguë), Ctrl+clic (sélection discrète/toggle) — indépendante de la sélection de l'arbre du panel gauche.
- **Goto depuis l'arbre (T164)** : la ligne (élément) ou la ligne de groupe (dossier) ciblée
  par un clic simple dans l'arbre reçoit un **contour bleu plein persistant** (`outline`),
  distinct de la surbrillance de sélection de ligne (fond pâle) et de l'`outline` fin/transitoire
  du survol de dépôt. Un seul élément encadré à la fois. La ligne est décalée sous l'en-tête
  figé au scroll (`scroll-margin`).
- **Hauteur max des lignes (T168)** : bouton ↕▯ de la toolbar → popup avec un slider
  **1 à 20 lignes de texte** (valeur affichée « N ligne(s) »), effet immédiat. Défaut :
  **10**. Au bout du slider, une position au-delà de 20 affiche **toutes les lignes** (libellé
  « Toutes les lignes », aucune coupe ni estompage — T170). À 1, cellules mono-ligne tronquées (richtext = première ligne + `¶`). Au-delà, le
  texte passe à la ligne et est coupé par une ellipse après N lignes (hauteur *maximale*, pas
  fixe), cellules alignées en haut. Concerne nom, champs, richtext, `multi_enum`, liens — pas
  les lignes de groupe, ni les colonnes `steps` / `coverageStatus`, ni les cellules en cours
  d'édition.
- **Rendu richtext mis en forme (T169)** : à hauteur max N > 1, une cellule `richtext` affiche
  le Markdown **mis en forme** (`StaticRichTextViewer` variante `compact` : gras, listes,
  titres, tableaux, images, draw.io), limité à N lignes de texte (`max-height`), avec un
  **estompage du bas** (`mask-image`) quand le contenu est coupé. Le rendu n'est construit
  **que pour les cellules visibles à l'écran et une fois le défilement au repos** (~150 ms sans
  `scroll`) : un seul IntersectionObserver (`rootMargin: 0`) et un seul listener partagés
  (`RenderGateProvider` / `useRenderWhenVisibleAtRest`). Les lignes seulement traversées pendant
  un défilement ne sont jamais rendues. Avant son rendu, la cellule affiche le texte brut
  tronqué. Une cellule déjà visible au montage (ouverture, sans défilement) est rendue mise en
  forme **avant la première peinture** (vérification synchrone en effet de layout), sans passer par
  le texte brut. **En tâche de fond**, une fois le visible rendu, les autres cellules le sont par
  lots de 12 pendant les temps morts du navigateur (`requestIdleCallback`, transition React), les
  plus proches de l'écran d'abord (en dessous avant au-dessus) ; suspendu pendant un défilement,
  repris à l'arrêt. Une cellule rendue au-dessus de l'écran ne décale pas la vue (ancrage de
  défilement du navigateur). Mesure (180 exigences, 604 cellules richtext) : tout est rendu ~2,7 s
  après l'ouverture, sans tâche longue (> 50 ms) — l'interface reste réactive. Une cellule rendue le reste. À N = 1 : première ligne brute + `¶`, inchangé.
- **Édition richtext dans la cellule (T169)** : la popup d'édition est supprimée. Double-clic
  (ou F2) sur une cellule richtext (T176) → `RichTextField` monté **dans le `<td>`**, avec la
  toolbar richtext partagée de la Vue Système, en **même typographie que la lecture**
  (`RichTextField variant="compact"`, classes partagées `VIEWER_CLASS_COMPACT`), cadre = contour
  de la cellule. En édition, la cellule ignore la hauteur max et
  prend la hauteur de son contenu, en conservant la largeur de colonne. La ligne en édition
  n'est ni déplaçable (DnD) ni `select-none`, et reste affichée même si la frappe la fait sortir
  d'un filtre. Sortie : `Ctrl/Cmd+Entrée` ou clic extérieur → validation (valeur déjà persistée
  à chaque frappe) ; `Échap` → restauration de la valeur d'origine de chaque objet touché
  (multi-sélection comprise). Un dialogue natif (sélecteur de fichier) ou un menu de l'éditeur
  rendu par portail (menu de tableau, page draw.io) ne ferme pas l'édition. Une seule cellule
  en édition à la fois.
- **Colonnes de lien par sens (GH137)** : pour un type de lien dont le type affiché est à la fois source et cible (ex. `raffinement` sur les EF), l'onglet Tableau de « Champs visibles » propose deux colonnes : `link-out::<type>` (titre `labelSourceToTarget`, liens sortants) et `link-in::<type>` (titre `labelTargetToSource`, liens entrants), chacune avec les seuls IDs de son sens. Le popover ouvert depuis une colonne de sens ne montre et ne crée que ce sens. Un type qui n'est que d'un côté garde la colonne unique `link::<type>`. Compatibilité (`normalizeLinkColumns`, `linkUtils.ts`) : une préférence ou un défaut d'équipe `link::<type>` d'un type « deux sens » vaut les deux colonnes, à sa place ; une clé de sens d'un type redevenu « un sens » vaut `link::<type>` ; rien n'est réécrit à la lecture. Onglet Document inchangé (`link::`). Les clés `link-out::` / `link-in::` ne sont pas exportées (T43).
- **Édition en masse (T149)** : si plusieurs lignes sont sélectionnées et que l'une d'elles fait l'objet d'une édition inline (statut, énumération, texte, richtext, case `multi_enum`), le changement est propagé à toutes les lignes sélectionnées. Pour `multi_enum`, seule la valeur cochée/décochée est basculée sur chaque ligne — les autres valeurs déjà cochées sur les autres lignes ne sont pas écrasées. Les colonnes de lien (`link::`) ne sont pas concernées (mécanisme dédié, par ligne).
- **Colonnes calculées (GH70)** : colonne `query::<ID>` d'une requête partagée qui déclare
  `column` (SPEC-DASHBOARDS §5.2). Valeurs fusionnées dans les objets affichés (cellule, filtre
  global et T51, exports les lisent comme tout champ) ; cellule rendue selon le `type` déclaré, en
  **lecture seule** (fond des champs système ; ni double-clic d'édition, ni F2, ni édition en
  masse) ; richtext mis en forme ; infobulle = `tooltip` de la ligne ; **double-clic** = ouverture
  de la cible `_ids[0]` (`useOpenRowTarget`, entrée de campagne → page d'exécution de l'entrée),
  message d'échec temporaire sous la barre. GH126 : chaque sous-colonne `query::<ID>::<valeur>`
  d'une colonne éclatée est une colonne calculée à part entière (filtre T51, double-clic, exports,
  Vue Word), en-tête = libellé de la sous-colonne. En-tête suffixé `(calc)` (titre = requête, ou
  « libellé du groupe — libellé » pour une sous-colonne), ⚠ si le
  script est en erreur (infobulle `message (fichier:ligne)`) — vue toujours utilisable. La vue
  n'attend pas les scripts : `…` dans les cellules jusqu'au résultat ; largeur auto réservant le
  suffixe et l'icône de filtre. Rafraîchie sans rechargement sur tout changement de données
  (`widget-query-result`). Pas de tri (aucune colonne n'est triable). Mode sélection : affichée si
  visible dans la configuration Tableau, infobulle, pas d'ouverture.
- **Mode sélection (GH33)** : variante de la Vue Excel utilisée par le sélecteur de tests d'une
  campagne ([SPEC-TESTS §4.2](SPEC-TESTS.md)) — prop `selection` d'`ExcelView`, logique pure dans
  `lib/gridSelection.ts`. Absente de la vue système.
  - Lecture seule forcée : ni édition inline / F2, ni renommage, ni DnD de lignes ou de
    colonnes, ni popover de lien (valeurs affichées), ni menu contextuel, ni raccourcis
    (copier/couper/coller/suppr) ; `Échap` remonte à la modale hôte.
  - Sélection par `objectId` (pas par nœud d'arbre), qui peut contenir des objets non affichés
    (autre type, filtrés, dossier replié) — **aucun clic ne les retire**.
  - Colonne de tête de cases, toujours figée. Case de ligne : bascule ce test ; Maj+case :
    applique l'état cible à la plage affichée depuis l'ancre. Clic sur la ligne : simple = seul
    ce test parmi les lignes affichées ; Ctrl = bascule ; Maj = plage (remplace la sélection
    affichée) ; Ctrl+Maj = ajoute la plage. Ancre = dernière ligne cliquée sans Maj ; ancre non
    affichée ⇒ Maj ignoré.
  - Cases de dossier et d'en-tête à trois états (cochée / indéterminée / vide, désactivée si
    aucun test) : portent sur les tests qui passent les filtres, **repli ignoré**. Un clic sur
    une ligne de dossier le replie/déplie (pas de sélection).
  - Repli, colonnes figées et filtres sont locaux à la vue hôte, jamais persistés.

- **Grille commune (GH389)** : clavier (flèches, Tab, Maj+flèches, Entrée = F2 sauf boîte de
  suppression ouverte, dossier : ←/→ replient / déplient) — § Grilles communes ; mode sélection :
  flèches et Espace seulement. **Export Tableau** (xlsx) : lignes affichées (filtres de colonne,
  options du filtre global, dossiers comme à l'écran), colonnes visibles dans l'ordre, texte affiché ;
  colonnes de lien et `Vérification` incluses en texte (ID, libellé). Gabarits GH34 : restreints aux
  éléments affichés. Exports Document / PDF inchangés.

### Vue Word

- Document continu : éléments affichés les uns à la suite des autres.
- Les dossiers deviennent des **sections** :
  - Niveau 1 → H1, … niveau 6 → H6.
  - Au-delà du niveau 6 : style H6 avec indentation croissante.
- **Titres de sections masquables (T162)** : la case « Afficher les titres des dossiers » du
  panneau ⚙️ (onglet Document) retire tous les titres `Hn`. Les cartes d'éléments s'affichent
  à la suite, sans titre intercalé, l'état collapsé/déplié étant ignoré. Le préfixe de
  numérotation de section reste affiché sur chaque carte. Réglage indépendant de celui de la
  vue Tableau.
- **Tout déplier / tout replier (GH478)** : même bouton à bascule que la vue Tableau, dans la barre
  d'outils, sur l'état propre du Document (`collapsedFoldersWord`) ; absent titres masqués.
- **Filtre par champ (GH499)** : bouton de la barre d'outils, cf. §Filtre par champ de la vue
  Document.
- Édition inline : clic sur un champ (curseur `text` au survol).
- Champs système : lecture seule, visuellement distincts.
- **Goto depuis l'arbre (T164)** : la carte de l'élément (ou l'en-tête de section pour un
  dossier) ciblée par un clic simple dans l'arbre reçoit un **anneau bleu plein persistant**
  (`ring`). Un seul élément encadré à la fois.
- **Colonnes calculées (GH70)** : valeur affichée dans le corps de la carte (libellé + `(calc)`),
  lecture seule, infobulle, clic = ouverture de la cible (cf. §Vue Excel).
- Les champs `richtext` sont rendus sans éditeur Tiptap (`StaticRichTextViewer`,
  markdown-it) pour tenir tout le document d'un coup. Les diagrammes draw.io
  qu'ils contiennent sont rendus **paresseusement** au défilement
  (`IntersectionObserver`), une seule fois par occurrence — cf. SPEC-REQ §3.2a
  (T163).

### Vue Édition

- Affiche les champs configurés via ⚙️ pour la vue Édition (réglages indépendants des vues Excel et Word).
- Chaque champ visible est éditable, sauf les champs système (ID, date de création, auteur…) affichés en lecture seule.
- Le rendu est celui du formulaire de création : un champ par ligne, label + contrôle adapté au type (`text`, `richtext`, `enum`, `date`, `boolean`, `drawio`…).
- **Déclencheur** : double-clic sur un élément dans l'arbre (sélection simple uniquement) ou icône Éditer dans les vues Excel / Word — désactivée si multi-sélection.
- Remplace la vue courante dans la zone principale.
- Bouton **Enregistrer** visible si dirty. Bouton **Annuler** / Echap pour revenir (confirmation si modifications en attente).
- Pile Undo interne propre pendant l'édition ; le delta entre dans la pile globale après enregistrement.

---

**Historique des exécutions (GH197)** — section repliable « Exécutions (N) » de la vue Édition d'un
test ou d'une exigence (aussi sur les pages de détail `test.$testId` / `req.$reqId`), entre « Liens » et
« Historique », chargée à l'ouverture. Grille `ExecutionHistoryGrid` (composant réutilisable) : une
ligne par run du test, ou des tests reliés à l'exigence (tout lien test ↔ exigence, règle T179), plus
les entrées en attente des campagnes ouvertes ; entrée retirée (GH73), run remplacé par un nouvel
essai, campagne introuvable marqués. Colonnes (bouton ⚙️ de la grille) par groupe : Exécution (verdict,
date, testeur, durée, origine, notes, équipement, champs d'exécution), Campagne (ID / titre, statut,
baseline, champs), Entrée (`entryId`, exigence de l'instance, paramètres, version du test, report),
Test (grille d'exigence) ; préférence `fieldVisibility[<type>].executions`, défaut verdict / date /
testeur / campagne / entrée + champs d'exécution `defaultVisible`, Réinitialiser. Grille commune
(GH389, § Grilles communes) : panneau 👁 commun à la place du ⚙️, **sans tri**, filtre par colonne,
largeurs, gel, ordre, clavier, export ; test et campagne en liens d'élément ; étapes dépliables
(verdict, commentaire, champs d'étape). L'ID d'entrée ouvre la page d'exécution si la campagne est
ouverte, la consultation du run sinon (Entrée sur la cellule aussi). Données :
canal `executions:history` (lecture seule), rafraîchi sur tout changement de `tests/`, `test-runs/`,
`links/`, `campaigns/`. Limite : une exigence couverte par un test d'un autre repo du workspace n'en
liste pas les exécutions (portée du repo ouvert). Un run antérieur à GH73 (sans `campaignEntry`) est
rattaché à l'entrée de campagne qui le désigne par `runId` (GH400), sinon isolé.

---

## Vue Exécutions (GH400)

Page `/executions` (`components/executions/ExecutionsView`), panneau latéral **Campagnes** : deux
icônes en tête du panneau, **Campagnes** (liste des campagnes, `/product?category=campaign`) et
**Exécutions**, l'icône de la page affichée active. L'icône Campagnes de la barre d'activité rouvre
la dernière des deux pages (avec son URL). Recherche dans **toutes** les exécutions du repo, lecture
seule, données brutes (GH79) — `specs/GH400.md`.

- **Panneau** : sélecteur composant × type limité aux **types de test** (`urlCategory = test` sur
  cette route) ; ni filtre global ni arbre. Un type à la fois : lignes et colonnes `run:<champ>` /
  champs d'étape sont celles de ce type. Sélection mémorisée à part (`…:executions`), distincte de
  l'onglet Tests. Type et mode dans l'URL (`repo`, `node`, `type`, `view=word`).
- **Données** : `executions:history(repoPath, { objectTypeRef })` — tous les runs des tests du type :
  de campagne, isolés, remplacés (badge), d'entrée retirée (badge), campagne introuvable, plus les
  entrées en attente des campagnes ouvertes ; ordre GH197, aucun tri.
- **Tableau** : grille `ExecutionHistoryGrid` (préférence `runExcel` du type), colonne Test toujours
  proposée ; défaut Test, Exigence, Campagne, Entrée, Verdict, Date, Testeur, Version testée + champs
  `defaultVisible` ; navigation GH197 ; export xlsx de la grille. **Filtre par campagne = filtre de
  la colonne Campagne** (filtre commun, non persisté ; « exécution isolée » pour les runs hors
  campagne). Filtres tenus par la vue (`DataGrid.columnFilters`) : partagés avec le Document, remis à
  zéro sur un autre type ou repo.
- **Document** : une fiche par run (pas les entrées en attente) qui passe les filtres du Tableau —
  en-tête (test, verdict, date, testeur, campagne, entrée), champs de l'onglet Document, notes,
  étapes (n°, verdict, commentaire, champs d'étape — le texte des étapes n'est pas dans un run).
  Export docx (`ExportKind` `executions`, textes résolus par le renderer) et PDF
  (`/print/executions`, filtres transmis en JSON).
- **Panneau 👁** (`ExecutionConfigPanel`) : onglets **Tableau** (`runExcel`), **Document**
  (`runWord`, sans l'en-tête de fiche ni les notes, case « Étapes » `steps`, défaut durée / version
  testée / origine / champs `defaultVisible` / étapes) et **Popup** (`runPopup`, défaut vide —
  champs de la popup d'aperçu d'une exécution, § Liens d'élément, GH399). Clés de `fieldVisibility[<nœud>::<type de
  test>]` dans le `.pref` du repo, distinctes de `executions` (section de l'éditeur) et des réglages
  des tests ; « Réinitialiser » retire la clé de l'onglet seulement.
- **Lien « Voir les exécutions »** de la fiche d'une campagne : vue sur le type du premier test de la
  campagne, colonne Campagne affichée (sans écrire la préférence, `DataGrid.forceVisible`) et filtrée
  sur `^<ID> —` (regex, l'ID exact en tête de cellule).

## Configuration des champs — ⚙️

> GH235 : le bouton d'ouverture du panneau (barre d'outils, sélecteur de tests) porte une icône
> **œil** (`Eye`, infobulle « Configurer les colonnes ») et non plus une roue crantée ; « ⚙️ » désigne
> ce panneau dans le reste des specs.

- Choisir les champs à afficher parmi les champs du type d'élément + les champs système.
- **Ordre des colonnes (GH235)** : cocher / décocher une case ne déplace que cette colonne —
  l'ordre réorganisé par glisser-déposer est conservé. Une colonne recochée s'insère juste après
  la plus proche colonne affichée qui la précède dans l'ordre du panneau (en tête sinon)
  (`toggleVisibleField`, `components/system/fieldToggle.ts`).
- **Réglages indépendants par vue** : Excel, Word et Édition ont chacun leur propre sélection de champs.
- **Onglet « Popup » (GH229)** : champs de la popup d'aperçu d'un lien vers un élément du type
  (§Liens d'élément), clé de préférence `popup`. Sans case « titres des dossiers », sans les champs
  déjà dans l'en-tête de la popup (section, nom, ID, statut) ni colonnes calculées ; ordre = ordre
  du panneau. Défaut et « Réinitialiser » : aucun champ (en-tête et titre seuls). Pas d'onglet
  Popup pour un type campagne.
- **Titres de dossiers (T162)** : case « Afficher les titres des dossiers » en haut du panneau,
  propre à l'onglet courant (Tableau / Document), cochée par défaut. Décochée ⇒ liste plate
  sans lignes de groupe / sans sections `Hn` (cf. §Vue Excel / §Vue Word). Persistée dans le
  même objet que la sélection de champs (`showFoldersExcel` / `showFoldersWord`) ; une pref
  écrite avant T162, sans ces clés, vaut « affichés ».
- Sauvegardé **par vue** (Excel / Word / Édition), **par type d'élément**, **par utilisateur**.
- Stockage : fichier local `.{githubaccount}.pref` (clé `fieldVisibility["<nœud>::<type>"]`).
- Option **Réinitialiser par défaut** disponible par vue — **retire** le choix personnel de la vue
  (clés `excel` / `word` et `showFolders*` du `.pref`, GH139) : la vue retombe sur le défaut du
  schéma et le suivra s'il évolue ; « Afficher les titres des dossiers » redevient coché.
- **Défaut de l'équipe (GH139)** : porté par le schéma, `defaultVisible: true` sur un champ
  (`SchemaField`) ou un type de lien (`LinkTypeDefinition`). Colonnes par défaut d'une vue sans
  choix personnel (`defaultVisibleFields`) : section, nom, ID, statut, `version` (exigence) ou
  `steps` (test), puis les champs `defaultVisible` dans l'ordre du schéma (aucun marqué : les 3
  premiers), puis les colonnes des types de lien `defaultVisible` qui concernent le type
  (`link-out::` / `link-in::` en vue Tableau pour un type à la fois source et cible, `link::` sinon).
  Case « Vis. » dans le tableau des champs de l'éditeur de schéma, case « Colonne affichée par
  défaut » sur chaque type de lien. La clé `fieldVisibility` de `polenta-config` (GH45) n'est plus
  lue (avertissement dans le panneau Compte).
- **Sélecteur de tests d'une campagne (GH176)** : le même panneau (`FieldConfigModal`,
  `components/system/FieldConfigModal.tsx`) est ouvert par le ⚙️ du sélecteur, avec un seul onglet
  (pas de barre Tableau / Document), la case Statut cochée et désactivée (infobulle : toujours
  affichée, GH68), un « Réinitialiser » qui supprime `picker` / `showFoldersPicker` (retour aux
  colonnes de la Vue Excel), rendu en portail au-dessus de la modale (`z-[60]`) — `Échap` y est
  intercepté en capture et ne ferme que le panneau. Voir [SPEC-TESTS.md](SPEC-TESTS.md) §4.1–4.2.

**Vues enregistrées nommées (GH203)** — liste déroulante à côté du ⚙️ (`SavedViewsMenu`), vues Tableau
et Document, masquée pour les types campagne. Une vue mémorise la mise en page du type, tous onglets
confondus : `excel`, `word`, `popup`, `showFoldersExcel`, `showFoldersWord`, `freezeColCountExcel`. Ni
les filtres, ni les dossiers repliés, ni la hauteur des lignes, ni `picker` / `executions`.

- **Portées** : Personnelle (`savedViews` de l'entrée du `.pref`) ou Équipe
  (`.polenta/views/<nœud>/<type>.yaml`, `version: 1`, `views: [{ name, settings }]`, écrit sans commit :
  à publier ; retiré avec la dernière vue). Toute personne qui peut publier sur le repo peut modifier
  une vue d'équipe. Le fichier n'est pas modifiable depuis la vue de diff (`isAppMaintainedFile`).
- **Application** : copie des réglages dans le réglage courant, sans lien vivant ; vue active dans
  `activeView` du `.pref`. Réglages différents de la vue (comparaison, ordre compris) : mention
  « modifiée », rien n'est écrit avant « Enregistrer ». Une vue d'équipe changée par un pull n'est pas
  appliquée d'office.
- **Actions** : Enregistrer, Enregistrer sous…, Renommer, Supprimer (avec confirmation), Colonnes par
  défaut (retire le choix personnel de tous les onglets et quitte la vue active).
- **Règles** : nom de 1 à 80 caractères, unique par portée et par type sans tenir compte de la casse.
  Colonne invalide ignorée, jamais réécrite. Vue active disparue : oubliée sans message, réglages
  gardés. Composant en lecture seule : vues d'équipe lisibles et applicables, écriture refusée
  (`READONLY_REPO`). Fichier illisible ou d'un format plus récent : avertissement, groupe Équipe vide,
  écriture refusée (`VIEWS_UNREADABLE`), fichier jamais réécrit, vue active gardée.
- **Schéma** : un renommage de champ ou de type, un déplacement de type et une suppression de type ou
  de nœud sont répercutés sur le fichier d'équipe ; le `.pref` n'est pas migré, comme ses autres
  réglages.
- **Réutilisation** : `settings` est opaque pour le service et pour `SavedViewsMenu`, l'écran fournit
  et applique ses réglages (#204).

**Colonnes calculées (GH70)** — section « Colonnes calculées » (après les champs, avant Étapes /
Liens), onglets Tableau et Document : une case par requête partagée du projet dont `column`
s'applique au type affiché (libellé + `(calc)`, infobulle `QUERY-NNNN — titre`) ; décochées par
défaut (absentes de « Réinitialiser »). Clé `query::<ID>` dans `fieldVisibility`. Colonne
éclatée (GH126) : un **groupe** (libellé + `(calc)`, infobulle `QUERY-NNNN — titre`, « Calcul des
colonnes… » pendant l'exécution, ⚠ + message en erreur) puis **une case par sous-colonne** dans
l'ordre du script, clé `query::<ID>::<valeur>`, décochée par défaut — une nouvelle valeur
(campagne) apparaît décochée sans recharger ; ouvrir ⚙️ exécute les colonnes éclatées pour les
lister ; en chargement ou en erreur, les sous-colonnes cochées restent listées (décochables).
Sous-colonne absente du résultat : clé ignorée, jamais réécrite. Requête
supprimée, rendue privée ou qui ne s'applique plus : clé ignorée à l'affichage et dans les
exports, jamais réécrite. Un script est exécuté si sa colonne est cochée dans l'onglet Tableau ou
Document (les exports suivent l'un ou l'autre) ; export lancé avant la fin du calcul → refus
explicite ; impression PDF : attend les résultats.

**`coverageStatus` (T138)** — champ système représentant le statut de couverture de test d'une
exigence (`not_covered`/`covered`/`validated`/`failing`/`needs_revalidation`, cf.
[SPEC-TRACEABILITY.md](SPEC-TRACEABILITY.md) §2.2), affiché en icône non éditable (jamais de champ
texte/liste éditable). Proposé dans le panneau ⚙️ uniquement pour les types d'objet de catégorie
`requirement` (absent du panneau pour les cas de test), désactivé par défaut. En Excel c'est une
colonne à part entière ; en Word l'icône s'affiche dans l'en-tête de carte, à côté du badge de
statut de cycle de vie. **En Édition, contrairement à ce que dit le paragraphe ci-dessus** — l'onglet
"Édition" du panneau ⚙️ n'existe en réalité pas et `visibleFieldsEdit` n'est pas branché au rendu de
cette vue (écart déjà relevé dans [SPEC-AUDIT.md](SPEC-AUDIT.md) §"Configuration des champs ⚙️",
antérieur à ce ticket) — le badge y est donc affiché **en permanence** pour les exigences plutôt que
d'être désactivable, plutôt que d'élargir ce ticket pour combler cet écart plus général.

**`designStatus` et `validationStatus` (GH210)** — reflets des deux autres statuts d'une exigence (MILESTONE-D §2),
mêmes règles que `coverageStatus` : exigences seulement, décochés par défaut dans ⚙️, colonnes du Tableau, en-tête
de carte du Document, affichés en permanence dans l'Édition. Valeurs : label de la première version released qui
inclut l'exigence avec un état identique (« 1.2.4 ») ; décision de la dernière validation signée du composant avec
le label de sa version (« Conforme (1.2.4) ») ; « — » sinon (SPEC-REQ §13). Filtrés et exportés sur ce texte. Le
label de version ouvre la page de la version. Calcul (`reflections:list`) lancé
seulement si une des colonnes est visible ou la vue Édition ouverte ; invalidé à tout changement de version, de
validation, d'exigence ou de schéma. Les trois colonnes calculées s'appellent Vérification, Design, Validation.

---

## Persistance de l'état

| État | Mécanisme | Clé |
|------|-----------|-----|
| Mode de vue affiché (Excel / Word / Édition) et élément édité ou ciblé par un goto (GH228), ancrage en haut de la vue (GH230) | URL (TanStack Router search params) | `view` (`excel`/`word`/`edit`), `item` (objectId), `top` (objectId) — `/product` et `/components` |
| Dernier mode Tableau / Document (mode par défaut sans `view`) | `localStorage` | `polenta:viewMode:${repoPath}` |
| Hauteur max des lignes Vue Excel (T168) — commune à tous les projets, défaut 10, valeur hors [1, 21] ignorée — 21 = toutes les lignes (T170) | `localStorage` | `polenta:excelRowMaxLines` |
| Repo du workspace sélectionné (T72) | URL (TanStack Router search params) | `repo` (`/product` et `/components`) |
| `SystemNode` (repo ou composant local, imbriqué ou non — T113/T123) et type sélectionnés | URL (TanStack Router search params) | `node`/`type` (`/product`), `component`/`type` (`/components`) |
| Configuration des champs ⚙️ (colonnes visibles + titres de dossiers affichés Tableau/Document — T162 ; colonnes calculées `query::<ID>` — GH70 ; sous-colonnes `query::<ID>::<valeur>` — GH126) | Fichier `.{githubaccount}.pref` dans le repo | `fieldVisibility["<nœud>::<type>"]` = `{ excel, word, edit, showFoldersExcel?, showFoldersWord?, collapsedFolders*?, freezeColCountExcel?, picker?, showFoldersPicker? }`, par type + par utilisateur (`picker` / `showFoldersPicker` : sélecteur de tests, GH176) |
| Vues enregistrées du ⚙️ (GH203) | `.{githubaccount}.pref` (personnelles, vue active) ; `.polenta/views/<nœud>/<type>.yaml`, versionné (équipe) | `fieldVisibility["<nœud>::<type>"].savedViews`, `.activeView` |
| Dernier repo/composant/élément consulté (T52) | `localStorage`, par projet | `polenta:lastSelection:${projectId}` |
| Colonnes, ordre, largeurs, colonnes figées d'une grille sans type (GH389) | `.{githubaccount}.pref` du repo affiché | `fieldVisibility["grid::<gridId>"]` = `{ columns?, colWidthsColumns?, freezeColCountColumns? }` ; historique des exécutions : `colWidthsExecutions?`, `freezeColCountExecutions?` sur la clé du type |
| En-tête replié de la page d'une validation / d'une version (GH389) | `localStorage`, par poste | `polenta.headerCollapsed.validation`, `polenta.headerCollapsed.version` |

**Écriture partielle (GH176)** : `pref:set-field-visibility` fusionne les clés reçues dans
l'entrée existante — une clé absente est conservée, une clé à `null` est supprimée, une entrée
vidée est retirée. La Vue Système n'envoie que la clé modifiée (plus d'objet complet recopié d'une
copie en mémoire) et fusionne le cache `['pref-visibility', …]`, partagé avec le sélecteur. **À la
lecture**, le défaut de l'équipe (`polenta-config`, GH45) est fusionné vue par vue sous le choix
personnel : une vue non choisie personnellement prend le défaut de l'équipe, sinon celui de Polenta.

Absence de `repo` dans l'URL (lien généré avant T72) : résolution sur le repo racine par défaut,
sans erreur.

La persistance via URL permet de partager un lien direct vers un composant/type précis — et,
depuis GH228, vers un élément dans un mode donné.

**GH228 — page dans l'URL, historique Précédent / Suivant** : `SystemViewContext` dérive le mode
(`viewMode`) et l'élément en Édition (`editingNodeId`, nœud dont l'objectId est `item`) de l'URL.
Nouvelle page (PUSH) : choix dans la combobox Composant / Élément (`view`/`item` abandonnés), bascule
Tableau / Document (`showView`), entrée en Édition (`setEditingNodeId`), lien interne
(`showObject`). Même page (REPLACE) : résolutions automatiques (gardent `view`/`item`), goto d'un
clic simple ou d'un dépôt dans l'arbre (`item` seul), clic dans le vide (`item` retiré). Un `item`
encore en résolution garde la vue Édition ; introuvable une fois l'arbre chargé, la vue retombe sur
le dernier mode Tableau / Document. En Tableau / Document, `item` est la cible goto (contour et
défilement au retour sur la page). Nœud sans objet (création en cours) : Édition sans `item`,
complété en REPLACE dès l'objet créé.

**GH230 — bascule Tableau ↔ Document sur le même élément** : les boutons de mode (`switchView`)
lisent dans le DOM de la vue courante l'élément de référence — ligne sélectionnée du Tableau
(`data-selected`), sinon cible goto, sinon (depuis l'Édition) l'élément édité ; la nouvelle page
porte son `item` (goto, contour) — dossier : cible goto locale. Sans sélection, le premier élément
portant un objet affiché en haut de la zone de défilement (`data-view-scroll`, milieu sous le haut
décalé du `scroll-margin-top`) devient l'ancrage **`top`** (objectId) : aligné en haut de la
nouvelle vue, instantanément, sans contour. La page quittée sans `item` reçoit d'abord son propre
`top` en REPLACE, la nouvelle page étant poussée une fois cette URL rendue (deux navigations dans
la même tâche ne feraient qu'une entrée d'historique) : Précédent / Suivant ramènent à la position.
`top` suit les règles d'`item` (gardé par une résolution automatique, abandonné par une nouvelle
page, un goto ou un clic dans le vide) ; ignoré en présence d'`item`. Bouton du mode déjà dans
l'URL : sans effet. Le Tableau rend toutes ses lignes avant de défiler vers une cible.

**T52 — restauration au retour sur la vue** : quand l'URL arrive sans aucun `repo` (retour depuis
un autre panneau, redémarrage de l'app, ancien lien pré-T72), la dernière sélection valide
(repo + composant + type) est relue depuis `localStorage` et réappliquée au lieu du repo racine /
premier élément — à condition que le repo, le composant et le type existent toujours dans le
schéma courant (sinon, retour silencieux au comportement par défaut). Un lien qui précise déjà un
`repo` explicite (même sans `node`) n'est **pas** concerné : il garde son comportement de défaut
« premier élément de ce repo », la restauration ne s'applique qu'à l'entrée totalement vide sur
l'URL. La sélection restaurée est propre à chaque projet (clé indexée par `projectId`).

---

## État vide général

| Situation | Comportement |
|-----------|-------------|
| Premier chargement | Composant racine + premier type sélectionnés automatiquement |
| Composant sans type configuré | N'apparaît pas dans le combobox (aucune entrée pour ce nœud) — configurable via l'onglet Structure |
| Workspace sans aucun type configuré nulle part | Combobox désactivé, placeholder `Aucun composant configuré` |
| Recherche du combobox sans résultat | `Aucun résultat` dans la liste déroulante |
| Arbre sans élément | `Aucun élément` |
| Filtre (barre sous le combobox) sans résultat | `Aucun élément` dans l'arbre et dans la vue document |

> **GH204** — la vue Validation réutilise `SavedViewsMenu` et le service des vues : `settings.excel` porte ses colonnes
> (`decision`, `comment`, `status`, `design`, `coverage`, `impact`, `entry:<champ>`, `field:<champ>`), clé de type
> `<nœud>::<type>` du type validation. Les filtres ne sont pas mémorisés (GH203 Q2).
