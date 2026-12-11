import type {
  AdoptRepoRequest, ReadmeState, ReadmeSyncOutcome, RepoAccessLevel, RepoSettings, RepoVisibility, CreateRepoRequest, CreateRepoResult, RepoInspection, ForgeOwners, ForgeTeam, ForgeMemberSuggestion, DesignateOutcome, IntegrationState, ForgeAccount, ForgeDetection, ForgeMember, ForgeRepo, ForgeRepoAccess, MachineConfig,
  FieldRename, FieldRenameResult, TypeRenameDto, TypeRenamePlan, TypeRenameResult, SchemaDeletePlan, SchemaDeleteResult, SchemaDeleteTarget, HistoryBackfillResult, ObjectHistory, ObjectCommit, ObjectCommitKind, ValueRename, ValueRenamePreview, PasswordLoginResult, TeamConfigStatus, TeamProjectEntry, GraphParamValue, WidgetParamValues, QueryParameterDef, QueryColumnDef,
  ObjectTypeDefinition, ExecutionHistory, ExecutionHistoryTarget, RunRef,
  SavedView, SavedViewRef, SavedViewScope, SavedViewsList,
  CreateVersionDto, ProductVersion, UpdateVersionDto, VersionBacklogItem, VersionComponentNode, VersionPage,
  VersionReleasePreview, VersionSummary, VersionAnalysis, VersionTestsToRun, ImpactAnalysisStatus, VersionRequirementsPage,
} from '@polenta/types'
import type { Issue, RequirementReflectionsList, TransitionCheck, Validation, ValidationPage, ValidationVersionItem,
  MergeFileDetail,
  MergeFileDraft,
  MergeFinalizeResult,
  MergeKeepBothResult,
  MergeOrigin,
  MergeSessionInfo, DiffSaveResult,
  MergeValidation,
  ClearRevalidationResult,
  FlaggedElement,
  Parameter,
  ParamResolutionPreview,
  CampaignEntryRequirements,
  ReqInstanceSelection,
  CarriedEntrySelection,
  ParameterDeleteResult,
  ParameterUsage,
  ParameterWriteResult,
  RepoParameters,
  ProjectRecent,
  ProjectInfo,
  Requirement,
  ObjectLink,
  WorkspaceObject,
  WorkspaceLink,
  WorkspaceLinkType,
  TestCase,
  TestRun,
  TraceabilityMatrix,
  LegacyImpactAck,
  TestPlanDraft,
  MatrixExportRow,
  RevalidationItem,
  Review,
  ReviewStatus,
  ProjectSchema,
  TestCampaign,
  TestRunResult,
  CreateCampaignDto,
  UpdateCampaignDto,
  TypeTree,
  PolentaRepoManifest,
  WorkspaceOpenResult,
  WorkspaceTree,
  MountOverride,
  ComplianceMatrix,
  CoverageResult,
  // ComplianceCellStatus is exported from @polenta/types but not needed directly in ApiClient
  RowTarget,
  DescribedObject,
  QueryScope,
  QueryScopePreview,
  DashboardSharePreview,
  SavedQuery,
  QueryHistoryEntry,
  Dashboard,
  WidgetSize,
  ScriptRunRequest,
  ScriptRunResult,
  SuiviUpdatesList,
  ScriptClientInfo,
  QueryTemplate,
  WidgetTemplate,
  WidgetCode,
  LocalImpactAnalysis,
  RequirementDiffEntry,
  ExportKind,
  ExportFormat,
  ExportTemplateListResult,
  TemplateImportResult,
  TemplateExportFormat,
  ExportResult,
  ExecutionSheetLocale,
  TestedConfig,
  TestedConfigContext,
  TestedDriftItem,
  ExecutionImportPreview,
  ExecutionImportResult,
  AppSettings,
  UpdateState,
  UpdateInstallPlan,
  ZoomAction,
  TerminalDetectResult,
  TerminalKind,
} from '@polenta/types'
import type {
  CreateRequirementDto, CreateIssueDto, UpdateIssueDto, CreateValidationDto, UpdateValidationDto, ValidationDecisionDto,
  UpdateRequirementDto,
  TransitionRequirementDto,
  CreateTestCaseDto,
  UpdateTestCaseDto,
  ExecuteTestCaseDto,
  MatrixFiltersDto,
  GenerateTestPlanDto,
} from '@polenta/zod-schemas'

/** T135 sprint 3 — drag & drop d'un élément vers un autre nœud du même repo. */
export interface MoveElementDto {
  fromNodeName: string
  toNodeName: string
  typeName: string
}

export interface MoveElementResult {
  schema: ProjectSchema
  /** Requirements/tests whose `objectTypeRef` cascade rewrite failed (best-effort, cf.
   *  `ElementMoveService`) — empty when every matching requirement/test was updated. */
  failed: { kind: 'requirement' | 'test' | 'issue' | 'views'; id: string; error: string }[]
}

export interface CreateReviewDto {
  actionId?: string
  title: string
  description?: string
  reviewers: string[]
  dueDate?: string
  quorum?: number | null
  objects: Array<{
    objectId: string
    objectType: 'requirement' | 'test_case'
    objectVersion: number
  }>
}

export interface RequirementFilters {
  type?: string
  status?: string
  parentId?: string
  tags?: string[]
  search?: string
}

/** GH74 — demande de modèle (id + paramètres du formulaire). */
export interface TemplateInput {
  id: string
  params: Record<string, unknown>
}

export interface CreateSavedQueryDto {
  title: string
  scope: QueryScope
  createdBy: string
  /** Script fourni, ou modèle (le script est alors généré). */
  script?: string
  template?: TemplateInput
  /** GH93 — paramètres choisis à l'affichage (avec `script` seulement : un modèle les génère). */
  parameters?: QueryParameterDef[]
  /** GH70 — colonne calculée de la Vue Système (requête partagée, avec `script` seulement). */
  column?: QueryColumnDef | null
}

export interface UpdateSavedQueryDto {
  title?: string
  /** Code modifié : la référence de modèle est conservée (objet détaché si le code diffère). */
  script?: string
  /** Modèle / paramètres : script régénéré ; `null` retire la référence. */
  template?: TemplateInput | null
  /** GH93 — nouvelle déclaration de paramètres (sans `template`). */
  parameters?: QueryParameterDef[]
  /** GH70 — nouvelle déclaration de colonne (sans `template`) ; `null` la retire. */
  column?: QueryColumnDef | null
}

export interface AddHistoryEntryDto {
  script: string
}

export interface CreateDashboardDto {
  title: string
  scope: QueryScope
  createdBy: string
}

export interface UpdateDashboardDto {
  title?: string
  widgetOrder?: string[]
}

export interface AddWidgetDto {
  title: string
  queryId: string
  size: WidgetSize
  /** GH435 — dimensions en px (bornées par le service) ; absentes : défaut du préréglage. */
  width?: number | null
  height?: number | null
  transform?: string
  spec?: string
  template?: TemplateInput
}

export interface UpdateWidgetDto {
  title?: string
  queryId?: string
  size?: WidgetSize
  /** GH435 — un nombre pose la dimension, `null` la retire (retour au défaut), absent la conserve. */
  width?: number | null
  height?: number | null
  transform?: string | null
  spec?: string
  template?: TemplateInput | null
}

/** GH74 — type d'objet proposé par le formulaire « Liste filtrée ». */
export interface SuiviObjectTypeOption {
  objectTypeRef: string
  component: string
  label: string
  category: 'requirement' | 'test' | 'campaign'
  fields: string[]
}

export interface MissingLinksResult {
  uncoveredRequirements: Requirement[]
  orphanTests: TestCase[]
  revalidationItems: RevalidationItem[]
}

/** GH480 — un fichier de « À publier ». `added`/`removed` : `null` pour un binaire ou un fichier non compté. */
export interface PublishChangeFile {
  path: string
  marker: 'A' | 'M' | 'D'
  added: number | null
  removed: number | null
}

/** GH480 — `base` : point de départ sur l'intégration (sha), `null` s'il n'existe pas. */
export interface PublishChanges {
  base: string | null
  files: PublishChangeFile[]
}

export interface SyncFileStatus {
  path: string
  marker: 'M' | 'A' | 'D'
}

export interface SyncStatus {
  branch: string
  staged: SyncFileStatus[]
  unstaged: SyncFileStatus[]
  ahead: number
  behind: number
}

export interface BranchInfo {
  name: string
  isCurrent: boolean
  type: 'int' | 'dev' | 'other'
  /** GH367 — present only as `origin/<name>` (pushed by someone else, never checked out here).
   *  Checking it out goes through `origin/<name>`, which creates the local tracking branch (GH138). */
  remoteOnly?: boolean
}

export interface BaselineComponentRecord {
  name: string
  tag: string
}

export interface BaselineRecord {
  tag: string
  createdAt: string
  message: string
  components: BaselineComponentRecord[]
}

