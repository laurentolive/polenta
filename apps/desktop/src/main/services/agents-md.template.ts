import type { BrandInfo } from '../../shared/brand-types'

/**
 * Version courante du gabarit `AGENTS.md` (T122 sprint 4, point 7 du spec — absorbe
 * T121). Le fichier généré embarque ce numéro en tête (marqueur
 * `<!-- polenta:agents-md-version:N -->`) : à l'ouverture d'un projet,
 * `WorkspaceService.ensureAgentFiles()` compare ce marqueur à cette constante — un
 * marqueur absent (fichier écrit avant T122, ou par un humain) ou antérieur déclenche
 * une régénération complète ; un marqueur égal ne réécrit RIEN (pas de comparaison
 * byte à byte du contenu, pour ne pas écraser des notes ajoutées par l'utilisateur en
 * bas du fichier tant que le gabarit n'a pas changé — cf. specs/T122.md point 7).
 * À incrémenter à chaque changement de contenu de `buildAgentsMdTemplate` qui doit se
 * propager aux projets déjà créés.
 *
 * GH49 : le nom du produit vient de la marque du binaire (`productName`, lien `website`) ; les
 * noms de fichiers de format (`.polenta/`, `polenta-repo.yaml`) restent tels quels. Version NON
 * incrémentée : pour la marque polenta le texte est identique à la v3, une régénération réécrirait
 * AGENTS.md dans tous les projets existants pour rien. Le marqueur ne compare pas le nom : un
 * projet garde le nom de la marque qui l'a écrit, quelle que soit la marque qui l'ouvre ensuite.
 *
 * GH60 (v5) : format d'objet YAML pur (et non plus `.md` + frontmatter), champs système complets,
 * exemples d'exigence et de test, `.polenta/trees/` et pierres tombales.
 *
 * GH149 (v6) : le statut des exemples vient des statuts du type (premier de la liste à la création).
 * GH150 (v6) : outils de modification (`update_requirements` / `update_tests`) et de la base de
 * paramètres ; l'écriture à la main n'est plus le repli pour ces cas.
 *
 * GH198 (v7) : objet changeset (`changesets/<ID>.yaml`), outils `list_changesets` / `get_changeset` /
 * `create_changeset`.
 *
 * GH243 (v8) : changeset retiré (fichier et outils).
 *
 * GH203 (v9) : `.polenta/views/` maintenu par l'application.
 *
 * GH129 (v11) : outil `import_test_results` (import JUnit, champ `automationId`).
 *
 * GH362 (v12) : écriture des versions (release comprise) et des validations (sans signature).
 *
 * GH488 (v13) : outils de schéma sur un composant en repo séparé (`component`).
 */
export const AGENTS_MD_TEMPLATE_VERSION = 13

const AGENTS_MD_VERSION_MARKER_RE = /<!--\s*polenta:agents-md-version:(\d+)\s*-->/

/**
 * Extrait le numéro de version du marqueur embarqué dans un `AGENTS.md` existant, ou
 * `undefined` si absent/illisible (fichier pré-T122, ou modifié à la main sans le
 * marqueur). Utilisé par `WorkspaceService.ensureAgentFiles()` pour décider si une
 * régénération est nécessaire.
 */
export function extractAgentsMdVersion(content: string): number | undefined {
  const match = AGENTS_MD_VERSION_MARKER_RE.exec(content)
  if (!match) return undefined
  const version = Number(match[1])
  return Number.isFinite(version) ? version : undefined
}

/**
 * Content written as `AGENTS.md` at the root of every new project (T106), and
 * regenerated at the root of any existing project whose marker is absent or stale
 * (T122 sprint 4). Generic and domain-agnostic — describes Polenta's own file format
 * and mechanisms, not business conventions (those live in `.polenta/schema.yaml`
 * and are read by the agent from there). Any AI agent (Claude Code, Cursor,
 * Codex, Copilot, Gemini CLI…) can use this file — it contains no
 * tool-specific instructions.
 */
