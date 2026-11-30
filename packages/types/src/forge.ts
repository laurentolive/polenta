// GH45 — forges git (GitHub, Forgejo/Gitea) : types partagés main ↔ renderer, configuration machine,
// et marqueur des erreurs d'accès (accès révoqué, droits insuffisants).

import type { WorkspaceOpenResult } from './polenta-workspace'

/** Type de forge d'un compte. `forgejo` couvre Forgejo et Gitea (API /api/v1 commune). */
export type ForgeKind = 'github' | 'forgejo' | 'generic'

export interface ForgeIdentity {
  login: string
  name: string
  email: string
}

/** Compte courant tel que l'UI l'affiche — jamais de jeton. */
export interface ForgeAccount extends ForgeIdentity {
  /** `${host}:${login}` — clé du TokenStore et de `defaultAccount` dans auth.json. */
  key: string
  provider: ForgeKind
  /** scheme + hôte (+ port), sans slash final. */
  baseUrl: string
  host: string
}

/**
 * Configuration « machine » déployée par la DSI (`%ProgramData%\Polenta\config.json`…), ou fournie
 * par l'exploitant du serveur web. Fichier absent → `{ hideGithub: false }` : comportement inchangé.
 */
export interface MachineConfig {
  /** Forge de l'entreprise (baseUrl normalisée), pré-sélectionnée à la connexion. */
  defaultServer?: string
  /** Masque github.com / gitlab.com et le Device Flow à la connexion. */
  hideGithub: boolean
  /** Projet de démonstration ; absent avec hideGithub → bouton Démo masqué. */
  demoProjectUrl?: string
  /** `false` : vérification des mises à jour désactivée et verrouillée. */
  autoUpdate?: false
  /**
   * GH51 — identifiant du client OAuth public créé sur la forge `defaultServer` (`polenta-admin
   * oauth-app create --public`). Absent → pas de bouton « Se connecter avec le navigateur ».
   */
  forgeSsoClientId?: string
  /**
   * GH53 — chemin absolu d'un PEM (une ou plusieurs CA, racine ou chaîne) de l'autorité privée de
   * l'entreprise. Ajouté aux CA publiques pour les appels à la forge et pour git ; jamais en remplacement.
   */
  caPath?: string
  /**
   * GH52 — dossier https des mises à jour servi par le serveur du client (`latest.yml` et installeurs).
   * Présent : le poste n'interroge plus GitHub. Absent : comportement d'origine (GitHub).
   */
  updateFeedUrl?: string
}

/** Ce que l'écran de connexion doit proposer pour un serveur donné (`auth:detect-forge`). */
export interface ForgeDetection {
  provider: ForgeKind
  /** Forgejo ou Gitea, pour les nuances d'UI (Gitea ne signale pas la 2FA requise). */
  flavor?: 'forgejo' | 'gitea'
  baseUrl: string
}

export type PasswordLoginResult =
  | { status: 'ok'; account: ForgeAccount }
  | { status: 'otp-required' }
  | { status: 'invalid-otp' }
  /** Gitea renvoie la même réponse pour tout : mauvais mot de passe, 2FA manquante, compte désactivé. */
  | { status: 'invalid-credentials' }
  | { status: 'account-disabled' }
  /** Compte neuf (mot de passe temporaire) : à changer sur la forge avant toute connexion. */
  | { status: 'password-change-required'; url: string }
  | { status: 'not-a-forge' }
  | { status: 'network'; message: string }

// ─── Configuration par équipe (GH45 S2b, spec §3bis) ──────────────────────────

/** Vue d'ouverture d'un projet (panneaux existants : Suivi, Exigences, Tests, Campagnes). */
export type ProjectHome = 'dashboard' | 'requirements' | 'tests' | 'campaigns'

export interface TeamProject {
  /** `organisation/projet` sur la forge du compte. */
  repo: string
  label?: string
}