export interface BaselineComponentRef {
  name: string
  repoPath: string
}

export interface CreateBaselineComponentDto {
  name: string
  tag: string
  createTag: boolean
}

export interface CreateBaselineDto {
  tag: string
  message?: string
  components: CreateBaselineComponentDto[]
}

export interface GitRef {
  name: string
  sha: string
  type: 'branch' | 'remote-branch' | 'tag' | 'commit'
  short?: string
  message?: string
}

export interface GraphCommit {
  sha: string
  short: string
  message: string
  author: string
  date: string
  refs: string[]
  isCurrent: boolean
  parents: string[]
}

export interface CommitEntry {
  sha: string
  message: string
  author: string
  date: string
}

/**
 * GH178 — contenu des deux côtés d'un diff de fichier. `oldRef` / `newRef` : SHA effectivement lus
 * (`null` = working tree), pour relire à la même version les fichiers référencés (diagrammes,
 * images, schéma). `*Missing` : fichier absent de ce côté (`*Content` vaut alors `''`).
 */
export interface FileDiffContents {
  oldContent: string
  newContent: string
  oldRef?: string | null
  newRef?: string | null
  oldMissing?: boolean
  newMissing?: boolean
}

/** GH46 — résultat de `drawio.openForEdit` : XML complet du fichier et empreinte SHA-256 des octets lus. */
export type DrawioEditOpenResult = { status: 'ok'; xml: string; baseHash: string } | { status: 'error'; message: string }

/** GH46 — résultat de `drawio.saveEdit` : `conflict` si le fichier a changé depuis `baseHash`. */
export type DrawioEditSaveResult =
  | { status: 'ok'; baseHash: string }
  | { status: 'conflict' }
  | { status: 'refused'; message: string }

export interface DrawioPage {
  id: string
  name: string
  /** mxGraphModel XML décompressé, prêt à parser côté renderer (DOMParser). */
  xml: string
}

// MergeResult mirrors the wire shape serialized by SyncService.merge() over IPC.
// Success branch: { success: true, sha: string }
// Conflict branch: { success: false, conflicts: YamlConflict[] } — but only filePath
// is surfaced here; the renderer has no use for the full YAML diff objects.
export type MergeResult =
  | { success: true; sha: string }
  // GH37: `leftRef` (mes modifications) / `rightRef` (destination) of the conflicting merge, to
  // open the merge editor on it.
  | { success: false; conflicts: string[]; leftRef?: string; rightRef?: string }

// T154 — SyncService.ensureIntegrationUpToDate()'s outcome.
export type IntegrationSyncResult = 'up-to-date' | 'fast-forwarded' | 'diverged' | 'no-remote-branch'

// GH138 — mirrors SyncService's CheckoutBranchResult.
export interface CheckoutBranchResult {
  branch: string
  remote?: 'created' | 'up-to-date' | 'behind' | 'ahead' | 'diverged'
  remoteRef?: string
}

// GH336 — mirrors RepoConformityService's ConformityItem / ConformityResult.
export interface ConformityItem {
  id: 'gitattributes' | 'gitignore' | 'tracked-local' | 'agent-files' | 'dashboards-seed' | 'audit-dates'
  files: string[]
}
export interface ConformityResult {
  sha: string | null
  pushed: boolean
  pushError?: string
}

// GH39 — mirrors SyncService's IntegrationRemoteState / ResyncOutcome.
export type IntegrationRemoteStateKind = 'no-remote' | 'up-to-date' | 'behind' | 'ahead' | 'diverged'
export interface IntegrationRemoteState {
  state: IntegrationRemoteStateKind
  ahead: number
  behind: number
  offline?: true
  /** GH45 — accès au serveur révoqué : plus aucun appel réseau jusqu'à la reconnexion. */
  accessRevoked?: true
  /** GH45 — serveur concerné, scheme + hôte + port (avec `accessRevoked`). */
  revokedServer?: string
}
export type ResyncOutcome =
  | { outcome: 'up-to-date' | 'fast-forwarded' | 'pushed' | 'merged' }
  | { outcome: 'set-aside'; branch: string }
// GH173 — mirrors SyncService's AutoBranchOutcome.
export type AutoBranchOutcome =
  | { action: 'none' }
  | { action: 'switched' | 'returned'; branch: string }

// GH414 — mirrors SyncService's RefreshState / RefreshOutcome.
export interface RefreshState {
  branch: string
  integration: string
  onIntegration: boolean
  /** Integration commits absent from the current branch (as of the last fetch). */
  behind: number
  dirty: boolean
  integrationState: IntegrationRemoteStateKind
}
export type RefreshOutcome =
  | { outcome: 'offline' }
  | { outcome: 'access-revoked' }
  | { outcome: 'integration-updated' }
  | { outcome: 'up-to-date' }
  | { outcome: 'merged'; sha: string; pulled: number; wip?: string }
  | { outcome: 'conflicts'; conflicts: string[]; wip?: string; leftRef: string; rightRef: string }

export interface DeviceFlowSession {
  deviceCode: string
  userCode: string
  verificationUri: string
  expiresIn: number
  interval: number
}

export type DeviceFlowPollResult =
  | { status: 'pending' }
  | { status: 'slow_down'; interval: number }
  | { status: 'success'; identity: { login: string; name: string; email: string } }
  | { status: 'expired' }
  | { status: 'denied' }
  | { status: 'error'; message: string }

/** Préférences de visibilité de la Vue Système, par (type d'élément, utilisateur), dans `.{user}.pref`. */
export interface FieldVisibilityPref {
  excel: string[]
  word: string[]
  edit: string[]
  /** T162 — titres de dossiers affichés dans la vue Tableau. Absent ⇒ true (affichés). */
  showFoldersExcel?: boolean
  /** T162 — titres de dossiers affichés dans la vue Document. Absent ⇒ true (affichés). */
  showFoldersWord?: boolean
  /** GH24 — ids des dossiers repliés dans la vue Tableau. Absent ⇒ aucun. */
  collapsedFoldersExcel?: string[]
  /** GH24 — ids des dossiers repliés dans la vue Document. Absent ⇒ aucun. */
  collapsedFoldersWord?: string[]
  /** GH24 — nombre de colonnes figées (depuis la gauche) de la vue Tableau. Absent ⇒ 0. */
  freezeColCountExcel?: number
  /** GH288 — largeurs (px) choisies à la souris dans la vue Tableau, par colonne. Absent ⇒ largeurs auto. */
  colWidthsExcel?: Record<string, number>
  /** GH176 — colonnes du sélecteur de tests d'une campagne. Absent ⇒ celles de la vue Tableau. */
  picker?: string[]
  /** GH197 — colonnes de la grille d'historique des exécutions. Absent ⇒ défaut (verdict, date…). */
  executions?: string[]
  /** GH389 — largeurs (px) et colonnes figées de la grille d'historique des exécutions. */
  colWidthsExecutions?: Record<string, number>
  freezeColCountExecutions?: number
  /** GH400 — vue Exécutions (type de test affiché) : colonnes, largeurs et gel du Tableau. */
  runExcel?: string[]
  colWidthsRunExcel?: Record<string, number>
  freezeColCountRunExcel?: number
  /** GH400 — vue Exécutions : champs des fiches du Document (`steps` : tableau des étapes). */
  runWord?: string[]
  /** GH400 — champs de la popup d'aperçu d'une exécution d'un test du type (#399). Absent ⇒ aucun. */
  runPopup?: string[]
  /** GH389 — grille sans type (`prefKey` = `grid::<gridId>`) : colonnes visibles ordonnées, largeurs, gel. */
  columns?: string[]
  colWidthsColumns?: Record<string, number>
  freezeColCountColumns?: number
  /** GH176 — titres de dossiers affichés dans le sélecteur de tests. Absent ⇒ ceux de la vue Tableau. */
  showFoldersPicker?: boolean
  /** GH229 — champs de la popup d'aperçu (survol d'un lien vers un objet du type). Absent ⇒ aucun. */
  popup?: string[]
  /** GH203 — vue enregistrée active ; ses réglages ont été copiés dans les clés ci-dessus. */
  activeView?: SavedViewRef
  /** GH203 — vues personnelles du type, écrites par `api.views` seulement. */
  savedViews?: SavedView[]
}

/** GH176 — écriture partielle de `FieldVisibilityPref` : une clé absente est conservée telle quelle,
 *  une clé à `null` est supprimée. */
export type FieldVisibilityPatch = { [K in keyof FieldVisibilityPref]?: FieldVisibilityPref[K] | null }

/** GH44 — un projet de « Mes projets » (espace serveur de l'utilisateur, version web). */
export interface WebWorkspaceEntry {
  name: string
  workspaceDir: string
}

export type WebDeleteWorkspaceResult =
  | { status: 'deleted' }
  | { status: 'unpublished'; repos: string[] }

