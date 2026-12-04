import { randomBytes } from 'crypto'
import * as fs from 'fs'
import * as net from 'net'
import * as os from 'os'
import * as path from 'path'

/**
 * GH337 — identifiants des opérations réseau git (design §6).
 *
 * Le process hôte (main Electron ou serveur web) ouvre un serveur sur un pipe nommé (Windows) ou une
 * socket unix `0600` (ailleurs). Chaque opération réseau reçoit un jeton à usage limité, qui mène à
 * une fonction de résolution des identifiants (`auth.getHttpsCredentials`). Le processus git ne reçoit
 * que le chemin du pipe et le jeton : jamais le PAT, qui n'entre pas dans son environnement.
 *
 * Git appelle `GIT_ASKPASS` avec l'invite (`Username for 'https://…': ` / `Password for …`) ; le shim
 * (`askpass/askpass.sh` → `askpass/askpass.js`) envoie `{ nonce, prompt }` au serveur, qui répond la
 * valeur. Jeton inconnu, révoqué ou invite non reconnue : réponse vide, git échoue en `auth`.
 */

export interface AskpassCredentials { username: string; password: string }
/** Résout les identifiants pour une invite (`prompt` : texte exact demandé par git). */
export type CredentialResolver = (prompt: string) => Promise<AskpassCredentials | null>

/** Nombre maximal de réponses données pour un jeton d'opération (username + password, avec une marge de reprise). */
const MAX_ANSWERS_PER_TOKEN = 6

/** Délai d'une connexion du shim, de l'acceptation à la réponse (réglable pour les tests). */
let socketTimeoutMs = 10_000

/**
 * GH482 — trace d'une demande reçue pour un jeton, pour expliquer un échec de git (« unable to read
 * askpass response ») : jamais la valeur, seulement le type d'invite, les durées et l'issue.
 * `waitMs` : de l'acceptation de la connexion à la lecture de la demande ; `resolveMs` : lecture des
 * identifiants (`null` tant qu'elle n'est pas finie).
 */
interface RequestTrace {
  prompt: 'username' | 'password' | 'autre'
  at: number
  waitMs: number
  resolveMs: number | null
  outcome: 'pending' | 'answered' | 'empty' | 'cut'
}
/** Traces gardées par jeton (le terminal en reçoit sans limite). */
const MAX_TRACES = 10

/** Jeton : `limit` = réponses maximales (`Infinity` pour le terminal, borné par la durée de la session). */
interface TokenEntry { resolve: CredentialResolver; answers: number; limit: number; traces: RequestTrace[] }

const tokens = new Map<string, TokenEntry>()
/**
 * GH482 — connexions coupées au délai avant que leur demande soit lue (jeton inconnu à ce moment) :
 * horodatages, comptés par chaque session ouverte avant eux. Signe d'un process hôte trop occupé.
 */
let cutBeforeRequest: number[] = []
let server: net.Server | null = null
let endpoint: string | null = null
let starting: Promise<string> | null = null
let scratchDir: string | null = null

/** Dossier des shims (`askpass.sh`, `askpass.js`) : resources packagées, sinon sources (dev, tests). */
export function askpassDir(): string {
  const candidates: string[] = []
  if (process.resourcesPath) candidates.push(path.join(process.resourcesPath, 'git', 'askpass'))
  // GH337 P1 — serveur web (Docker) : pas de process.resourcesPath ; POLENTA_WEB_RESOURCES_DIR (`/app/resources`
  // dans l'image) porte les shims copiés au build (voir Dockerfile.web).
  const webResources = process.env.POLENTA_WEB_RESOURCES_DIR
  if (webResources) candidates.push(path.join(webResources, 'git', 'askpass'))
  let dir = __dirname
  for (let i = 0; i < 6; i++) {
    candidates.push(path.join(dir, 'git', 'askpass'), path.join(dir, 'src', 'main', 'git', 'askpass'))
    const parent = path.dirname(dir)
    if (parent === dir) break
    dir = parent
  }
  const found = candidates.find(c => fs.existsSync(path.join(c, 'askpass.js')))
  if (!found) throw new Error('Shim askpass introuvable (git/askpass/askpass.js)')
  return found
}

/** Adresse du serveur : pipe nommé sous Windows, socket unix `0600` dans un dossier privé ailleurs. */
function listen(): Promise<string> {
  const name = randomBytes(12).toString('hex')
  const where = process.platform === 'win32'
    ? `\\\\.\\pipe\\polenta-askpass-${name}`
    : path.join(scratchDir ??= fs.mkdtempSync(path.join(os.tmpdir(), 'polenta-askpass-')), `${name}.sock`)
  return new Promise((resolve, reject) => {
    const srv = net.createServer(handleConnection)
    srv.once('error', reject)
    srv.listen(where, () => {
      srv.removeListener('error', reject)
      if (process.platform !== 'win32') fs.chmodSync(where, 0o600)
      server = srv
      endpoint = where
      resolve(where)
    })
  })
}