export interface TeamConfigPreferences {
  language?: 'fr' | 'en'
  theme?: 'light' | 'dark'
  projectHome?: ProjectHome
}

/** Configuration effective de l'utilisateur courant (defaults + ses équipes). */
export interface EffectiveTeamConfig {
  projects: TeamProject[]
  updates: 'auto' | 'managed'
  preferences: TeamConfigPreferences
  /** Équipes de l'utilisateur qui ont une section dans la configuration. */
  teams: string[]
}

/** État de la configuration du serveur, pour l'UI (panneau Compte). */
export interface TeamConfigStatus {
  config: EffectiveTeamConfig | null
  /** Serveur et organisation d'où vient la configuration. */
  server?: string
  org?: string
  /** Date de la dernière lecture réussie (ISO). */
  fetchedAt?: string
  /** Dernière erreur de lecture (la config affichée est alors celle du cache, s'il existe). */
  error?: string
  /** Clés ignorées du fichier (valeurs invalides, clés inconnues). */
  warnings: string[]
}

/** Projet proposé, accessible à l'utilisateur, avec son URL de clone. */
export interface TeamProjectEntry extends TeamProject {
  cloneUrl: string
}

// ─── Repos, organisations, membres (GH45 S4, spec §6-8) ──────────────────────

/** Repo accessible au compte, tel que la forge le décrit. */
export interface ForgeRepo {
  /** `propriétaire/nom`. */
  fullName: string
  owner: string
  name: string
  description: string
  cloneUrl: string
  /** Le compte n'a pas le droit d'écriture (badge « lecture seule »). */
  readOnly: boolean
  /** GH108 — une forge du kit (`FORCE_PRIVATE`) crée privé même si public a été demandé. */
  private?: boolean
}

/** Organisation dans laquelle le compte peut créer des repos. */
export interface ForgeOrg {
  name: string
  /** Nom affiché (peut être vide). */
  label: string
}

// ─── Création et réglages d'un repo (GH107, design §2.1, mesures GH107-sprint1.md) ─

export type RepoVisibility = 'private' | 'public'
/** Niveaux que Polenta écrit ; une forge peut en rendre d'autres (`triage`, `maintain`, `owner`). */
export type RepoAccessLevel = 'read' | 'write' | 'admin'

/** Propriétaire où créer un repo : le compte lui-même ou une organisation. */
export interface ForgeOwner {
  name: string
  /** Nom affiché (peut être vide). */
  label: string
  kind: 'user' | 'org'
  /**
   * `'unknown'` : la forge ne le dit pas (membre non admin d'une organisation GitHub) ; l'organisation
   * est proposée et un refus est expliqué (critère 7 amendé de GH103 §2.4).
   */
  canCreate: true | 'unknown'
  /** GH356 — niveau unique d'un collaborateur (repo personnel GitHub : écriture), pas de choix proposé. */
  fixedCollaboratorLevel?: RepoAccessLevel
}

export interface ForgeOwners {
  owners: ForgeOwner[]
  /** GitHub : le jeton n'a pas `read:org`, des organisations peuvent manquer (reconnexion proposée). */
  scopeMissing?: boolean
}

export interface CreateRepoInput {
  owner: string
  ownerKind: 'user' | 'org'
  name: string
  description: string
  visibility: RepoVisibility
  /** Forgejo : branche par défaut dès la création ; GitHub l'ignore (`main`), alignée après le push. */
  defaultBranch?: string
}

export interface ForgeRepoDetails {
  cloneUrl: string
  description: string
  visibility: RepoVisibility
  defaultBranch: string
  permissions: { pull: boolean; push: boolean; admin: boolean }
  /** GH356 — propriétaire : compte (repo personnel) ou organisation, quand la forge le dit (GitHub). */
  ownerKind?: 'user' | 'org'
}

