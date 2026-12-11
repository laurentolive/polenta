import * as fsP from 'fs/promises'
import * as os from 'os'
import * as path from 'path'
import { execFile } from 'child_process'
import { promisify } from 'util'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { AuthService } from './auth.service'
import { SyncService } from './sync.service'

/** GH480 — « À publier » : `SyncService.publishChanges`, sur de vrais repos git temporaires (U7–U12). */

const execFileAsync = promisify(execFile)
const AUTHOR = { name: 'Testeur', email: 't@x' }

let tmp: string
let origin: string
let repo: string
let colleague: string
let sync: SyncService

async function run(dir: string, ...args: string[]) {
  const { stdout } = await execFileAsync('git', ['-c', 'user.name=Testeur', '-c', 'user.email=t@x', ...args], { cwd: dir })
  return stdout.trim()
}

async function write(rel: string, content: string | Buffer, dir = repo) {
  await fsP.mkdir(path.dirname(path.join(dir, rel)), { recursive: true })
  await fsP.writeFile(path.join(dir, rel), content)
}

const headSha = () => run(repo, 'rev-parse', 'HEAD')

/** Vue de « À publier » réduite à chemin / marqueur, triée comme le service. */
async function publishedPaths(integration = 'main') {
  return (await sync.publishChanges(repo, integration)).files.map(f => `${f.marker} ${f.path}`)
}

beforeEach(async () => {
  tmp = await fsP.mkdtemp(path.join(os.tmpdir(), 'polenta-gh480-'))
  origin = path.join(tmp, 'origin.git')
  repo = path.join(tmp, 'repo')
  colleague = path.join(tmp, 'colleague')
  await run(tmp, 'init', '--bare', '-b', 'main', origin)
  await run(tmp, 'clone', origin, repo)
  await run(repo, 'checkout', '-b', 'main')
  await run(repo, 'config', 'core.autocrlf', 'false')
  await write('requirements/SYS-0003.yaml', 'title: a\n')
  await write('requirements/SYS-0007.yaml', 'title: b\n')
  await write('tests/TEST-0002.yaml', 'title: c\n')
  await run(repo, 'add', '-A')
  await run(repo, 'commit', '-m', 'init')
  await run(repo, 'push', '-u', 'origin', 'main')
  await run(tmp, 'clone', origin, colleague)
  await run(colleague, 'config', 'core.autocrlf', 'false')
  const auth = {
    getAuthor: async () => AUTHOR, getHttpsCredentials: async () => null, isAccessRevoked: () => false,
  } as unknown as AuthService
  sync = new SyncService(auth)
})

afterEach(async () => {
  vi.restoreAllMocks()
  await fsP.rm(tmp, { recursive: true, force: true })
})

describe('publishChanges — « À publier » (GH480)', () => {
  it('U7 — scénario de la spec §5.1 : commit non fusionné + disque + collègue sur l\'intégration', async () => {
    await run(repo, 'checkout', '-b', 'dev-auto')
    await write('requirements/SYS-0003.yaml', 'title: a modifié\nstatement: x\n')
    await run(repo, 'add', '-A')
    await run(repo, 'commit', '-m', 'SYS-0003')
    await write('requirements/SYS-0007.yaml', 'title: b modifié\n')
    await fsP.rm(path.join(repo, 'tests/TEST-0002.yaml'))
    // Le collègue publie SYS-0010 sur l'intégration : absent de notre branche, donc absent de la liste.
    await write('requirements/SYS-0010.yaml', 'title: collègue\n', colleague)
    await run(colleague, 'add', '-A')
    await run(colleague, 'commit', '-m', 'collègue SYS-0010')
    await run(colleague, 'push', 'origin', 'main')
    await run(repo, 'fetch', 'origin')

    const result = await sync.publishChanges(repo, 'main')
    expect(result.base).toBe(await run(repo, 'rev-parse', 'main'))
    // Trié par chemin.
    expect(result.files.map(f => `${f.marker} ${f.path}`)).toEqual([
      'M requirements/SYS-0003.yaml',
      'M requirements/SYS-0007.yaml',
      'D tests/TEST-0002.yaml',
    ])
    expect(result.files.find(f => f.path === 'tests/TEST-0002.yaml')).toMatchObject({ added: 0, removed: 1 })
    expect(result.files.find(f => f.path === 'requirements/SYS-0007.yaml')).toMatchObject({ added: 1, removed: 1 })
  })

  it('U8 — fichier non suivi : A, lignes comptées', async () => {
    await write('requirements/SYS-0020.yaml', 'a\nb\n')
    expect(await publishedPaths()).toEqual(['A requirements/SYS-0020.yaml'])
    const [file] = (await sync.publishChanges(repo, 'main')).files
    expect(file).toMatchObject({ added: 2, removed: 0 })
  })

  it('U9 — modification annulée (contenu revenu à celui de la base) : absente', async () => {
    await write('requirements/SYS-0007.yaml', 'title: modifié\n')
    expect(await publishedPaths()).toEqual(['M requirements/SYS-0007.yaml'])
    await write('requirements/SYS-0007.yaml', 'title: b\n')
    expect(await publishedPaths()).toEqual([])
  })

  it('U10 — sur l\'intégration sans commit d\'avance : seule la modification non commitée', async () => {
    await write('requirements/SYS-0003.yaml', 'title: a\nplus\n')
    expect(await publishedPaths()).toEqual(['M requirements/SYS-0003.yaml'])
  })

  it('U11 — intégration introuvable : comparaison à HEAD, seules les modifications non commitées', async () => {
    await run(repo, 'checkout', '-b', 'dev-auto')
    await write('requirements/SYS-0003.yaml', 'title: committed\n')
    await run(repo, 'add', '-A')
    await run(repo, 'commit', '-m', 'commit non fusionné')
    await write('requirements/SYS-0007.yaml', 'title: disque\n')
    const result = await sync.publishChanges(repo, 'branche-inexistante')
    expect(result.base).toBeNull()
    expect(result.files.map(f => `${f.marker} ${f.path}`)).toEqual(['M requirements/SYS-0007.yaml'])
  })

  it('U11b — dépôt sans commit : tout le contenu est nouveau', async () => {
    const empty = path.join(tmp, 'vide')
    await fsP.mkdir(empty)
    await run(empty, 'init', '-b', 'main')
    await write('requirements/R1.yaml', 'a\n', empty)
    const result = await sync.publishChanges(empty, 'main')
    expect(result).toEqual({ base: null, files: [{ path: 'requirements/R1.yaml', marker: 'A', added: 1, removed: 0 }] })
  })

  it('U12 — fichier binaire modifié : lignes non comptées (null)', async () => {
    await write('requirements/BIN.bin', Buffer.from([0, 1, 2, 3]))
    await run(repo, 'add', '-A')
    await run(repo, 'commit', '-m', 'binaire')
    await write('requirements/BIN.bin', Buffer.from([0, 9, 9, 9, 9]))
    const [file] = (await sync.publishChanges(repo, 'main')).files
    expect(file).toMatchObject({ path: 'requirements/BIN.bin', marker: 'M', added: null, removed: null })
  })

  it('lecture seule : aucun commit ni changement de HEAD', async () => {
    await write('requirements/SYS-0007.yaml', 'title: modifié\n')
    const before = await headSha()
    await sync.publishChanges(repo, 'main')
    expect(await headSha()).toBe(before)
  })
})