async function ensureServer(): Promise<string> {
  if (endpoint) return endpoint
  starting ??= listen().finally(() => { starting = null })
  return starting
}

function handleConnection(sock: net.Socket): void {
  const acceptedAt = Date.now()
  let buf = ''
  let answered = false
  let trace: RequestTrace | null = null
  sock.setEncoding('utf8')
  sock.setTimeout(socketTimeoutMs, () => {
    if (!answered) {
      const now = Date.now()
      cutBeforeRequest = cutBeforeRequest.filter(t => now - t < 3_600_000).slice(-50)
      cutBeforeRequest.push(now)
    } else if (trace?.outcome === 'pending') {
      trace.outcome = 'cut'
    }
    sock.destroy()
  })
  sock.on('data', (chunk: string) => {
    if (answered) return
    buf += chunk
    const nl = buf.indexOf('\n')
    if (nl < 0 || buf.length > 4096) return
    answered = true
    void answer(buf.slice(0, nl), Date.now() - acceptedAt, t => { trace = t })
      .then(value => sock.end(JSON.stringify({ value }) + '\n'), () => sock.end(JSON.stringify({ value: '' }) + '\n'))
  })
  sock.on('error', () => undefined)
}

/**
 * Réponse à une invite : `Username…` → login, `Password…` → mot de passe ; sinon, rien. Une demande
 * portant un jeton valide laisse une trace (GH482), passée à `onTrace` pour le délai de la connexion.
 */
async function answer(line: string, waitMs: number, onTrace: (t: RequestTrace) => void): Promise<string> {
  let req: { nonce?: unknown; prompt?: unknown }
  try { req = JSON.parse(line) } catch { return '' }
  const entry = typeof req.nonce === 'string' ? tokens.get(req.nonce) : undefined
  if (!entry || entry.answers >= entry.limit) return ''
  entry.answers++
  const prompt = typeof req.prompt === 'string' ? req.prompt.trim() : ''
  const kind = /^username\b/i.test(prompt) ? 'username' : /^password\b/i.test(prompt) ? 'password' : 'autre'
  const trace: RequestTrace = { prompt: kind, at: Date.now(), waitMs, resolveMs: null, outcome: 'pending' }
  entry.traces.push(trace)
  if (entry.traces.length > MAX_TRACES) entry.traces.shift()
  onTrace(trace)
  const settle = (outcome: 'answered' | 'empty') => { if (trace.outcome === 'pending') trace.outcome = outcome }
  if (kind === 'autre') {
    settle('empty')
    return ''
  }
  const creds = await entry.resolve(prompt).catch(() => null)
  trace.resolveMs = Date.now() - trace.at
  settle(creds ? 'answered' : 'empty')
  if (!creds) return ''
  return kind === 'username' ? creds.username : creds.password
}

/** GH482 — une demande, en clair : « password : coupée au délai de 10 s, identifiants en lecture depuis 10 002 ms ». */
function describeTrace(t: RequestTrace, now: number): string {
  const wait = `demande lue ${t.waitMs} ms après la connexion`
  const read = t.resolveMs === null ? `identifiants en lecture depuis ${now - t.at} ms` : `identifiants lus en ${t.resolveMs} ms`
  switch (t.outcome) {
    case 'answered': return `${t.prompt} : fourni (${wait}, ${read})`
    case 'empty': return `${t.prompt} : aucun identifiant pour cet hôte (${wait}, ${read})`
    case 'cut': return `${t.prompt} : connexion coupée au délai de ${socketTimeoutMs} ms (${wait}, ${read})`
    case 'pending': return `${t.prompt} : réponse en attente (${wait}, ${read})`
  }
}

/**
 * Hôte de l'invite de git : `Password for 'https://user@host': ` → `host` (sans port ni identifiant).
 * `null` si l'invite ne vise pas une URL http(s) (passphrase SSH, invite inconnue).
 */
export function hostFromPrompt(prompt: string): string | null {
  const m = /^(?:username|password) for '(https?:\/\/[^']+)'/i.exec(prompt.trim())
  if (!m) return null
  try {
    return new URL(m[1]).hostname || null
  } catch {
    return null
  }
}

/**
 * Hôte d'une URL de remote (`https://user@host:port/…`, `ssh://…`, `user@host:chemin` façon scp) : sans
 * schéma, sans identifiant, sans port. `null` pour un chemin local ou une URL sans hôte.
 */