export interface ForgeCollaborator {
  login: string
  /** Nom affiché, quand la forge le donne dans la liste (Forgejo). */
  name?: string
  /** `read`/`write`/`admin`, ou tel que la forge le nomme (`triage`, `maintain`). */
  level: RepoAccessLevel | string
}

/** Équipe d'une organisation. `name` est l'identifiant des appels (le `slug` sur GitHub). */
export interface ForgeTeam {
  name: string
  label: string
}

export interface ForgeRepoTeam extends ForgeTeam {
  level: RepoAccessLevel | string
  /** Forgejo : le niveau est celui de l'équipe, pour tous ses repos. */
  levelEditable: boolean
  /** Forgejo : une équipe « tous les repos » ne se retire pas repo par repo. */
  removable: boolean
}

/** GH107 — accès accordé à la création (widget Membres) : un compte ou une équipe de l'organisation. */
export interface RepoMemberGrant {
  kind: 'user' | 'team'
  name: string
  level: RepoAccessLevel
}

/** GH107 — étapes de la création d'un repo (design §3.1), dans cet ordre. */
export type ProvisionStepId = 'remote' | 'local' | 'integration' | 'description' | 'polenta' | 'push' | 'defaultBranch' | 'members' | 'open'

export interface ProvisionStep {
  id: ProvisionStepId
  /** `admin` : à faire par un administrateur du repo, sans bloquer l'ajout (spec GH103 §2.3). */
  status: 'done' | 'failed' | 'skipped' | 'admin'
  detail?: string
}

export interface CreateRepoRequest extends Omit<CreateRepoInput, 'defaultBranch'> {
  accountKey: string
  /** « x » de `int-x`. */
  integrationSuffix: string
  members: RepoMemberGrant[]
  /** Projet : cloné dans `containerDir/<nom>` puis ouvert ; composant : préparé dans un dossier temporaire. */
  target: { kind: 'project'; containerDir: string } | { kind: 'component' }
}

export interface CreateRepoResult {
  steps: ProvisionStep[]
  /** `propriétaire/nom` du repo créé. */
  fullName: string
  cloneUrl: string
  /** `int-x`. */
  branch: string
  /** Projet, étape `open` réussie. */
  open?: WorkspaceOpenResult
}

/** GH108 — fenêtre « Paramètres du repo » (spec GH103 §3, design §1). `offline` : forge injoignable. */
export type RepoSettings =
  | { available: false; reason: 'offline' }
  | {
    available: true
    /** `propriétaire/nom`. */
    fullName: string
    host: string
    /** Login du compte connecté (confirmation du retrait de son propre accès). */
    login: string
    /** GH368 — clé du compte qui donne accès au repo (suggestions de membres). */
    accountKey: string
    details: ForgeRepoDetails
    collaborators: ForgeCollaborator[]
    teams: ForgeRepoTeam[]
    invitations: ForgeInvitation[]
    /** Équipes de l'organisation (attribution). */
    orgTeams: ForgeTeam[]
    isOrg: boolean
    /** GitHub : jeton sans `read:org`, les équipes peuvent manquer (reconnexion proposée). */
    scopeMissing: boolean
    /** La forge refuse de lister les membres à ce compte (lecteur) : listes vides, sans erreur. */
    membersRestricted: boolean
    /** Page des équipes sur la forge : créer une équipe ou changer sa composition reste là-bas. */
    teamsUrl: string
    /** Forgejo : le niveau d'une équipe se règle sur l'équipe, pas par repo. */
    teamLevelEditable: boolean
    /** GH356 — repo personnel GitHub : tout collaborateur a l'écriture, le niveau ne se choisit pas. */
    fixedCollaboratorLevel?: RepoAccessLevel
  }

/** GH108 — forme du `README.md` de l'intégration, avant de proposer de le mettre à jour. */
export type ReadmeState = 'standard' | 'free' | 'none'

export type ReadmeSyncOutcome =
  | { status: 'committed'; pushError?: string }
  | { status: 'unchanged' | 'free' | 'pending-changes' }
  | { status: 'not-on-integration'; branch: string }