export function buildAgentsMdTemplate(brand: Pick<BrandInfo, 'productName' | 'website'>): string {
  const name = brand.productName
  const productLink = brand.website ? `[${name}](${brand.website})` : name
  return `<!-- polenta:agents-md-version:${AGENTS_MD_TEMPLATE_VERSION} -->
# AGENTS.md — Repère pour un agent IA sur ce projet ${name}

Ce projet est géré avec ${productLink} : un système de gestion des
exigences et des tests **fichiers d'abord** (pas de base de données) — tout est
versionné dans ce dépôt git, l'application ${name} n'est qu'un viewer/éditeur par-dessus.
Ce fichier donne à n'importe quelle IA (Claude Code, Cursor, Codex, Copilot, Gemini CLI…)
les clés pour respecter l'organisation du dépôt sans avoir accès au code de ${name}.

## Format d'un objet (exigence, test, campagne)

Chaque objet est un fichier **YAML pur**, nommé d'après son ID — pas de frontmatter
(pas de délimiteurs \`---\`), pas de corps Markdown libre : le texte long (énoncé,
justification, critères d'acceptance…) vit dans des champs de \`fields:\`, typiquement de
type \`richtext\` (contenu en Markdown).

| Objet | Fichier |
|---|---|
| Exigence | \`requirements/<ID>.yaml\` |
| Cas de test | \`tests/<ID>.yaml\` |
| Campagne de test | \`campaigns/<ID>.yaml\` |
| Exécution d'un test | \`test-runs/<ID du test>/<ID du run>.yaml\` |
| Liens entre objets | \`links/links.yaml\` (un fichier par repo : le lien est stocké dans le repo de sa source) |

Exemple d'exigence (\`requirements/SYS-0001.yaml\`) :

\`\`\`yaml
id: SYS-0001                    # <prefix>-NNNN, préfixe défini par le type dans le schéma
projectId: ''
branchId: ''
objectTypeRef: root::exigence   # <nœud>::<type d'objet>, voir .polenta/schema.yaml
title: Démarrage rapide
status: draft                   # une valeur des statuts du type ; à la création, le premier de la liste
version: 1
fields:                         # champs définis par le type dans le schéma
  priority: high
  statement: |
    WHEN the user presses the power button
    THE system SHALL start within 500 ms
  acceptanceCriteria: |
    - [ ] Démarrage mesuré < 500 ms
jiraLinks: []
\`\`\`

Exemple de cas de test (\`tests/TEST-0001.yaml\`) — mêmes champs système, plus des
champs de structure fixes (\`preconditions\`, \`equipment\`, \`steps\`, \`postconditions\`) :

\`\`\`yaml
id: TEST-0001
projectId: ''
branchId: ''
objectTypeRef: root::test
title: Mesure du temps de démarrage
status: draft                   # idem : statuts du type dans le schéma
version: 1
preconditions: Batterie chargée à plus de 20 %
equipment:
  - id: EQ-1
    role: chronomètre
    description: Mesure du temps entre l'appui et la mise en route
    required: true
    quantity: 1
steps:
  - order: 1
    action: Appuyer sur le bouton marche
    expectedResult: Le moteur démarre en moins de 500 ms
    notes: null
postconditions: ''
fields: {}
\`\`\`

- **Champs système fixes** (non configurables) : \`id\`, \`projectId\`, \`branchId\`,
  \`objectTypeRef\`, \`title\`, \`status\`, \`version\`, \`jiraLinks\` (exigences) ; pour un test,
  \`preconditions\`, \`equipment\`, \`steps\` (\`{ order, action, expectedResult, notes }\`),
  \`postconditions\`. Posés par ${name} uniquement, jamais à la main : \`needsRevalidation\`
  (écrit seulement quand vrai) et \`history\` (absent tant que vide) — voir « Invariants ».
- **Champs métier** : tout ce qui est sous \`fields:\`, propre à chaque projet — leur
  liste, type et obligation (\`required\`) sont définis dans le schéma, pas ici.
- **Dates** : \`createdAt\`, \`createdBy\`, \`updatedAt\`, \`updatedBy\` d'une exigence, d'un test
  ou d'une issue sont posés par ${name} à chaque modification réelle — **ne jamais les écrire ni
  les corriger à la main** ; une modification hors de l'application ne les met pas à jour.
- **Campagnes et exécutions** : leur structure (instances de test avec copie figée du test,
  résultats…) est gérée par ${name} — les créer via l'application ou les tools MCP
  (\`bulk_import_campaigns\`), pas à la main.
- **Les liens entre objets** (dérivation, vérification…) ne sont pas dans le fichier de
  l'objet : ce sont des ObjectLinks gérés par ${name} séparément, dans
  \`links/links.yaml\` du repo de l'objet source (côté \`sourceRefs\` du type de lien), y compris
  quand la cible est dans un repo composant ; jamais recopiés dans le repo de la cible (à
  créer/supprimer via les tools MCP \`create_links\`/\`delete_links\`).

## Où trouver les règles propres à CE projet : \`.polenta/schema.yaml\`

Ce fichier est la **source de vérité** du modèle de données du projet — à lire avant
toute création ou modification d'objet :

- \`nodes[].objectTypes[]\` : les types d'objets disponibles (préfixe d'ID, catégorie
  \`requirement\`/\`test\`/\`campaign\`, champs custom, statuts).
- \`objectTypes[].fields[].validator\` : si un champ a \`validator: EARS\`, son énoncé doit
  suivre la syntaxe EARS (WHEN/THE/SHALL…) — ne pas l'imposer si le validateur est
  absent, c'est une convention par projet, pas une règle ${name} globale.
- \`objectTypes[].statuses[]\` : les statuts valides pour ce type, avec \`isApproval\`
  (marque l'objet comme validé) et \`isTerminal\` (masqué des listes par défaut).
- \`linkTypes[]\` : les types de liens autorisés entre objets (\`sourceRefs\`/\`targetRefs\`).

Ne jamais assumer un statut, un champ ou un type qui ne serait pas dans ce fichier —
le modèle est entièrement configurable par projet.

## Serveur MCP — interface programmatique préférée si votre client la supporte

Si votre client (Claude Code, Cursor, ou tout autre client MCP) détecte le fichier
\`.mcp.json\` à la racine de ce projet, un serveur MCP ${name} est disponible : **c'est le
mécanisme préféré** pour créer/importer des objets ou modifier le modèle de données —
il applique automatiquement la génération d'ID (sans collision), la résolution
d'\`objectTypeRef\`, la validation des champs requis et le format des fichiers, au lieu
de réimplémenter cette logique en lisant/écrivant les YAML à la main.

Tools disponibles :

- \`get_schema\` — lit le \`.polenta/schema.yaml\` résolu (nœuds, types, champs, statuts, liens).
- \`list_requirements\` / \`list_tests\` / \`list_campaigns\` — explore l'existant (filtres
  par type/statut/texte) pour éviter les doublons avant un import.
- \`list_issues\` / \`get_issue\` / \`create_issue\` / \`update_issue\` — issues (bug, non-conformité…) ; exigences impactées par liens \`issue-impact\` (\`create_links\`), de son composant seulement.
- \`list_validations\` / \`get_validation\` — validations d'une version : décision par exigence, restes à décider.
- \`create_validation\` / \`update_validation\` / \`cancel_validation\` — crée, modifie, annule une validation.
- \`decide_validation\` (décision directe) / \`propose_validation_decision\` (à confirmer) /
  \`confirm_validation_decision\` / \`reject_validation_decision\`. Le MCP ne signe jamais : la
  signature se fait dans l'application.
- \`list_versions\` / \`get_version\` / \`get_version_backlog\` / \`get_version_impact\` / \`get_version_tests\` —
  versions des composants et du produit : changements inclus, composants, backlog, impact, tests à exécuter.
- \`create_version\` / \`copy_version\` / \`update_version\` (champs, statut) / \`include_in_version\` /
  \`remove_from_version\` / \`set_version_impact\` — crée et alimente une version en cours.
- \`get_version_release_preview\` puis \`release_version\` — passage released (**irréversible** : gel et
  tag git) ; les changements inclus doivent être commités.
- \`get_history\` — historique des champs suivis d'un objet (statut par défaut), avec les
  entrées déduites (\`implicit: true\`) quand la valeur courante diffère de la dernière entrée.
- \`bulk_import_requirements\` / \`bulk_import_tests\` / \`bulk_import_campaigns\` — import
  massif avec \`dryRun\` obligatoire par défaut (aperçu des IDs prévisionnels et des
  erreurs, sans rien écrire) ; \`dryRun: false\` écrit réellement, en série, best-effort.
  \`folder\` (exigences, tests) range l'objet créé dans un dossier (voir ci-dessous).
- \`get_tree\` / \`create_folders\` / \`rename_folder\` / \`move_folder\` / \`delete_folders\` /
  \`move_to_folder\` / \`reorder_tree\` — rangement en dossiers des exigences, tests et issues
  d'un type (\`.polenta/trees/\`). Un dossier se désigne par son chemin (\`Sécurité/Batterie\`) ;
  \`get_tree\` montre les dossiers, les objets rangés et les non classés. Écritures avec \`dryRun\`
  par défaut ; \`delete_folders\` ne supprime jamais d'objet (ils redeviennent non classés).
  **\`TREE_LOCKED\`** : l'utilisateur affiche ce rangement dans ${name} — lui demander d'afficher un
  autre type ou un autre onglet, puis réessayer (\`get_tree\` et les aperçus le signalent par
  \`locked\`).
- \`import_test_results\` — importe des rapports JUnit XML comme exécutions des cas de test
  (correspondance par le champ \`automationId\` du test, \`classname.name\` puis \`name\` ; secours par
  la propriété JUnit \`requirement\`). \`dryRun\` par défaut : relire les non mappés et ambigus, puis
  \`dryRun: false\`. Avec \`campaignId\`, les runs sont rattachés aux entrées de la campagne. La même
  commande existe sans agent : \`polenta-cli.cjs import-results\`.
- \`update_requirements\` / \`update_tests\` — modifie des objets existants par ID (titre,
  statut, \`fields\` en fusion partielle, une clé à \`null\` retire le champ ; pour un test,
  \`preconditions\`, \`postconditions\`, \`steps\`, \`equipment\`). \`dryRun\` par défaut (avant/après
  par champ) ; l'écriture alimente l'historique, la version et la revalidation des éléments liés.
- \`list_parameters\` / \`set_parameters\` / \`delete_parameter\` — base de paramètres
  (\`parameters/parameters.yaml\`, références \`{nom}\`). \`set_parameters\` crée ou modifie, avec
  \`dryRun\` par défaut ; \`delete_parameter\` est refusé tant qu'un élément non terminal l'utilise.
- \`delete_requirements\` / \`delete_tests\` — suppression définitive par ID, pour corriger un
  import (doublon, mauvais lot) : \`dryRun\` par défaut, refusée pour un objet lié, présent dans une
  campagne, inclus dans une version ou cité par une validation (\`OBJECT_IN_USE\`). Un objet
  abandonné passe plutôt au statut terminal de son type.
- \`list_links\` / \`create_links\` / \`delete_links\` — liens entre objets (vérification,
  implémentation…). \`create_links\`/\`delete_links\` ont \`dryRun\` par défaut ; \`create_links\`
  vérifie le type (\`linkTypes\` de \`get_schema\`), l'existence des objets, la compatibilité
  \`sourceRefs\`/\`targetRefs\` et l'absence de doublon, sur tous les repos du workspace ; le lien
  est écrit dans le repo de sa source (\`storedIn\`), refusé (\`READONLY_REPO\`) si ce repo est en
  lecture seule (composant épinglé).
- \`get_data_contract\` / \`list_templates\` / \`test_script\` — vue Suivi : une requête est un
  **script de données** JS (\`export default (data, polenta) => rows\`) sur le graphe du projet.
  \`get_data_contract\` donne les types du graphe et les conventions (\`_ids\`, agrégation en JS,
  drill-down, jetons de couleur) ; \`list_templates\` les modèles (requête, widget) et leurs
  paramètres ; \`test_script\` exécute un script (et une transformation) sur les données réelles,
  sans rien enregistrer — itérer avec lui avant de créer une requête.
- \`list_queries\` / \`run_query\` / \`create_query\` / \`update_query\` / \`delete_query\` —
  requêtes : \`script\` écrit à la main, ou \`template: { id, params }\` (code généré). \`run_query\`
  retourne colonnes + lignes : à appeler avant de créer un widget pour connaître les colonnes.
  Une requête SQL d'avant GH74 est en lecture seule (à réécrire en script). **Paramètres choisis à
  l'affichage** (GH93) : une requête déclare \`parameters\` (campagne, composant, type d'objet,
  énumération, texte, période) ; le dashboard affiche un sélecteur par paramètre et le script lit
  \`polenta.params\` (ex. une seule campagne au lieu de toutes) ; \`run_query\` / \`test_script\`
  acceptent \`params\` pour les valeurs.
  **Colonnes calculées** (GH70) : une requête **partagée** qui déclare \`column\` (libellé,
  \`appliesTo\` catégories / types, type de champ, valeurs d'un enum) devient une colonne proposée
  dans la Vue Système (panneau des champs, vues Tableau et Document) ; son script renvoie une ligne
  par élément (colonnes \`idColumn\` / \`valueColumn\` / \`tooltipColumn\`, défaut \`id\` /
  \`value\` / \`tooltip\` ; \`_ids\` = cible), y compris une requête générée par un modèle, sans la
  détacher (modèle \`campaign-last-result\` : dernier résultat de campagne de chaque test).
  Colonne **éclatée** (GH126) : \`splitColumn\` (+ \`splitLabelColumn\` pour le libellé) → une
  sous-colonne par valeur distincte de cette colonne du résultat (ex. une par campagne, 50 au
  maximum) ; le script renvoie alors une ligne par (élément, sous-colonne) (modèle
  \`campaign-results\` : résultat de chaque test dans chaque campagne).
- \`list_dashboards\` / \`create_dashboard\` / \`update_dashboard\` / \`delete_dashboard\` /
  \`add_widget\` / \`update_widget\` / \`delete_widget\` / \`reorder_widgets\` — dashboards. Un widget
  référence une requête sauvegardée et porte soit \`template: { id, params }\` (paramètres = colonnes
  du résultat), soit \`transform\` (JS facultatif, \`(rows, polenta) => rows\`) + \`spec\` Vega-Lite
  (\`"data": { "name": "rows" }\`, pas d'\`aggregate\`). Taille : \`size\` (\`sm\` / \`md\` / \`lg\`) ou
  dimensions en px \`width\` (240 à 1104) et \`height\` (160 à 720) ; un widget tableau sans \`height\`
  s'ajuste à son nombre de lignes. Toutes les écritures ont \`dryRun\` par
  défaut. Les objets **privés** ne sont accessibles que si le serveur est lancé avec
  \`--user <login>\` (ou \`POLENTA_USER\`) ; sinon seul le scope partagé est visible et modifiable.
- \`list_library\` / \`read_library_module\` / \`write_library_module\` — bibliothèque JS du projet
  (\`dashboards/lib/\`), importable par les scripts (\`import { … } from 'lib/campaign.js'\`).
  \`write_library_module\` a \`dryRun\` par défaut.
- \`update_link_type\` — libellés, \`defaultVisible\`, \`sourceRefs\` / \`targetRefs\` d'un type de lien
  existant (refusé si des liens existants n'y seraient plus acceptés : \`LINK_TYPE_IN_USE\`).
- \`add_component\` / \`add_object_type\` / \`add_field\` / \`add_status\` / \`add_link_type\` —
  modification ciblée du modèle de données (\`.polenta/schema.yaml\`), avec vérification
  des invariants (nom déjà pris, \`prefix\` unique sur tout le projet, nœud
  \`readonly: true\`) avant toute écriture. \`add_object_type\` crée aussi le type version et
  le type validation (un de chaque, sur \`root\`, statuts et décisions par défaut de l'application
  si absents). \`add_field\` avec \`list: "entryFields"\` déclare les
  champs d'entrée du type validation.
- \`update_object_type\` (libellé, couleur, \`displayIdField\`, \`trackStatusHistory\`),
  \`update_status\` / \`remove_status\` / \`reorder_statuses\` (statuts d'un type existant),
  \`add_decision\` / \`update_decision\` / \`remove_decision\` (décisions du type validation) —
  modification d'un type existant. Renommer un statut (\`update_status\` avec \`to\`) ou le retirer
  avec \`replaceWith\` migre les objets du type (statut, historique, copies de campagne) ; essayer
  d'abord avec \`dryRun: true\`. Une décision portée par une entrée de validation ne se renomme pas
  et ne se retire pas.
- Schéma d'un composant en repo séparé : ces outils de schéma prennent \`component\` (nom de
  montage, cf. \`workspaceComponents\` de \`get_schema\`) et modifient alors le
  \`.polenta/schema.yaml\` de ce composant, \`nodeName\` désignant un nœud de son schéma
  (\`root\` : le composant lui-même). \`nodeName\` égal au nom de montage revient au même.
  Composant épinglé ou en lecture seule : \`NODE_READONLY\`. Ne pas éditer son schéma à la main.

Comme le reste de ${name}, le serveur MCP n'effectue **jamais de commit/push
automatique** — les fichiers créés/modifiés restent en attente, l'utilisateur les
committe/publie explicitement ensuite depuis l'app.

**Si votre client ne supporte pas MCP** (ou si \`.mcp.json\` est absent) : la lecture/
écriture directe des fichiers YAML documentée ci-dessus reste le repli — appliquez
alors vous-même les règles de ce fichier (format, ID jamais réutilisé, \`prefix\` unique,
etc.). Avec MCP, ne modifiez pas à la main un objet existant ni \`parameters/parameters.yaml\` :
passez par \`update_*\` et \`set_parameters\`.

## Invariants à respecter

- \`.polenta/trees/<nœud>/<type>.yaml\` (ordre d'affichage des objets) est **maintenu par
  ${name}** — ne jamais l'éditer à la main (avec MCP : outils de rangement ci-dessus). De
  même pour \`.polenta/views/<nœud>/<type>.yaml\` (vues enregistrées d'équipe).
- Un ID n'est **jamais réutilisé**, même si l'objet passe en statut terminal/obsolète. Il
  n'y a pas de compteur : le prochain numéro d'un préfixe est le plus grand numéro trouvé
  dans les fichiers **et** dans \`.polenta/tombstones/\` (un fichier vide par ID supprimé),
  plus un. Ne jamais supprimer une pierre tombale, ni supprimer à la main le fichier d'un
  objet (${name} pose la pierre tombale à la suppression).
- Une exigence ou un test marqué \`needsRevalidation: true\` signale un impact à vérifier
  (un élément lié a quitté l'approbation) — ne pas lever ce flag sans analyse d'impact. Il
  se lève depuis la vue Analyse d'impact (bouton « Lever le flag »), jamais à la main dans le YAML.
- Le champ \`history\` d'un objet (exigence, test, campagne) est l'historique daté des champs
  suivis — le statut par défaut (\`trackStatusHistory\` du type), et les champs
  \`trackHistory: true\` du schéma : une liste par champ, entrées \`{ value, at, by, source }\`.
  Il est alimenté par ${name} à chaque écriture : **ne jamais l'écrire ni le corriger à la main**.
  Modifier la valeur d'un champ suivi hors de l'application crée un écart, comblé à la prochaine
  écriture par l'application (entrée datée du dernier commit).
- Le \`prefix\` de chaque type d'objet est unique sur l'ensemble du projet.
- \`displayIdField\` (optionnel) d'un type d'objet : \`title\` ou nom d'un champ \`text\` /
  \`number\` / \`enum\` du type, affiché à la place de l'ID dans les liens de l'interface. Les
  liens (\`links.yaml\`) et les fichiers utilisent toujours l'ID.

## System engineering assisté par IA — les 4 usages visés

### 1. Review d'exigence
Vérifier : statut cohérent avec l'avancement réel, énoncé conforme au \`validator\` du
champ (si défini), au moins un critère d'acceptance mesurable, cohérence avec les
exigences liées (pas de contradiction), lien vers au moins un test si le statut a
\`isApproval: true\`.

### 2. Review de test
Vérifier : le test couvre bien l'exigence qu'il référence, les étapes/critères de
passage sont mesurables, le résultat de la dernière exécution (\`TestRun\`) est à jour.

### 3. Construction d'indicateurs (requêtes / dashboards)
Les dashboards de ${name} reposent sur un moteur de requête **SQL en lecture seule**
exécuté sur trois tables reconstruites en mémoire depuis les fichiers : \`requirements\`,
\`tests\`, \`links\` — une ligne par objet, les champs de \`fields{}\` sont directement
accessibles comme colonnes. Une colonne dérivée \`coverageStatus\` existe déjà sur
\`requirements\` (voir §4). Écrire une requête SQL standard sur ces tables pour
construire un indicateur, puis l'enregistrer et l'afficher via les tools MCP
(\`create_query\` puis \`add_widget\`) si votre client les supporte.

### 4. Vérification des liens (traçabilité)
La couverture d'une exigence se calcule depuis ses liens vers des tests approuvés et
les résultats de leurs exécutions :

| Statut | Condition |
|---|---|
| \`not_covered\` | aucun test approuvé lié |
| \`covered\` | test(s) approuvé(s) lié(s), mais aucune exécution PASS |
| \`validated\` | au moins une exécution PASS sur un test lié |
| \`failing\` | dernière exécution = FAIL ou BLOCKED |
| \`needs_revalidation\` | l'exigence ou un test lié porte \`needsRevalidation: true\` |

Priorité en cas de plusieurs statuts applicables : \`needs_revalidation\` > \`failing\`
> \`covered\` > \`validated\` > \`not_covered\`.

## Aucune dépendance à un outil IA particulier

Ce fichier ne contient aucune instruction propre à un agent donné — l'utilisateur de
ce projet peut travailler avec l'IA de son choix (Claude Code, Cursor, Codex,
Copilot, Gemini CLI, ou tout autre outil qui lit \`AGENTS.md\`).
`
}
