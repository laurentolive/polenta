import * as fsP from 'fs/promises'
import * as os from 'os'
import * as path from 'path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { Requirement, TestCase } from '@polenta/types'
import { GitService } from './git.service'
import { RepoWatcherService } from './repo-watcher.service'
import { RequirementsIndexService } from './requirements-index.service'
import { TestsIndexService } from './tests-index.service'

// GH490 — une écriture faite hors de l'app (serveur MCP, éditeur, script) doit être relue par les
// index du main sans redémarrage. Sous Windows, le watcher passait le chemin en forme OS
// (`requirements\SYS-0001.yaml`) et les index, qui comparent `requirements/`, ne s'oubliaient pas.
// Vrai watcher chokidar sur un dossier temporaire ; les fichiers sont écrits avec `fs`, sans service.

let dir: string
let git: GitService
let reqIndex: RequirementsIndexService
let testsIndex: TestsIndexService
let watcher: RepoWatcherService

const req = (title: string): Requirement => ({
  id: 'SYS-0001', projectId: '', branchId: '', objectTypeRef: 'root::exigence', title,
  status: 'draft', version: 1, fields: {}, jiraLinks: [],
} as unknown as Requirement)

const test = (title: string): TestCase => ({
  id: 'TEST-0001', projectId: '', branchId: '', objectTypeRef: 'root::test', title,
  status: 'draft', version: 1, fields: {}, jiraLinks: [], steps: [],
} as unknown as TestCase)

/** Écriture directe sur disque, comme le ferait un process externe. */
const writeExternally = async (rel: string, content: unknown) => {
  const abs = path.join(dir, ...rel.split('/'))
  await fsP.mkdir(path.dirname(abs), { recursive: true })
  await fsP.writeFile(abs, JSON.stringify(content), 'utf-8') // JSON est du YAML valide
}

/** Le watcher chokidar est prêt quand il remonte un premier fichier sentinelle. */
const watcherReady = async () => {
  const seen: string[] = []
  const off = watcher.onFileChange((_repo, rel) => { seen.push(rel) })
  await vi.waitFor(async () => {
    await fsP.writeFile(path.join(dir, `sentinel-${seen.length}-${Date.now()}.txt`), 'x')
    expect(seen.length).toBeGreaterThan(0)
  }, { timeout: 10_000, interval: 500 })
  off()
}

beforeEach(async () => {
  dir = await fsP.mkdtemp(path.join(os.tmpdir(), 'gh490-'))
  git = new GitService()
  reqIndex = new RequirementsIndexService(git)
  testsIndex = new TestsIndexService(git)
  watcher = new RepoWatcherService(reqIndex, testsIndex)
  await writeExternally('requirements/SYS-0001.yaml', req('Avant'))
  await writeExternally('tests/TEST-0001.yaml', test('Avant'))
  watcher.watch(dir)
  await watcherReady()
})

afterEach(async () => {
  watcher.unwatchAll()
  await fsP.rm(dir, { recursive: true, force: true })
})

describe('GH490 — écriture hors app relue sans redémarrage', () => {
  it('exigence modifiée sur disque : l\'index la relit', async () => {
    expect((await reqIndex.findById(dir, 'SYS-0001'))?.title).toBe('Avant')
    await writeExternally('requirements/SYS-0001.yaml', req('Après'))
    await vi.waitFor(async () => {
      expect((await reqIndex.findById(dir, 'SYS-0001'))?.title).toBe('Après')
    }, { timeout: 10_000, interval: 200 })
  })

  it('exigence créée sur disque : la liste la contient', async () => {
    expect(await reqIndex.findAll(dir)).toHaveLength(1)
    await writeExternally('requirements/SYS-0002.yaml', { ...req('Nouvelle'), id: 'SYS-0002' })
    await vi.waitFor(async () => {
      expect((await reqIndex.findAll(dir)).map(r => r.id).sort()).toEqual(['SYS-0001', 'SYS-0002'])
    }, { timeout: 10_000, interval: 200 })
  })

  it('test modifié sur disque : l\'index le relit', async () => {
    expect((await testsIndex.findById(dir, 'TEST-0001'))?.title).toBe('Avant')
    await writeExternally('tests/TEST-0001.yaml', test('Après'))
    await vi.waitFor(async () => {
      expect((await testsIndex.findById(dir, 'TEST-0001'))?.title).toBe('Après')
    }, { timeout: 10_000, interval: 200 })
  })

  it('chemin transmis aux index et aux abonnés en séparateurs posix', async () => {
    const toIndex = vi.spyOn(reqIndex, 'invalidateFile')
    const toListeners: string[] = []
    watcher.onFileChange((_repo, rel) => { toListeners.push(rel) })
    await writeExternally('requirements/SYS-0001.yaml', req('Encore'))
    await vi.waitFor(() => {
      expect(toIndex).toHaveBeenCalledWith(dir, 'requirements/SYS-0001.yaml')
      expect(toListeners).toContain('requirements/SYS-0001.yaml')
    }, { timeout: 10_000, interval: 200 })
  })
})
