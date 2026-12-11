import { spawn } from 'child_process'
import { afterAll, afterEach, describe, expect, it } from 'vitest'

import { closeAskpassServer, openAskpassSession, setAskpassSocketTimeoutForTests } from './askpass'
import { gitInstall } from './git-binary'
import { GitError } from './git-errors'

/**
 * GH482 — un échec du shim askpass doit s'expliquer dans le message affiché : git recopie la raison
 * écrite par le shim sur stderr, et le serveur ajoute ce qu'il a vu (demande reçue ou non, coupure au
 * délai). Sur un poste client sans journal, c'est la seule trace disponible.
 * Vérifié avec le git embarqué, comme GH448 : `git credential fill` interroge GIT_ASKPASS.
 */

const TEST_TIMEOUT_MS = 300

afterEach(() => { setAskpassSocketTimeoutForTests(10_000) })
afterAll(async () => { await closeAskpassServer() })

function credentialFill(env: Record<string, string>): Promise<{ code: number | null; stdout: string; stderr: string }> {
  return new Promise((resolve, reject) => {
    const child = spawn(gitInstall().gitExe, ['-c', 'credential.helper=', 'credential', 'fill'], {
      env: { ...process.env, GIT_TERMINAL_PROMPT: '0', ...env },
      windowsHide: true,
    })
    let stdout = ''
    let stderr = ''
    child.stdout.on('data', d => { stdout += d })
    child.stderr.on('data', d => { stderr += d })
    child.on('error', reject)
    child.on('close', code => resolve({ code, stdout, stderr }))
    child.stdin.end('protocol=https\nhost=example.test\n\n')
  })
}

describe('GH482 — diagnostic d\'un échec askpass', () => {
  it('serveur muet : le shim écrit la coupure au délai, git la recopie, le diagnostic la décrit', async () => {
    setAskpassSocketTimeoutForTests(TEST_TIMEOUT_MS)
    // Le résolveur ne rend jamais la main : la réponse ne vient pas, la connexion est coupée au délai.
    const session = await openAskpassSession(() => new Promise(() => undefined))
    try {
      const run = await credentialFill(session.env)
      expect(run.code).not.toBe(0)
      expect(run.stderr).toMatch(/unable to read askpass response/)
      expect(run.stderr).toMatch(/polenta-askpass: connexion fermée par Polenta sans réponse/)
      const diag = session.diagnostic()
      // git demande d'abord le nom d'utilisateur : c'est cette demande qui est coupée.
      expect(diag).toMatch(/username : connexion coupée au délai de 300 ms/)
      expect(diag).not.toMatch(/aucune demande reçue/)
    } finally {
      session.revoke()
    }
  }, 30_000)

  it('shim qui ne joint jamais le serveur : aucune demande reçue, et le shim dit pourquoi', async () => {
    const session = await openAskpassSession(async () => ({ username: 'alice', password: 'pw' }))
    try {
      // Pipe absent : le shim ne peut pas se connecter, il l\'écrit sur stderr.
      const env = { ...session.env, POLENTA_ASKPASS_PIPE: '\\\\.\\pipe\\polenta-askpass-absent-gh482' }
      const run = await credentialFill(env)
      expect(run.code).not.toBe(0)
      expect(run.stderr).toMatch(/polenta-askpass: connexion au serveur d'identifiants de Polenta impossible/)
      expect(session.diagnostic()).toBe('diagnostic askpass : aucune demande reçue du shim')
    } finally {
      session.revoke()
    }
  }, 30_000)

  it('réponse fournie : la trace indique fourni, sans jamais contenir le mot de passe', async () => {
    const session = await openAskpassSession(async () => ({ username: 'alice', password: 'secret-gh482' }))
    try {
      const run = await credentialFill(session.env)
      expect(run.stdout).toContain('password=secret-gh482')
      const diag = session.diagnostic()
      expect(diag).toMatch(/username : fourni/)
      expect(diag).toMatch(/password : fourni/)
      expect(diag).not.toContain('secret-gh482')
      expect(diag).not.toContain('alice')
    } finally {
      session.revoke()
    }
  }, 30_000)

  it('aucun identifiant pour l\'hôte : la trace le dit (la réponse vide n\'est pas un échec du shim)', async () => {
    const session = await openAskpassSession(async () => null)
    try {
      await credentialFill(session.env)
      expect(session.diagnostic()).toMatch(/username : aucun identifiant pour cet hôte/)
    } finally {
      session.revoke()
    }
  }, 30_000)
})

describe('GH482 — message d\'erreur git', () => {
  it('ne montre ni la ligne « Cloning into » ni la config -c (proxy, CA)', () => {
    const err = new GitError(
      'other',
      ['-c', 'http.proxy=http://127.0.0.1:9000', 'clone', '--progress', '--', 'https://h/x.git', 'C:/w/VE22B'],
      128,
      "Cloning into 'C:/w/VE22B'...\nerror: unable to read askpass response from 'askpass.sh'\nfatal: could not read Password",
    )
    expect(err.message).toBe("git clone --progress -- : error: unable to read askpass response from 'askpass.sh' | fatal: could not read Password")
    expect(err.message).not.toMatch(/Cloning into|127\.0\.0\.1/)
  })
})