export interface ApiClient {
  /**
   * GH44 — channels propres au serveur web (`window.polenta.platform === 'web'`) ; n'existent pas
   * sur le desktop.
   */
  web: {
    workspacesRoot(): Promise<string>
    listWorkspaces(): Promise<WebWorkspaceEntry[]>
    /** Dossier neuf et vide sous « Mes projets » : remplace le choix d'un dossier de destination. */
    newWorkspaceDir(nameHint: string): Promise<string>
    deleteWorkspace(workspaceDir: string, force?: boolean): Promise<WebDeleteWorkspaceResult>
  }
  app: {
    setTitle(title: string): Promise<void>
    getVersion(): Promise<string>
    /** GH26 — préférences de l'application (userData), pas du projet. */
    getSettings(): Promise<AppSettings>
    setSettings(patch: Partial<AppSettings>): Promise<AppSettings>
    /** GH26 — ouvre une page de release GitHub dans le navigateur système. */
    openReleasePage(url: string): Promise<void>
    /** GH195 — ouvre la valeur d'un champ `link` (desktop seulement) : schéma revalidé, confirmation
     *  hors http(s). `false` si refusé, annulé ou en échec. */
    openLink(url: string): Promise<boolean>
    /** GH45 — configuration machine (DSI sur le desktop, exploitant sur le web). */
    getMachineConfig(): Promise<MachineConfig>
    /** GH45 S2b — configuration par équipe (cache, sans réseau). */
    getTeamConfig(): Promise<TeamConfigStatus>
    /** GH45 S2b — relit la configuration sur la forge du compte courant. */
    refreshTeamConfig(): Promise<TeamConfigStatus>
    /** GH45 S2b — projets proposés, accessibles à l'utilisateur. */
    teamProjects(): Promise<TeamProjectEntry[]>
    /** GH45 S2b — desktop : lien d'invitation reçu avant que l'interface ne soit prête. */
    takePendingInvite(): Promise<{ server: string; login?: string } | null>
    /** GH237 — desktop : zoom de l'interface, retourne le nouveau facteur ; tout changement (molette
     *  comprise) est aussi diffusé par 'app:zoom-changed' (window.polenta.on). */
    zoom(action: ZoomAction): Promise<number>
    /** GH342 — ouvre une nouvelle fenêtre sur une page de l'application (`pathname?search`) ;
     *  web : nouvel onglet du navigateur. */
    openWindow(route: string): Promise<void>
    /** GH342 — état de la fenêtre remonté au main : page de l'onglet actif (restauration au
     *  lancement), onglets non sauvegardés (garde de fermeture ; web : `beforeunload`). */
    setWindowState(patch: { route?: string; dirty?: boolean }): Promise<void>
    /** GH342 — desktop : réponse à 'app:close-requested' (accusé de réception, fermer, annuler) et à
     *  'app:flush-requested' (saisies enregistrées avant la sortie de l'application). */
    closeWindow(action: 'ack' | 'close' | 'cancel' | 'flushed'): Promise<void>
    /** GH342 — pull automatique une fois par projet : cette fenêtre le fait-elle (desktop : la plus
     *  ancienne ouverte sur le projet ; web : toujours) ? */
    isAutoPullOwner(): Promise<boolean>
    /** GH343 — une autre fenêtre affiche-t-elle ce projet (desktop) ? Web : toujours faux. */
    projectShownElsewhere(projectId: string): Promise<boolean>
    /** GH343 — desktop : glisser un onglet hors de la fenêtre / vers une autre fenêtre. Le contenu
     *  (`TabDragPayload`, `apps/desktop/src/shared/tab-drag.ts`) passe par le main ; seul l'id voyage
     *  dans le glisser HTML5. Fin du geste : `app:tab-moved` (id) à la source quand l'onglet est pris. */
    startTabDrag(id: string, payload: unknown): Promise<void>
    tabDragReady(id: string): Promise<void>
    tabDragInfo(): Promise<{ accept: boolean; sameWindow: boolean } | null>
    takeTabDrag(id: string): Promise<unknown>
    endTabDrag(id: string, dropped: boolean): Promise<void>
  }
  /** GH26 — mise à jour automatique ; les changements d'état arrivent par l'événement
   *  'update:state-changed' (window.polenta.on). */
  update: {
    getState(): Promise<UpdateState>
    /** GH302 — téléchargement manuel (préférence décochée) ou nouvel essai après une erreur. */
    download(): Promise<void>
    /** GH302 — ce que l'installation va fermer, pour la confirmation. */
    prepareInstall(): Promise<UpdateInstallPlan>
    install(): Promise<void>
  }
  /** GH238 — pseudo-terminal de la vue Version (desktop seulement) ; sortie et fin poussées par
   *  'terminal:data' (id, chunk) et 'terminal:exit' (id, exitCode) (window.polenta.on). */
  terminal: {
    detect(): Promise<TerminalDetectResult>
    start(kind: TerminalKind, cwd: string, cols: number, rows: number): Promise<{ id: string; name: string }>
    write(id: string, data: string): Promise<void>
    /** Tape `cd '<repoPath>'` + Entrée (chemin au format du shell). */
    cd(id: string, repoPath: string): Promise<void>
    resize(id: string, cols: number, rows: number): Promise<void>
    kill(id: string): Promise<void>
  }
  schema: {
    get(repoPath: string): Promise<ProjectSchema>
    /** GH178 — `.polenta/schema.yaml` du repo lu à une ref git (lecture seule), `null` s'il n'y existe pas. */
    getAt(repoPath: string, ref: string): Promise<ProjectSchema | null>
    save(repoPath: string, schema: ProjectSchema): Promise<void>
    moveElement(repoPath: string, dto: MoveElementDto): Promise<MoveElementResult>
    /** GH77 — migre valeur et historique des champs renommés sur les objets du type (après `save`). */
    renameFields(repoPath: string, objectTypeRef: string, renames: FieldRename[]): Promise<FieldRenameResult>
    /** GH82 — aperçu sans écriture : objets du type portant l'ancienne / la nouvelle valeur. */
    previewValueRenames(repoPath: string, objectTypeRef: string, renames: ValueRename[]): Promise<ValueRenamePreview[]>
    /** GH82 — migre statuts / valeurs d'enum renommés (objets, historique, copies de campagne). */
    renameValues(repoPath: string, objectTypeRef: string, renames: ValueRename[]): Promise<FieldRenameResult>
    /** GH100 — aperçu sans écriture du renommage d'un type (nom / préfixe). */
    previewTypeRename(repoPath: string, workspaceDir: string, dto: TypeRenameDto): Promise<TypeRenamePlan>
    /** GH100 — après l'enregistrement du schéma : migre les objets du type et leurs références. */
    renameType(repoPath: string, workspaceDir: string, dto: TypeRenameDto): Promise<TypeRenameResult>
    /** GH104 — aperçu sans écriture de la suppression en cascade d'un composant local ou d'un type. */
    previewDelete(repoPath: string, workspaceDir: string, target: SchemaDeleteTarget): Promise<SchemaDeletePlan>
    /** GH104 — supprime objets, liens, arbres et refs de liens, puis le nœud / type du schéma. */
    delete(repoPath: string, workspaceDir: string, target: SchemaDeleteTarget): Promise<SchemaDeleteResult>
    /** Drops the main-process in-memory cache for `repoPath` so the next `get()` re-reads schema.yaml from disk. */
    invalidate(repoPath: string): Promise<void>
  }
  tree: {
    get(repoPath: string, nodeId: string, typeId: string): Promise<TypeTree>
    save(repoPath: string, tree: TypeTree): Promise<void>
    generateId(): Promise<string>
    /**
     * GH361 — bail du verrou long d'un rangement affiché en édition : tant qu'il est tenu (et
     * renouvelé toutes les 10 s), le serveur MCP n'écrit pas ce rangement. Rend la main une fois
     * l'éventuelle écriture MCP en cours terminée ; relire l'arbre ensuite.
     */
    lock(repoPath: string, nodeId: string, typeId: string): Promise<string>
    /** `false` : bail expiré (purgé), en reprendre un. */
    renewLock(leaseId: string): Promise<boolean>
    unlock(leaseId: string): Promise<void>
  }
  /** GH45 S4 — forges Forgejo/Gitea du compte : repos, organisations, droits, membres. */
  forge: {
    /** Comptes Forgejo/Gitea connectés, compte par défaut en tête. */
    accounts(): Promise<ForgeAccount[]>
    listRepos(accountKey: string): Promise<ForgeRepo[]>
    /** Droits sur le repo `origin` ; null hors ligne, hors Forgejo ou sans compte. */
    repoAccess(repoPath: string): Promise<ForgeRepoAccess | null>
    /** Membres de l'organisation propriétaire du repo ; null dans les cas sans objet. */
    orgMembers(repoPath: string): Promise<ForgeMember[] | null>
    /** GH107 — comptes GitHub et Forgejo connectés (assistant « Ajouter un repo »). */
    repoAccounts(): Promise<ForgeAccount[]>
    /** GH107 — le compte, puis les organisations où créer un repo. */
    owners(accountKey: string): Promise<ForgeOwners>
    /** GH107 — nom libre chez ce propriétaire. */
    nameAvailable(accountKey: string, owner: string, name: string): Promise<boolean>
    /** GH107 — équipes d'une organisation (widget Membres). */
    orgTeams(accountKey: string, org: string): Promise<ForgeTeam[]>
    /** GH368 — membres des organisations du compte (complétion du login) ; `[]` en cas d'échec. */
    memberSuggestions(accountKey: string): Promise<ForgeMemberSuggestion[]>
    /** GH107 — crée le repo : distant, local sur `int-x`, push, branche par défaut, membres, ouverture. */
    createRepo(req: CreateRepoRequest): Promise<CreateRepoResult>
    /** GH107 — ce que contient un repo existant, sans rien écrire. */
    inspectRepo(accountKey: string, owner: string, name: string): Promise<RepoInspection>
    /** GH107 — complète un repo existant (seul ce qui manque), puis l'ouvre ou rend son URL. */
    adoptRepo(req: AdoptRepoRequest): Promise<CreateRepoResult>
    /** GH108 — sans réseau : `origin` sur une forge d'un compte connecté. */
    repoSettingsAvailable(repoPath: string): Promise<boolean>
    /** GH108 — fenêtre « Paramètres du repo » ; null : sans objet. */
    repoSettings(repoPath: string): Promise<RepoSettings | null>
    updateRepoSettings(repoPath: string, patch: { description?: string; visibility?: RepoVisibility }): Promise<void>
    setCollaborator(repoPath: string, login: string, level: RepoAccessLevel): Promise<'added' | 'invited'>
    removeCollaborator(repoPath: string, login: string): Promise<void>
    setRepoTeam(repoPath: string, team: string, level?: RepoAccessLevel): Promise<void>
    removeRepoTeam(repoPath: string, team: string): Promise<void>
    cancelInvitation(repoPath: string, id: number): Promise<void>
    /** GH108 — forme du README de l'intégration. */
    readmeState(repoPath: string): Promise<ReadmeState>
    /** GH108 — reporte la description dans le README (commit sur l'intégration). */
    syncReadme(repoPath: string, description: string): Promise<ReadmeSyncOutcome>
  }
  workspace: {
    listRecents(): Promise<ProjectRecent[]>
    markRecent(workspaceDir: string): Promise<void>
    getLastOpened(): Promise<ProjectRecent | null>
    /** GH343 — avec `workspaceDir` : n'efface le dernier projet ouvert que s'il désigne ce projet. */
    clearLastOpened(workspaceDir?: string): Promise<void>
    resolve(workspaceDir: string): Promise<ProjectInfo>
    openProject(dir: string): Promise<WorkspaceOpenResult>
    createNew(containerDir: string, name: string): Promise<WorkspaceOpenResult>
    createFromClone(containerDir: string, remoteUrl: string): Promise<WorkspaceOpenResult>
    /** GH45 S2b — projet récent dont l'origin est `remoteUrl`, null sinon. */
    findByRemote(remoteUrl: string): Promise<ProjectRecent | null>
    // GH27 — true if the folder is missing or has no entries
    isEmptyDir(dir: string): Promise<boolean>
    // T69: flat workspace
    detect(dir: string): Promise<'workspace' | 'repo' | 'unknown'>
    init(workspaceDir: string, rootRepoPath: string): Promise<void>
    open(workspaceDir: string): Promise<WorkspaceOpenResult>
    // T69 Sprint 2
    getTree(workspaceDir: string): Promise<WorkspaceTree | null>
    rebuildTree(workspaceDir: string): Promise<WorkspaceOpenResult>
    setMountOverride(workspaceDir: string, override: MountOverride): Promise<void>
    // T74
    removeRepoDir(repoPath: string): Promise<void>
    // T74 sprint 2
    renameRepoDir(workspaceDir: string, oldMountName: string, newMountName: string): Promise<void>
  }
  polentaRepo: {
    get(repoPath: string): Promise<PolentaRepoManifest | null>
    save(repoPath: string, manifest: PolentaRepoManifest): Promise<void>
  }
  auth: {
    saveToken(remote: string, token: string): Promise<void>
    getToken(remote: string): Promise<string | null>
    deleteToken(remote: string): Promise<void>
    resolveIdentity(remote: string): Promise<{ login: string; name: string; email: string }>
    /** GH29 — login owning `.{username}.pref` for this repo (`local` if no account connected). */
    projectUsername(repoPath: string): Promise<string>
    hasAnyAccount(): Promise<boolean>
    setup(remote: string, pat: string): Promise<{ login: string; name: string; email: string }>
    startDeviceFlow(remote: string): Promise<DeviceFlowSession>
    pollDeviceFlow(remote: string, deviceCode: string): Promise<DeviceFlowPollResult>
    /** GH51 — desktop : connexion par le navigateur vers la forge Forgejo `defaultServer` (client public).
     *  Se résout au retour de la forge ; rejette avec un message fixe (annulation, délai, refus…). */
    ssoLogin(remote: string): Promise<ForgeAccount>
    /** GH51 — desktop : interrompt la connexion par le navigateur en cours. */
    ssoCancel(): Promise<void>
    /** GH45 — type de forge d'un serveur (écran de connexion). */
    detectForge(serverUrl: string): Promise<ForgeDetection>
    /** GH45 — connexion identifiant + mot de passe (+ 2FA) : la forge crée un jeton, seul conservé. */
    loginWithPassword(serverUrl: string, login: string, password: string, otp?: string): Promise<PasswordLoginResult>
    /** GH45 — compte courant, sans réseau ; null si aucun compte connecté. */
    currentAccount(remoteUrl?: string): Promise<ForgeAccount | null>
    /** GH45 — desktop : déconnexion du compte courant (jetons locaux supprimés) ; GH343 : ou du
     *  compte désigné par sa clé `<hôte>:<login>`. */
    logout(key?: string): Promise<void>
    /** GH45 — desktop : ouvre la page de changement de mot de passe annoncée par la forge à la dernière connexion. */
    openPasswordChange(): Promise<void>
  }
  dialog: {
    pickFolder(title?: string): Promise<string | null>
    pickImageFile(): Promise<{ mimeType: string; base64: string } | null>
  }
  /** GH197 — historique des exécutions d'un test ou d'une exigence. */
  executions: {
    history(repoPath: string, target: ExecutionHistoryTarget, workspaceDir?: string): Promise<ExecutionHistory>
    /** GH399 — ID des exécutions du repo (index des liens). */
    runIds(repoPath: string): Promise<RunRef[]>
  }
  drawio: {
    /**
     * Sélection d'un fichier .drawio via dialogue natif. `status: 'ok'` donne un
     * chemin RELATIF à repoPath. Si le fichier choisi est hors du repo, il est
     * copié dans `diagrams/` (nom dédupliqué si collision) — `copied: true`.
     */
    pickFile(repoPath: string): Promise<
      | { status: 'ok'; path: string; copied: boolean }
      | { status: 'canceled' }
      | { status: 'error'; message: string }
    >
    /** Pages décompressées (XML mxGraphModel prêt à parser), ou null si le fichier n'existe pas / n'est pas un .drawio valide.
     *  `ref` (GH178) : lu à ce commit / cette ref git ; absent ou `null` = working tree. */
    read(repoPath: string, relativePath: string, ref?: string | null): Promise<DrawioPage[] | null>
    /** Ouvre le fichier dans l'application associée du poste (best effort, aucune erreur si absente). */
    openExternal(repoPath: string, relativePath: string): Promise<void>
    /** GH46 (web) — XML d'un diagramme du repo pour l'éditeur embarqué, et son empreinte SHA-256. */
    openForEdit(repoPath: string, relativePath: string): Promise<DrawioEditOpenResult>
    /** GH46 (web) — enregistre le XML si le fichier n'a pas changé depuis `baseHash` (sinon `conflict`). */
    saveEdit(repoPath: string, relativePath: string, xml: string, baseHash: string): Promise<DrawioEditSaveResult>
  }
  image: {
    /**
     * Sélection d'un fichier image via dialogue natif. `status: 'ok'` donne un
     * chemin RELATIF à repoPath. Si le fichier choisi est hors du repo, il est
     * copié dans `images/` (nom dédupliqué si collision) — `copied: true`.
     * Mirroir de `drawio.pickFile` (T76).
     */
    pickFile(repoPath: string): Promise<
      | { status: 'ok'; path: string; copied: boolean }
      | { status: 'canceled' }
      | { status: 'error'; message: string }
    >
    /** Octets du fichier référencé (base64), ou null si introuvable. Jamais stocké — sert uniquement à construire un data URI de rendu en mémoire. */
    read(repoPath: string, relativePath: string, ref?: string | null): Promise<{ mimeType: string; base64: string } | null>
    /** Écrit les octets d'une image collée (presse-papiers, pas de fichier source) dans `images/` sous un nom généré, dédupliqué si collision. */
    writePaste(repoPath: string, mimeType: string, base64: string): Promise<
      | { status: 'ok'; path: string }
      | { status: 'error'; message: string }
    >
  }
  /** GH336 — mise en conformité d'un repo : `check` sans écrire ; `apply` écrit, commite ces seuls fichiers et pousse.
   *  `apply` lève `conformity-dirty`, `conformity-off-integration:<branche>` ou `conformity-diverged`. */
  conformity: {
    check(repoPath: string, root: boolean): Promise<ConformityItem[]>
    apply(repoPath: string, root: boolean): Promise<ConformityResult>
  }
  sync: {
    status(repoPath: string): Promise<SyncStatus>
    commit(repoPath: string, message: string): Promise<{ sha: string }>
    push(repoPath: string): Promise<void>
    pull(repoPath: string): Promise<MergeResult>
    fetch(repoPath: string, urlFallback: string, remote?: string): Promise<void>
    fastForwardBranch(repoPath: string, branchName: string, remote?: string): Promise<IntegrationSyncResult>
    pullFastForwardOnly(repoPath: string): Promise<void>
    /** GH39: integration branch vs `origin/<branch>` as of the last fetch — local, no network. */
    integrationState(repoPath: string, branch: string): Promise<IntegrationRemoteState>
    /** GH39: simulates merging `origin/<branch>` into `<branch>` — nothing is written. */
    canMergeRemoteIntoIntegration(repoPath: string, branch: string): Promise<{ ok: true } | { ok: false; conflicts: string[] }>
    /** GH39: "Resynchroniser" — throws `integration-dirty` if the checked-out integration has pending changes. */
    resyncIntegration(repoPath: string, branch: string): Promise<ResyncOutcome>
    /** GH39: one auto-pull tick — fetch, fast-forward if clean, push retry if the integration is only ahead. */
    autoSync(repoPath: string, integrationBranch: string): Promise<IntegrationRemoteState>
    /** GH173: local only — moves pending changes on the integration onto `dev-auto`, or goes back
     *  to the integration from an idle `dev-auto` (and deletes it). */
    settleAutoBranch(repoPath: string, integrationBranch: string): Promise<AutoBranchOutcome>
    /** GH414: local only — the « Rafraîchir » button's counter (commits behind, dirty, integration state). */
    refreshState(repoPath: string, integrationBranch: string): Promise<RefreshState>
    /** GH414: « Rafraîchir » — fetch, then merge the integration into the work branch (WIP commit if dirty). */
    refreshBranch(repoPath: string, integrationBranch: string): Promise<RefreshOutcome>
    /** GH414: « Abandonner » after a conflict — undoes the WIP commit, if it is still the branch head. */
    undoRefreshWip(repoPath: string, wip: string): Promise<{ undone: boolean }>
    /** GH39: true when `branch` has no commit absent from `into`. */
    isMergedInto(repoPath: string, branch: string, into: string): Promise<boolean>
    log(repoPath: string, limit?: number): Promise<CommitEntry[]>
    checkoutCommit(repoPath: string, sha: string): Promise<void>
    stage(repoPath: string, filepath: string): Promise<void>
    stageAll(repoPath: string): Promise<void>
    unstage(repoPath: string, filepath: string): Promise<void>
    unstageAll(repoPath: string): Promise<void>
    discard(repoPath: string, filepath: string): Promise<void>
    discardAll(repoPath: string): Promise<void>
    graph(repoPath: string, limit?: number): Promise<GraphCommit[]>
    diff(repoPath: string, filepath: string): Promise<FileDiffContents>
    commitFiles(repoPath: string, sha: string): Promise<SyncFileStatus[]>
    commitDiff(repoPath: string, sha: string, filepath: string): Promise<FileDiffContents>
    branches(repoPath: string): Promise<BranchInfo[]>
    createBranch(repoPath: string, name: string): Promise<void>
    /** GH138 — `origin/<branch>` checks out the local `<branch>` (created if absent), never a detached HEAD. */
    checkoutBranch(repoPath: string, name: string): Promise<CheckoutBranchResult>
    deleteBranch(repoPath: string, name: string): Promise<void>
    tags(repoPath: string): Promise<string[]>
    createTag(repoPath: string, tagName: string, commitSha?: string): Promise<void>
    merge(repoPath: string, fromBranch: string): Promise<MergeResult>
    mergeInto(repoPath: string, fromBranch: string, intoBranch: string): Promise<MergeResult>
    createBranchAt(repoPath: string, name: string, sha: string): Promise<void>
    deleteRemoteBranch(repoPath: string, name: string, remote?: string): Promise<void>
    deleteTag(repoPath: string, tagName: string): Promise<void>
    pushBranch(repoPath: string, branchName: string, remote?: string): Promise<void>
    rebase(repoPath: string, onto: string): Promise<void>
    diffBetween(repoPath: string, sha1: string, sha2: string): Promise<SyncFileStatus[]>
    diffFileBetween(repoPath: string, sha1: string, sha2: string, filepath: string): Promise<FileDiffContents>
    /** GH480 — « À publier » : fichiers du point de départ sur `integrationBranch` jusqu'au répertoire de travail. */
    publishChanges(repoPath: string, integrationBranch: string): Promise<PublishChanges>
    /** GH200 — élément entre sa version de départ (`null` : création) et un commit (`null` : disque). */
    diffElement(repoPath: string, filepath: string, baseSha: string | null, newSha: string | null): Promise<FileDiffContents>
    resolveRefs(repoPath: string): Promise<GitRef[]>
  }
  /** Opérations git bas niveau ne relevant pas du domaine `sync` (T43). */
  /** GH222 — enregistrement depuis la vue de diff d'un fichier du working tree (spec §12). */
  diffEdit: {
    saveWorkingFile(repoPath: string, filepath: string, text: string, baseline: string, workspaceDir?: string): Promise<DiffSaveResult>
  }
  /** GH37 — résolution des conflits de merge dans l'outil (brouillon hors repo, cf. MergeSessionInfo). */
  mergeResolution: {
    open(repoPath: string, leftRef: string, rightRef: string, origin: MergeOrigin): Promise<MergeSessionInfo>
    list(repoPaths?: string[]): Promise<MergeSessionInfo[]>
    get(id: string): Promise<MergeSessionInfo | null>
    getFile(id: string, path: string): Promise<MergeFileDetail>
    saveFile(id: string, path: string, draft: MergeFileDraft): Promise<MergeSessionInfo>
    validate(id: string, path: string, text: string): Promise<MergeValidation>
    keepBoth(id: string, path: string, apply: boolean): Promise<MergeKeepBothResult>
    finalize(id: string): Promise<MergeFinalizeResult>
    abandon(id: string): Promise<void>
  }
  git: {
    /** SHA complet du commit HEAD courant — utilisé pour le nom de fichier par défaut des exports. */
    headSha(repoPath: string): Promise<string>
  }
  baseline: {
    /** components: repos whose tags must also match for a main-repo tag to count as a baseline (cross-repo check, T92) */
    list(repoPath: string, components?: BaselineComponentRef[]): Promise<BaselineRecord[]>
    get(repoPath: string, tag: string, components?: BaselineComponentRef[]): Promise<BaselineRecord | null>
    /** workspaceDir: optional flat-workspace directory — tags all component repos in the workspace tree (T69 Sprint 3) */
    create(repoPath: string, dto: CreateBaselineDto, workspaceDir?: string): Promise<BaselineRecord>
    /** Configured integration branch for this repo (`config/project.yaml`), `'main'` if absent/unreadable. */
    getIntegrationBranch(repoPath: string): Promise<string>
    /** @deprecated GH106 — uncommitted write; use `integration.designate`. */
    setIntegrationBranch(repoPath: string, branch: string): Promise<void>
    /** Deletes the tag on the main repo and on every listed component repo. */
    delete(repoPath: string, tag: string, components?: BaselineComponentRef[]): Promise<void>
  }
  /** GH106 — branche d'intégration explicite (specs/GH106-design.md §2). */
  integration: {
    state(repoPath: string): Promise<IntegrationState>
    /** Checkout si besoin, commit du seul `config/project.yaml`, push, branche par défaut de la forge. */
    designate(repoPath: string, branch: string): Promise<DesignateOutcome>
    /** Crée `int-<suffix>` (position courante, `from.tag` ou `from.commit`) puis la désigne. */
    create(repoPath: string, suffix: string, from?: import('@polenta/types').IntegrationCreateFrom): Promise<DesignateOutcome>
  }
  requirements: {
    list(repoPath: string, filters?: RequirementFilters): Promise<Requirement[]>
    get(repoPath: string, id: string): Promise<Requirement>
    /** workspaceDir: optional flat-workspace directory for cross-repo component resolution (T69 Sprint 3) */
    create(repoPath: string, dto: CreateRequirementDto, workspaceDir?: string): Promise<Requirement>
    /** workspaceDir: optional flat-workspace directory for cross-repo component resolution (T69 Sprint 3) */
    update(repoPath: string, id: string, dto: UpdateRequirementDto, workspaceDir?: string): Promise<Requirement>
    /** workspaceDir: optional flat-workspace directory for cross-repo component resolution (T69 Sprint 3) */
    /** GH163 — `comment` : commentaire de modification (historique du statut). */
    openDraft(repoPath: string, id: string, targetStatus: string, workspaceDir?: string, comment?: string): Promise<Requirement>
    /** workspaceDir: optional flat-workspace directory for cross-repo component resolution (T69 Sprint 3) */
    transition(repoPath: string, id: string, dto: TransitionRequirementDto, workspaceDir?: string): Promise<Requirement>
    // TODO: remove versioning API
    links(repoPath: string, id: string): Promise<ObjectLink[]>
    linksAll(repoPath: string): Promise<ObjectLink[]>
    /** GH105 — avec workspaceDir : lien écrit dans le repo de sa source (validé ; erreur préfixée
     *  par un `LinkWriteErrorCode`, ex. `READONLY_REPO: …`). Sans : repo donné, comme avant. */
    linkCreate(repoPath: string, data: { type: string; sourceId: string; targetId: string }, workspaceDir?: string): Promise<ObjectLink>
    /** GH105 — avec workspaceDir : supprimé dans le repo qui stocke le lien. */
    linkDelete(repoPath: string, linkId: string, workspaceDir?: string): Promise<void>
  }
  /** GH105 — liens inter-repos : agrégation sur les repos du workspace (racine d'abord). */
  links: {
    /** Exigences et tests de tous les repos du workspace. */
    objects(repoPath: string, workspaceDir?: string): Promise<WorkspaceObject[]>
    /** Liens de tous les `links.yaml` du workspace, avec leur repo de stockage. */
    list(repoPath: string, workspaceDir?: string): Promise<WorkspaceLink[]>
    /** Union par nom des types de lien du workspace, et repos déclarant chaque `<nœud>::<type>`. */
    types(repoPath: string, workspaceDir?: string): Promise<{ linkTypes: WorkspaceLinkType[]; declaredBy: Record<string, string[]> }>
  }
  tests: {
    list(repoPath: string): Promise<TestCase[]>
    get(repoPath: string, id: string): Promise<TestCase>
    /** workspaceDir: optional flat-workspace directory for cross-repo component resolution (T69 Sprint 3) */
    create(repoPath: string, dto: CreateTestCaseDto, workspaceDir?: string): Promise<TestCase>
    /** workspaceDir: optional flat-workspace directory for cross-repo component resolution (T69 Sprint 3) */
    update(repoPath: string, id: string, dto: UpdateTestCaseDto, workspaceDir?: string): Promise<TestCase>
    /** workspaceDir: optional flat-workspace directory for cross-repo component resolution (T69 Sprint 3) */
    execute(repoPath: string, tcId: string, dto: ExecuteTestCaseDto, workspaceDir?: string): Promise<TestRun>
    runs(repoPath: string, tcId: string): Promise<TestRun[]>
    /** GH196 — type d'un test (champs d'exécution / d'étape), schéma du composant compris ; null si introuvable. */
    typeDef(repoPath: string, objectTypeRef: string, workspaceDir?: string): Promise<ObjectTypeDefinition | null>
    /** workspaceDir: optional flat-workspace directory for cross-repo component resolution (T69 Sprint 3) */
    openDraft(repoPath: string, id: string, targetStatus: string, workspaceDir?: string, comment?: string): Promise<TestCase>
  }
  traceability: {
    /** workspaceDir: optional flat-workspace directory for multi-repo traversal (T69 Sprint 3) */
    matrix(repoPath: string, filters?: MatrixFiltersDto, workspaceDir?: string): Promise<TraceabilityMatrix>
    /** workspaceDir: optional flat-workspace directory for multi-repo traversal (T69 Sprint 3) */
    missingLinks(repoPath: string, workspaceDir?: string): Promise<MissingLinksResult>
    /** workspaceDir: optional flat-workspace directory for multi-repo traversal (T69 Sprint 3) */
    /** GH199 — acquittements de l'ancien flux élément unique (`impact-acks/<id>/`), lecture seule. */
    legacyAcks(repoPath: string, elementId: string): Promise<LegacyImpactAck[]>
    /** workspaceDir: optional flat-workspace directory for multi-repo traversal (T69 Sprint 3) */
    testPlan(repoPath: string, dto: GenerateTestPlanDto, workspaceDir?: string): Promise<TestPlanDraft>
    /** workspaceDir: optional flat-workspace directory for multi-repo traversal (T69 Sprint 3) */
    exportCsv(repoPath: string, filters?: MatrixFiltersDto, workspaceDir?: string): Promise<MatrixExportRow[]>
    /** Diff exigence-par-exigence entre deux shas (T46) — indépendant de l'index vivant. */
    diffRequirements(repoPath: string, fromSha: string, toSha: string): Promise<RequirementDiffEntry[]>
  }
  history: {
    /** GH77 — historique des champs suivis, avec les entrées implicites (`implicit: true`) à la lecture. */
    get(repoPath: string, kind: 'requirement' | 'test' | 'campaign' | 'issue', id: string): Promise<ObjectHistory>
    /** GH77 — reprise de l'historique depuis `git log` pour un repo (fichiers réécrits, pas de commit). */
    backfill(repoPath: string): Promise<HistoryBackfillResult>
    /** GH446 — commits qui modifient le fichier de l'objet (premier parent, du plus récent au plus ancien). */
    commits(repoPath: string, kind: ObjectCommitKind, id: string): Promise<ObjectCommit[]>
  }
  revalidation: {
    /** T173 — éléments marqués `needsRevalidation` du workspace, avec leurs éléments liés. */
    list(repoPath: string, workspaceDir?: string): Promise<FlaggedElement[]>
    /** T173 — lève le flag (retire la clé du YAML) ; best-effort par élément, pas de commit. */
    clear(repoPath: string, ids: string[], workspaceDir?: string): Promise<ClearRevalidationResult>
  }
  impactAnalysis: {
    /** T175 — analyse live des modifications locales vs HEAD (racine + composants), jamais persistée. */
    local(repoPath: string, workspaceDir?: string): Promise<LocalImpactAnalysis>
  }
  reviews: {
    list(repoPath: string, status?: ReviewStatus): Promise<Review[]>
    get(repoPath: string, id: string): Promise<Review | null>
    create(repoPath: string, dto: CreateReviewDto): Promise<Review>
    approveObject(repoPath: string, reviewId: string, objectId: string, reviewerId: string): Promise<Review>
    revokeApproval(repoPath: string, reviewId: string, objectId: string, reviewerId: string): Promise<Review>
    close(repoPath: string, reviewId: string, status: 'approved' | 'closed'): Promise<Review>
  }
  /** GH210 — reflets Design et Validation des exigences d'un type, par ID. */
  reflections: {
    list(repoPath: string, objectTypeRef: string, workspaceDir?: string): Promise<RequirementReflectionsList>
  }
  /** GH206 — contraintes de transition : pré-contrôle des menus de statut, un résultat par statut d'arrivée. */
  transitions: {
    preview(repoPath: string, category: 'requirement' | 'test' | 'issue', id: string, workspaceDir?: string): Promise<Record<string, TransitionCheck>>
  }
  /** GH244 — issues. */
  issues: {
    list(repoPath: string): Promise<Issue[]>
    get(repoPath: string, id: string): Promise<Issue>
    create(repoPath: string, dto: CreateIssueDto, workspaceDir?: string): Promise<Issue>
    update(repoPath: string, id: string, dto: UpdateIssueDto, workspaceDir?: string): Promise<Issue>
    addRun(repoPath: string, id: string, runId: string, workspaceDir?: string): Promise<Issue>
    /** GH204 — décision de validation à l'origine de l'issue. */
    addDecision(repoPath: string, id: string, decisionRef: string, workspaceDir?: string): Promise<Issue>
  }
  /** GH204 — validations d'une version. */
  validations: {
    versions(repoPath: string): Promise<ValidationVersionItem[]>
    page(repoPath: string, id: string, workspaceDir?: string): Promise<ValidationPage>
    create(repoPath: string, dto: CreateValidationDto, workspaceDir?: string): Promise<Validation>
    update(repoPath: string, id: string, dto: UpdateValidationDto, workspaceDir?: string): Promise<Validation>
    decide(repoPath: string, id: string, dto: ValidationDecisionDto, workspaceDir?: string): Promise<Validation>
    confirm(repoPath: string, id: string, requirementId: string, workspaceDir?: string): Promise<Validation>
    reject(repoPath: string, id: string, requirementId: string, workspaceDir?: string): Promise<Validation>
    sign(repoPath: string, id: string, workspaceDir?: string): Promise<Validation>
    cancel(repoPath: string, id: string, workspaceDir?: string): Promise<Validation>
    delete(repoPath: string, id: string, workspaceDir?: string): Promise<void>
  }

