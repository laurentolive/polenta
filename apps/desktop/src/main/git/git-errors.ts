/**
 * GH337 — erreurs du git natif (design §3). Le classement lit le stderr de git, lancé en `LC_ALL=C`
 * (messages anglais stables pour une version de git fixée).
 */

export type GitErrorKind =
  | 'not-found'
  | 'conflict'
  | 'local-changes'
  | 'non-fast-forward'
  | 'auth'
  | 'network'
  | 'timeout'
  | 'lock'
  | 'other'

export class GitError extends Error {
  constructor(
    readonly kind: GitErrorKind,
    readonly args: readonly string[],
    readonly exitCode: number | null,
    readonly stderr: string,
    /** Code d'origine (ETIMEDOUT…) quand l'erreur vient du processus plutôt que de git. */
    readonly code?: string,
  ) {
    super(kind === 'timeout'
      ? `le serveur Git n'a pas répondu dans le délai imparti (opération : ${operationOf(args)})`
      : `git ${withoutConfig(args).slice(0, 3).join(' ')} : ${firstLines(stderr) || `code ${exitCode}`}`)
    this.name = 'GitError'
  }
}

/** GH482 — arguments sans les paires `-c clé=valeur` (proxy, CA…) : ni bruit ni valeur de config dans le message. */
function withoutConfig(args: readonly string[]): string[] {
  const out: string[] = []
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '-c') { i++; continue }
    out.push(args[i])
  }
  return out
}

/** Sous-commande git d'une liste d'arguments (`-c clé=valeur` ignoré) : `fetch`, `ls-remote`… */
function operationOf(args: readonly string[]): string {
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '-c') { i++; continue }
    if (!args[i].startsWith('-')) return args[i]
  }
  return 'git'
}

/**
 * Fusion qui laisse des conflits (`merge-tree`, GH37) : `kind` `conflict`, chemins dédoublonnés.
 * Les appelants (éditeur de fusion) lisent `paths` ; l'arbre de travail n'a pas été touché.
 */
export class MergeConflictError extends GitError {
  constructor(readonly paths: string[]) {
    super('conflict', ['merge-tree'], 1, `CONFLICT (content): ${paths.join(', ')}`)
    this.name = 'MergeConflictError'
  }
}

/** Premières lignes utiles du stderr ; « Cloning into '<chemin local>'... » (GH482) n'explique rien. */
function firstLines(s: string): string {
  return s.split(/\r?\n/).filter(l => l.trim() && !/^Cloning into /.test(l)).slice(0, 4).join(' | ')
}

const RULES: [GitErrorKind, RegExp][] = [
  ['lock', /index\.lock': File exists|Unable to create '.*\.lock'|cannot lock ref .*is at .* but expected|Another git process seems to be running/i],
  ['local-changes', /Your local changes to the following files would be overwritten|untracked working tree files would be (overwritten|removed)/i],
  ['conflict', /CONFLICT \(|Automatic merge failed|Merge conflict in/i],
  ['non-fast-forward', /\[rejected\].*\((non-fast-forward|fetch first)\)|Updates were rejected because|Not possible to fast-forward|non-fast-forward/i],
  ['auth', /Authentication failed|could not read Username|could not read Password|HTTP Basic: Access denied|Permission denied \(publickey|returned error: 40[13]|terminal prompts disabled|Invalid username or (password|token)/i],
  ['timeout', /timed out|Operation too slow|Connection timed out/i],
  ['network', /Could not resolve host|Failed to connect|Connection refused|Could not resolve hostname|Network is unreachable|unable to access '.*': (Couldn't|Could not|Recv failure|SSL)|Connection reset|No route to host|Could not read from remote repository|The remote end hung up unexpectedly/i],
  ['not-found', /not a valid object name|unknown revision|bad revision|did not match any file|pathspec '.*' did not match|couldn't find remote ref|Not a valid object name|does not exist|Needed a single revision|repository '.*' not found|not a git repository/i],
]

export function classifyGitError(stderr: string): GitErrorKind {
  for (const [kind, re] of RULES) if (re.test(stderr)) return kind
  return 'other'
}

export function isGitError(err: unknown, kind?: GitErrorKind): err is GitError {
  return err instanceof GitError && (kind === undefined || err.kind === kind)
}