/** GH107 — ce qui manque à un repo existant (spec GH103 §2.3). */
export type RepoMissing = 'integration' | 'description' | 'polenta'

/** GH107 — ce que Polenta a trouvé dans un repo existant, sans rien écrire (design §4.1). */
export interface RepoInspection {
  /** `propriétaire/nom`. */
  fullName: string
  details: ForgeRepoDetails
  /** Aucune branche sur le serveur. */
  empty: boolean
  integration: { branch: string; source: 'default' | 'project-yaml' } | null
  hasReadme: boolean
  hasDescription: boolean
  /** `.polenta/`, `integrationBranch` dans `config/project.yaml`, ou `AGENTS.md` généré par Polenta. */
  isPolentaProject: boolean
  missing: RepoMissing[]
}

/** GH107 — réponses aux seules questions posées, et destination (design §4.2). */
export interface AdoptRepoRequest {
  accountKey: string
  owner: string
  name: string
  integrationSuffix?: string
  description?: string
  /** Confirmation explicite : commiter l'initialisation Polenta. */
  initPolenta?: boolean
  /** Repo vide seulement : visibilité choisie et membres. */
  visibility?: RepoVisibility
  members?: RepoMemberGrant[]
  target: CreateRepoRequest['target']
}

/** Invitation en attente (GitHub). */
export interface ForgeInvitation {
  id: number
  login: string
  level: RepoAccessLevel | string
}

/** Membre d'une organisation (autocomplétion des champs `user`). */
export interface ForgeMember {
  login: string
  /** Nom affiché, ou le login. */
  name: string
}

/** GH368 — personne proposée à l'ajout d'un membre : membre d'une des organisations du compte. */
export interface ForgeMemberSuggestion {
  login: string
  /** Nom affiché (Forgejo), ou le login. */
  name: string
  /** Organisations du compte dont la personne est membre, triées. */
  orgs: string[]
}

/** Droits du compte sur le repo d'un workspace (diagnostic à l'ouverture). */
export interface ForgeRepoAccess {
  host: string
  /** `propriétaire/nom`. */
  repo: string
  pull: boolean
  push: boolean
}

// ─── Erreurs d'accès ──────────────────────────────────────────────────────────
// L'IPC Electron et le bridge web ne transmettent que `error.message` : la nature de l'erreur
// voyage dans le message, sous un marqueur que le renderer retire avant affichage.

export interface ForgeAccessIssue {
  /** 401 : accès révoqué, jeton expiré ou compte désactivé. 403 : droits insuffisants (écriture). */
  status: 401 | 403
  host: string
  /** Serveur (scheme + hôte + port) — pour pré-remplir la reconnexion. */
  serverUrl?: string
  /** Dépôt concerné (403). */
  repo?: string
}

const MARKER_START = '⟦forge-access '
const MARKER_END = '⟧ '

export function encodeForgeAccessError(issue: ForgeAccessIssue, humanMessage: string): string {
  return `${MARKER_START}${JSON.stringify(issue)}${MARKER_END}${humanMessage}`
}

/**
 * Retrouve le problème d'accès dans un message d'erreur, où qu'il soit : l'IPC Electron préfixe
 * le message (« Error invoking remote method 'sync:push': Error: … »).
 */
export function parseForgeAccessError(message: string): { issue: ForgeAccessIssue; humanMessage: string } | null {
  const start = message.indexOf(MARKER_START)
  if (start < 0) return null
  const end = message.indexOf(MARKER_END, start + MARKER_START.length)
  if (end < 0) return null
  try {
    const issue = JSON.parse(message.slice(start + MARKER_START.length, end)) as ForgeAccessIssue
    if ((issue.status !== 401 && issue.status !== 403) || typeof issue.host !== 'string') return null
    return { issue, humanMessage: message.slice(end + MARKER_END.length) }
  } catch {
    return null
  }
}