export function hostFromRemoteUrl(url: string): string | null {
  const u = url.trim()
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(u)) {
    try {
      return new URL(u).hostname || null
    } catch {
      return null
    }
  }
  if (/^[a-z]:[\\/]/i.test(u)) return null // chemin Windows (C:\…)
  const m = /^(?:[^@/\\]+@)?([^:/\\]+):/.exec(u)
  return m ? m[1].toLowerCase() : null
}

/**
 * Résolveur d'une session terminal (§6) : l'hôte est lu dans l'invite, puis `lookup` (le compte connecté
 * pour cet hôte, `auth.getHttpsCredentials`) répond. Hôte absent, hors de `allowedHosts` (hôtes des
 * remotes du dépôt ouvert dans le terminal) ou sans identifiants : `null`, sans appeler `lookup`.
 */
export function terminalCredentials(
  lookup: (remote: string) => Promise<AskpassCredentials | null>,
  allowedHosts: ReadonlySet<string>,
): CredentialResolver {
  return async prompt => {
    const host = hostFromPrompt(prompt)
    if (!host || !allowedHosts.has(host)) return null
    return lookup(`https://${host}`)
  }
}

export interface AskpassSession {
  /** Variables à passer au processus git (jamais l'identifiant lui-même). */
  env: Record<string, string>
  /** Révoque le jeton : toute invite ultérieure reçoit une réponse vide. */
  revoke(): void
  /**
   * GH482 — ce que le serveur a vu pour ce jeton, en une ligne, à joindre à l'erreur de git quand le
   * shim a échoué : demandes reçues (ou aucune), durées, coupures au délai. Jamais d'identifiant.
   */
  diagnostic(): string
}

/**
 * Ouvre une session d'identifiants. `resolve` est appelé à chaque invite (lazy : rien n'est lu si git
 * n'en a pas besoin). `operation` : une opération réseau, `revoke()` à sa fin. `terminal` : la session
 * du terminal, `revoke()` à sa fermeture. Le terminal garde `ssh` interactif : pas de `SSH_ASKPASS`.
 * `ELECTRON_RUN_AS_NODE` n'est pas dans l'environnement : le shim le pose pour son seul processus.
 */
export async function openAskpassSession(resolve: CredentialResolver, kind: 'operation' | 'terminal' = 'operation'): Promise<AskpassSession> {
  const where = await ensureServer()
  const nonce = randomBytes(32).toString('hex')
  const openedAt = Date.now()
  const entry: TokenEntry = { resolve, answers: 0, limit: kind === 'terminal' ? Infinity : MAX_ANSWERS_PER_TOKEN, traces: [] }
  tokens.set(nonce, entry)
  const dir = askpassDir()
  const env: Record<string, string> = {
    POLENTA_ASKPASS_PIPE: where,
    POLENTA_ASKPASS_NONCE: nonce,
    // GH448 — git exécute GIT_ASKPASS directement, sans shell (comme ssh pour SSH_ASKPASS) : chemin brut,
    // jamais cité — des guillemets feraient partie du nom de fichier (« cannot spawn … Permission denied »).
    // Un chemin avec espace (profil « Jean Dupont ») passe tel quel. POLENTA_ASKPASS_JS est cité par le shim.
    GIT_ASKPASS: path.join(dir, 'askpass.sh'),
    POLENTA_NODE: process.execPath,
    POLENTA_ASKPASS_JS: path.join(dir, 'askpass.js'),
  }
  if (kind === 'operation') env.SSH_ASKPASS = path.join(dir, 'askpass.sh')
  return {
    env,
    revoke: () => { tokens.delete(nonce) },
    diagnostic: () => {
      const now = Date.now()
      const parts = entry.traces.length ? entry.traces.map(t => describeTrace(t, now)) : ['aucune demande reçue du shim']
      const cut = cutBeforeRequest.filter(t => t >= openedAt).length
      if (cut) parts.push(`${cut} connexion(s) coupée(s) au délai de ${socketTimeoutMs} ms avant lecture de la demande`)
      return `diagnostic askpass : ${parts.join(' ; ')}`
    },
  }
}

/** Tests : délai d'une connexion du shim (10 s par défaut). Renvoie l'ancienne valeur. */
export function setAskpassSocketTimeoutForTests(ms: number): number {
  const previous = socketTimeoutMs
  socketTimeoutMs = ms
  return previous
}

/** Nombre de jetons encore valides (tests, diagnostic). */
export function activeAskpassTokens(): number {
  return tokens.size
}

/** Arrête le serveur d'identifiants (fermeture de l'application ou du serveur web). */
export function closeAskpassServer(): Promise<void> {
  tokens.clear()
  cutBeforeRequest = []
  const srv = server
  server = null
  endpoint = null
  if (!srv) return Promise.resolve()
  return new Promise(resolve => {
    srv.close(() => {
      if (scratchDir) fs.rmSync(scratchDir, { recursive: true, force: true })
      scratchDir = null
      resolve()
    })
  })
}