  /** GH201 — versions de composant / produit. */
  testedConfig: {
    /** GH202 — versions proposées et saisie de la dernière exécution de la campagne. */
    context(repoPath: string, campaignId: string, workspaceDir?: string): Promise<TestedConfigContext>
    /** GH202 — différences entre la copie d'un run et l'état courant. */
    drift(repoPath: string, config: TestedConfig, workspaceDir?: string): Promise<{ repoPath: string; items: TestedDriftItem[] }>
  }
  versions: {
    tree(rootRepoPath: string, workspaceDir?: string): Promise<VersionComponentNode[]>
    list(repoPath: string): Promise<VersionSummary[]>
    get(repoPath: string, id: string, workspaceDir?: string): Promise<VersionPage>
    /** GH439 — exigences de la version, avec leur statut de vérification (figé à la release). */
    requirements(repoPath: string, id: string, workspaceDir?: string): Promise<VersionRequirementsPage>
    backlog(repoPath: string): Promise<VersionBacklogItem[]>
    create(repoPath: string, dto: CreateVersionDto, workspaceDir?: string): Promise<ProductVersion>
    update(repoPath: string, id: string, dto: UpdateVersionDto, workspaceDir?: string): Promise<ProductVersion>
    copy(repoPath: string, id: string, workspaceDir?: string): Promise<ProductVersion>
    /** GH245 — analyse d'impact (figée si released). */
    analysis(repoPath: string, id: string, workspaceDir?: string): Promise<VersionAnalysis>
    setImpact(repoPath: string, id: string, elementId: string, status: ImpactAnalysisStatus, comment?: string | null, workspaceDir?: string): Promise<ProductVersion>
    tests(repoPath: string, id: string, workspaceDir?: string): Promise<VersionTestsToRun>
    /** Analyse et tests à exécuter en un seul calcul (page d'une version). */
    impact(repoPath: string, id: string, workspaceDir?: string): Promise<{ analysis: VersionAnalysis; tests: VersionTestsToRun | null }>
    delete(repoPath: string, id: string, workspaceDir?: string): Promise<void>
    include(repoPath: string, id: string, elementIds: string[], workspaceDir?: string): Promise<ProductVersion>
    removeChanges(repoPath: string, id: string, elementIds: string[], workspaceDir?: string): Promise<ProductVersion>
    /** `tag` : tag saisi, contrôlé avec le reste (absent : le tag proposé). */
    releasePreview(repoPath: string, id: string, workspaceDir?: string, tag?: string): Promise<VersionReleasePreview>
    release(repoPath: string, id: string, tag: string, workspaceDir?: string): Promise<ProductVersion>
  }
  campaigns: {
    list(repoPath: string, component?: string, level?: string): Promise<TestCampaign[]>
    get(repoPath: string, id: string): Promise<TestCampaign>
    create(repoPath: string, dto: CreateCampaignDto, workspaceDir?: string): Promise<TestCampaign>
    update(repoPath: string, id: string, dto: UpdateCampaignDto): Promise<TestCampaign>
    /** GH81 — `displayed` : version du test affichée, figée si l'instance est resynchronisable (GH68). */
    updateRun(repoPath: string, campaignId: string, entryId: string, status: TestRunResult, runId: string, displayed?: TestCase): Promise<TestCampaign>
    close(repoPath: string, id: string, status: 'completed' | 'abandoned'): Promise<TestCampaign>
    /** T179 — `reqInstances` : exigences retenues (et saisies par instance) des tests itérants. */
    addTests(repoPath: string, campaignId: string, testCaseIds: string[], paramValuesByTest?: Record<string, Record<string, string>>, workspaceDir?: string, reqInstances?: ReqInstanceSelection, carried?: CarriedEntrySelection[]): Promise<TestCampaign>
    removeEntries(repoPath: string, campaignId: string, entryIds: string[]): Promise<TestCampaign>
    /** T179 — `requirementId` : duplicata d'une instance générée pour cette exigence. */
    duplicateTest(repoPath: string, campaignId: string, testCaseId: string, paramValues: Record<string, string>, workspaceDir?: string, requirementId?: string): Promise<TestCampaign>
    /** T171 — résolution prévisionnelle des paramètres de tests à ajouter (sans écriture). */
    previewParams(repoPath: string, source: { campaignId?: string }, testCaseIds: string[], workspaceDir?: string): Promise<ParamResolutionPreview[]>
    /** GH442 — exigences affichées de chaque entrée : celle de l'instance, sinon celles que le test couvre. */
    entryRequirements(repoPath: string, campaignId: string, workspaceDir?: string): Promise<CampaignEntryRequirements>
    updateRunParams(repoPath: string, campaignId: string, entryId: string, paramValues: Record<string, string>): Promise<TestCampaign>
    /** GH428 — valeurs des champs d'exécution « renseigné en campagne » de l'entrée. */
    updateRunInputs(repoPath: string, campaignId: string, entryId: string, inputs: Record<string, string>): Promise<TestCampaign>
    delete(repoPath: string, id: string): Promise<void>
    /** GH36 — exécution hors outil via un classeur Excel. */
    executionSheet: {
      /** Ouvre le dialogue d'enregistrement puis écrit le classeur (`locale` : libellés du classeur). */
      export(repoPath: string, campaignId: string, locale: ExecutionSheetLocale, workspaceDir?: string): Promise<ExportResult>
      /** Ouvre le sélecteur de fichier puis renvoie l'aperçu de l'import (aucune écriture). */
      preview(repoPath: string, campaignId: string, workspaceDir?: string): Promise<ExecutionImportPreview | { canceled: true }>
      /** Relit et revalide `filePath`, puis écrit les résultats des instances remplies. */
      apply(repoPath: string, campaignId: string, filePath: string, workspaceDir?: string): Promise<ExecutionImportResult>
    }
  }
  /** GH203 — vues enregistrées du ⚙️, par (repo, utilisateur, type). */
  views: {
    list(repoPath: string, username: string, typeKey: string, workspaceDir?: string): Promise<SavedViewsList>
    create(repoPath: string, username: string, typeKey: string, scope: SavedViewScope, name: string, settings: Record<string, unknown>, workspaceDir?: string): Promise<SavedViewRef>
    update(repoPath: string, username: string, typeKey: string, ref: SavedViewRef, settings: Record<string, unknown>, workspaceDir?: string): Promise<SavedViewRef>
    rename(repoPath: string, username: string, typeKey: string, ref: SavedViewRef, name: string, workspaceDir?: string): Promise<SavedViewRef>
    delete(repoPath: string, username: string, typeKey: string, ref: SavedViewRef, workspaceDir?: string): Promise<void>
  }
  pref: {
    getFieldVisibility(repoPath: string, username: string, typeKey: string): Promise<FieldVisibilityPref | null>
    /** GH176 — fusionne `views` dans l'entrée existante (`null` = clé supprimée) ; ne remplace pas l'entrée. */
    setFieldVisibility(repoPath: string, username: string, typeKey: string, views: FieldVisibilityPatch): Promise<void>
    /** GH133 — choix « Fusionner dans <intégration> » mémorisé pour `branch` (`null` : aucun). */
    getPublishMerge(repoPath: string, username: string, branch: string): Promise<boolean | null>
    setPublishMerge(repoPath: string, username: string, branch: string, merge: boolean): Promise<void>
  }
  /** GH74 — vue Suivi : exécution des scripts (bac à sable du main), drill-down, modèles. */
  suivi: {
    /** Widget enregistré, requête enregistrée ou script fourni ; erreurs dans le résultat. */
    run(repoPath: string, workspaceDir: string | undefined, username: string, req: ScriptRunRequest, client: ScriptClientInfo): Promise<ScriptRunResult>
    describeIds(repoPath: string, workspaceDir: string | undefined, ids: string[], locale?: string): Promise<DescribedObject[]>
    resolveTarget(repoPath: string, workspaceDir: string | undefined, id: string): Promise<RowTarget | null>
    templates(): Promise<{ queries: Omit<QueryTemplate, 'generate' | 'parameters' | 'column'>[]; widgets: Omit<WidgetTemplate, 'generate'>[] }>
    renderTemplate(kind: 'query', input: TemplateInput): Promise<{ script: string; parameters: QueryParameterDef[]; column: QueryColumnDef | null }>
    renderTemplate(kind: 'widget', input: TemplateInput): Promise<WidgetCode>
    objectTypes(repoPath: string, workspaceDir?: string): Promise<SuiviObjectTypeOption[]>
    /** GH74 §6.3 — bandeau des mises à jour (bibliothèque, widgets du seed, versions de modèle). */
    updatesList(repoPath: string, username: string, locale?: string): Promise<SuiviUpdatesList>
    /** Applique les propositions choisies (écriture normale, à publier pour les fichiers partagés). */
    updatesApply(repoPath: string, username: string, ids: string[], locale?: string): Promise<void>
    /** Masque une version proposée pour l'utilisateur. */
    updatesIgnore(repoPath: string, username: string, id: string, toVersion: number): Promise<void>
  }
  /** Requêtes enregistrées (scripts de données) / historique (T77, GH74). */
  queries: {
    list(repoPath: string, username: string): Promise<SavedQuery[]>
    create(repoPath: string, username: string, dto: CreateSavedQueryDto): Promise<SavedQuery>
    update(repoPath: string, username: string, id: string, dto: UpdateSavedQueryDto): Promise<SavedQuery>
    delete(repoPath: string, username: string, id: string): Promise<void>
    /** Toujours privé. Purge automatiquement les entrées devenues invalides au chargement. */
    historyList(repoPath: string, username: string): Promise<QueryHistoryEntry[]>
    historyAdd(repoPath: string, username: string, entry: AddHistoryEntryDto): Promise<QueryHistoryEntry>
    historyDelete(repoPath: string, username: string, id: string): Promise<void>
    /** Ordre d'affichage de la section "Requêtes" du panneau latéral (préférence perso). */
    getOrder(repoPath: string, username: string): Promise<string[]>
    setOrder(repoPath: string, username: string, order: string[]): Promise<void>
    /**
     * Change la portée d'une requête (privé ↔ partagé). La rétrogradation est refusée
     * (message listant les dépendants) si un widget référence encore cette requête.
     * Change l'`id` de la requête (schéma d'ID différent privé/partagé) — le retour
     * porte le nouvel id, à utiliser pour toute navigation/rafraîchissement ultérieur.
     */
    setScope(repoPath: string, username: string, id: string, scope: QueryScope): Promise<SavedQuery>
    /** GH67 — aperçu d'un changement de portée (effet, bloquants) ; rien n'est écrit. */
    scopePreview(repoPath: string, username: string, id: string, scope: QueryScope): Promise<QueryScopePreview>
  }
  /** Dashboards personnalisables + widgets embarqués (T77 sprint 2) */
  dashboards: {
    /** GH65 — `locale` : langue des libellés du seed « Campagnes » (absent : français). */
    list(repoPath: string, username: string, locale?: string): Promise<Dashboard[]>
    get(repoPath: string, username: string, id: string): Promise<Dashboard | null>
    create(repoPath: string, username: string, dto: CreateDashboardDto): Promise<Dashboard>
    update(repoPath: string, username: string, id: string, dto: UpdateDashboardDto): Promise<Dashboard>
    delete(repoPath: string, username: string, id: string): Promise<void>
    /**
     * Change la portée d'un dashboard (privé ↔ partagé). Le passage en partagé est
     * refusé (message listant les widgets fautifs) si un seul widget référence une
     * requête privée. Change l'`id` du dashboard — le retour porte le nouvel id.
     */
    setScope(repoPath: string, username: string, id: string, scope: QueryScope): Promise<Dashboard>
    /** GH67 — aperçu du partage d'un dashboard privé avec ses requêtes privées. */
    sharePreview(repoPath: string, username: string, id: string): Promise<DashboardSharePreview>
    /**
     * GH67 — partage le dashboard privé et ses requêtes privées (requêtes d'abord). Refus sans
     * écriture `SCOPE_BLOCKED` ; échec après au moins une requête partagée `SCOPE_PARTIAL` (requêtes
     * déjà partagées conservées) ; tout autre échec (première requête, dashboard sans requête
     * privée) : erreur d'origine, rien n'a été partagé. Le retour porte le nouvel id.
     */
    shareWithQueries(repoPath: string, username: string, id: string): Promise<Dashboard>
    addWidget(repoPath: string, username: string, dashboardId: string, dto: AddWidgetDto): Promise<Dashboard>
    updateWidget(repoPath: string, username: string, dashboardId: string, widgetId: string, dto: UpdateWidgetDto): Promise<Dashboard>
    deleteWidget(repoPath: string, username: string, dashboardId: string, widgetId: string): Promise<Dashboard>
    setWidgetOrder(repoPath: string, username: string, dashboardId: string, order: string[]): Promise<Dashboard>
    /** Ordre d'affichage de la section "Dashboards" du panneau latéral (préférence perso). */
    getOrder(repoPath: string, username: string): Promise<string[]>
    setOrder(repoPath: string, username: string, order: string[]): Promise<void>
    /** GH125 — valeurs choisies dans les sélecteurs des widgets du dashboard (`widgetId → name:kind`),
     *  privées. */
    getParamValues(repoPath: string, username: string, dashboardId: string): Promise<WidgetParamValues>
    /** Valeurs d'un widget ; `null` : Réinitialiser (retour aux défauts des déclarations). */
    setParamValues(repoPath: string, username: string, dashboardId: string, widgetId: string, values: Record<string, GraphParamValue> | null): Promise<void>
  }
  /** Base de paramètres (T171) — `repoPath` = repo qui porte la base. */
  parameters: {
    list(repoPath: string, workspaceDir?: string): Promise<RepoParameters[]>
    usages(repoPath: string, name: string, workspaceDir?: string): Promise<ParameterUsage[]>
    create(repoPath: string, param: Parameter, workspaceDir?: string): Promise<ParameterWriteResult>
    update(repoPath: string, name: string, patch: Omit<Parameter, 'name'>, workspaceDir?: string): Promise<ParameterWriteResult>
    delete(repoPath: string, name: string, workspaceDir?: string): Promise<ParameterDeleteResult>
  }
  /** Interface compliance (T69 Sprint 4) */
  interface: {
    /** Compute the compliance matrix for all interface repos in the workspace. */
    complianceMatrix(workspaceDir: string): Promise<ComplianceMatrix[]>
    /** Check component coverage for a specific component × interface pair. */
    coverage(componentRepoPath: string, interfaceRepoPath: string, roles: string[]): Promise<CoverageResult>
  }
  /** Export cahiers/rapports/dashboard en Word/Excel/PDF (T43) — un seul canal générique plutôt
   *  qu'un handler ad hoc par type de contenu, cf. specs/T43-design.md. */
  export: {
    /**
     * Ouvre un dialogue natif "Enregistrer sous" puis écrit le fichier exporté.
     * `payload` (xlsx/docx) : données déjà chargées/filtrées côté vue, ignoré si `format === 'pdf'`.
     * `printParams` (pdf uniquement) : paramètres transmis à la route imprimable `/print/<kind>`,
     * qui recharge elle-même ses données — ignoré pour xlsx/docx.
     */
    save(
      repoPath: string,
      kind: ExportKind,
      format: ExportFormat,
      payload: unknown,
      printParams: Record<string, string> | undefined,
      suggestedName: string,
      /** GH34 — gabarit client (chemin relatif à la bibliothèque) ; absent = rendu Standard. */
      templateRelPath?: string,
    ): Promise<ExportResult>
    /** GH34 — gabarits de la bibliothèque (préférence application) pour un format. */
    listTemplates(format: TemplateExportFormat): Promise<ExportTemplateListResult>
    /** GH34 — copie les gabarits d'exemple livrés avec l'application dans la bibliothèque
     *  (sous-dossier dédié, fichiers existants jamais écrasés) ; renvoie le nombre de fichiers copiés. */
    installExampleTemplates(): Promise<{ folder: string; copied: number }>
    /** GH54 (web) — ajoute un gabarit à la bibliothèque personnelle : sélecteur de fichier, puis envoi.
     *  `replace` : remplace un gabarit de même nom (sinon `exists`). `expectedName` : pour remplacer une
     *  ligne précise, le fichier choisi doit porter ce nom (sinon `refused`). */
    importTemplate(format: TemplateExportFormat, replace: boolean, expectedName?: string): Promise<TemplateImportResult>
    /** GH54 (web) — supprime un gabarit de la bibliothèque personnelle. */
    deleteTemplate(relPath: string): Promise<{ status: 'ok' } | { status: 'refused'; message: string }>
    /** GH34 — depuis la route `/print/drawio-snapshot` : diagramme `index` rendu (rectangle en px
     *  CSS, `null` si échec), ou fin du rendu (`index = -1`). N'a d'effet que dans la fenêtre
     *  cachée de capture d'un export Word par gabarit. */
    drawioSnapshotReady(index: number, rect: { x: number; y: number; width: number; height: number } | null): Promise<void>
    /** Signale depuis une route `/print/<kind>` que ses données sont chargées et prêtes à imprimer
     *  — n'a d'effet que dans la fenêtre cachée créée par un export pdf en cours. */
    notifyPrintReady(): Promise<void>
    /** Ouvre l'explorateur de fichiers avec le fichier exporté sélectionné. */
    showInFolder(filePath: string): Promise<void>
    /** Ouvre le fichier exporté avec l'application par défaut du système. */
    openFile(filePath: string): Promise<void>
  }
}
