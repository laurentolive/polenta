import * as fs from 'fs'
import * as fsP from 'fs/promises'
import * as os from 'os'
import * as path from 'path'
import * as yaml from 'js-yaml'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { TestRepo } from '../git/test-repo.test-util'
import { GitService } from './git.service'
import { createMcpContainer, type McpContainer } from '../../mcp-server/container'
import { detectWorkspaceDir } from '../../mcp-server/workspace-detect'
import { registerSchemaMutationTools } from '../../mcp-server/tools/schema-mutation.tools'

// GH488 — serveur MCP ouvert sur le repo produit d'un workspace : les outils de modification du
// schéma écrivent dans le schema.yaml d'un composant en repo séparé, désigné par `component` ou par
// un `nodeName` égal à son nom de montage. Même montage que GH447 (PH2 : produit + `comp-hmi`).

const status = [{ name: 'draft' }, { name: 'review' }, { name: 'approved', isApproval: true }]
const PRODUCT_SCHEMA = {
  version: 1,
  linkTypes: [],
  nodes: [{
    name: 'root', label: 'Produit', objectTypes: [
      { name: 'PRODUCT_REQ', label: 'Exigence produit', prefix: 'PRODUCT_REQ', category: 'requirement', fields: [], statuses: status },
    ],
  }],
}
const COMPONENT_SCHEMA = {
  version: 1,
  linkTypes: [],
  nodes: [{
    name: 'root', label: 'HMI', objectTypes: [
      { name: 'HMI_PH2_REQ', label: 'Exigence HMI', prefix: 'HMI_PH2_REQ', category: 'requirement', fields: [], statuses: status },
    ],
  }],
}

type Handler = (args: Record<string, unknown>) => Promise<{ isError?: boolean; content: Array<{ text: string }> }>

let ws: string
let produit: string
let comp: string
let mcp: McpContainer
let tools: Record<string, Handler>

async function call<T = any>(name: string, args: Record<string, unknown>): Promise<T> { // eslint-disable-line @typescript-eslint/no-explicit-any
  const res = await tools[name](args)
  if (res.isError) throw new Error(res.content[0].text)
  return JSON.parse(res.content[0].text) as T
}
async function refused(name: string, args: Record<string, unknown>): Promise<string> {
  const res = await tools[name](args)
  expect(res.isError).toBe(true)
  return res.content[0].text
}

const schemaFile = (repo: string) => path.join(repo, '.polenta', 'schema.yaml')
interface SchemaOnDisk {
  nodes: Array<{ name: string; objectTypes: Array<{ name: string; label?: string; fields: Array<{ name: string }>; statuses: Array<{ name: string }> }> }>
  linkTypes: Array<{ name: string }>
}
const readSchema = (repo: string) => yaml.load(fs.readFileSync(schemaFile(repo), 'utf-8')) as SchemaOnDisk
const compType = () => readSchema(comp).nodes[0].objectTypes[0]

function treeNode(name: string, children: unknown[] = []) {
  return { name, repoPath: name, url: '', pin: '', isInterface: false, children, label: name }
}

async function initRepo(dir: string, schema: unknown) {
  const repo = await TestRepo.init(dir, 'main')
  await repo.setConfig('user.name', 'Alice')
  await repo.setConfig('user.email', 'a@x')
  await new GitService().writeYaml(dir, '.polenta/schema.yaml', schema)
  await repo.commitAll('schéma')
  return repo
}

let productSchemaBefore: string

beforeEach(async () => {
  ws = await fsP.mkdtemp(path.join(os.tmpdir(), 'gh488-'))
  produit = path.join(ws, 'produit')
  comp = path.join(ws, 'comp-hmi')
  await initRepo(produit, PRODUCT_SCHEMA)
  const compRepo = await initRepo(comp, COMPONENT_SCHEMA)
  await fsP.mkdir(path.join(ws, '.polenta'), { recursive: true })
  await fsP.writeFile(path.join(ws, '.polenta', 'workspace.yaml'), yaml.dump({ rootRepo: 'produit' }))
  await fsP.writeFile(path.join(ws, '.polenta', 'tree.cache.yaml'), yaml.dump({
    rootRepoHeadSha: '', generatedAt: new Date().toISOString(),
    nodes: [treeNode('produit'), treeNode('comp-hmi')],
    logicalTree: treeNode('produit', [treeNode('comp-hmi')]),
  }))
  const setup = createMcpContainer(produit)
  for (const title of ['A', 'B']) {
    await setup.requirements.create(comp, { objectTypeRef: 'root::HMI_PH2_REQ', title, fields: {} } as never)
  }
  await compRepo.commitAll('objets')

  // Comme le `.mcp.json` généré : `--repo .` seul, workspace détecté (GH447).
  mcp = createMcpContainer(produit, detectWorkspaceDir(produit), 'alice')
  tools = {}
  const server = { registerTool: (name: string, _def: unknown, handler: Handler) => { tools[name] = handler } } as never
  registerSchemaMutationTools(server, mcp)
  productSchemaBefore = fs.readFileSync(schemaFile(produit), 'utf-8')
})

afterEach(async () => {
  await fsP.rm(ws, { recursive: true, force: true })
})

const productUntouched = () => expect(fs.readFileSync(schemaFile(produit), 'utf-8')).toBe(productSchemaBefore)
const field = { name: 'ecran', label: 'Écran', type: 'text' }

describe('GH488 — schéma d’un composant en repo séparé', () => {
  it('reproduction de l’issue : add_field avec nodeName = nom de montage écrit dans le composant', async () => {
    await call('add_field', { nodeName: 'comp-hmi', typeName: 'HMI_PH2_REQ', field })
    expect(compType().fields.map(f => f.name)).toEqual(['ecran'])
    productUntouched()
  })

  it('add_field avec component + nodeName root', async () => {
    await call('add_field', { component: 'comp-hmi', nodeName: 'root', typeName: 'HMI_PH2_REQ', field })
    expect(compType().fields.map(f => f.name)).toEqual(['ecran'])
    productUntouched()
  })

  it('add_status, update_object_type, add_object_type, add_link_type, add_component : dans le composant', async () => {
    await call('add_status', { component: 'comp-hmi', nodeName: 'root', typeName: 'HMI_PH2_REQ', status: { name: 'obsolete', isTerminal: true } })
    await call('update_object_type', { nodeName: 'comp-hmi', typeName: 'HMI_PH2_REQ', label: 'Exigence IHM' })
    await call('add_object_type', { nodeName: 'comp-hmi', objectType: { name: 'HMI_PH2_TEST', prefix: 'HMI_PH2_TEST', category: 'test' } })
    await call('add_link_type', { component: 'comp-hmi', linkType: { name: 'verifie', labelSourceToTarget: 'vérifie', labelTargetToSource: 'est vérifiée par' } })
    await call('add_component', { component: 'comp-hmi', name: 'afficheur', label: 'Afficheur' })
    const s = readSchema(comp)
    expect(s.nodes[0].objectTypes[0].statuses.map(x => x.name)).toEqual(['draft', 'review', 'approved', 'obsolete'])
    expect(s.nodes[0].objectTypes[0].label).toBe('Exigence IHM')
    expect(s.nodes[0].objectTypes.map(t => t.name)).toEqual(['HMI_PH2_REQ', 'HMI_PH2_TEST'])
    expect(s.linkTypes.map(l => l.name)).toEqual(['verifie'])
    expect(s.nodes.map(n => n.name)).toEqual(['root', 'afficheur'])
    productUntouched()
  })

  it('update_status (renommage) : objets du composant migrés, réponse = type du composant', async () => {
    const res = await call<{ type?: { name: string; statuses: Array<{ name: string }> }; migration: { migrated: string[] } }>(
      'update_status', { nodeName: 'comp-hmi', typeName: 'HMI_PH2_REQ', name: 'draft', to: 'brouillon' },
    )
    expect(res.type?.name).toBe('HMI_PH2_REQ')
    expect(res.type?.statuses.map(x => x.name)).toEqual(['brouillon', 'review', 'approved'])
    const req = yaml.load(fs.readFileSync(path.join(comp, 'requirements', 'HMI_PH2_REQ-0001.yaml'), 'utf-8')) as { status: string }
    expect(req.status).toBe('brouillon')
    productUntouched()
  })

  it('remove_status refusé tant qu’un objet du composant porte le statut', async () => {
    expect(await refused('remove_status', { component: 'comp-hmi', nodeName: 'root', typeName: 'HMI_PH2_REQ', name: 'draft' })).toContain('STATUS_IN_USE')
  })

  it('prefix unique sur tout le workspace (règle 10), dans les deux sens', async () => {
    expect(await refused('add_object_type', { nodeName: 'comp-hmi', objectType: { name: 'X', prefix: 'PRODUCT_REQ', category: 'requirement' } }))
      .toMatch(/PREFIX_TAKEN.*repo racine/)
    expect(await refused('add_object_type', { nodeName: 'root', objectType: { name: 'X', prefix: 'HMI_PH2_REQ', category: 'requirement' } }))
      .toMatch(/PREFIX_TAKEN.*comp-hmi/)
    productUntouched()
    expect(compType().name).toBe('HMI_PH2_REQ')
    expect(readSchema(comp).nodes[0].objectTypes).toHaveLength(1)
  })

  it('composant en lecture seule (HEAD détachée) : NODE_READONLY, rien d’écrit', async () => {
    const before = fs.readFileSync(schemaFile(comp), 'utf-8')
    await new TestRepo(comp).checkout('HEAD', { detach: true })
    expect(await refused('add_field', { nodeName: 'comp-hmi', typeName: 'HMI_PH2_REQ', field })).toContain('NODE_READONLY')
    expect(await refused('add_field', { component: 'comp-hmi', nodeName: 'root', typeName: 'HMI_PH2_REQ', field })).toContain('NODE_READONLY')
    expect(fs.readFileSync(schemaFile(comp), 'utf-8')).toBe(before)
  })

  it('composant inconnu : NODE_NOT_FOUND qui renvoie à get_schema', async () => {
    expect(await refused('add_field', { component: 'nope', nodeName: 'root', typeName: 'HMI_PH2_REQ', field }))
      .toMatch(/NODE_NOT_FOUND.*workspaceComponents/)
  })

  it('sans component ni nom de montage : repo ouvert, comme avant', async () => {
    const before = fs.readFileSync(schemaFile(comp), 'utf-8')
    await call('add_field', { nodeName: 'root', typeName: 'PRODUCT_REQ', field })
    const s = readSchema(produit)
    expect(s.nodes[0].objectTypes[0].fields.map(f => f.name)).toEqual(['ecran'])
    expect(fs.readFileSync(schemaFile(comp), 'utf-8')).toBe(before)
    expect(await refused('add_field', { nodeName: 'nope', typeName: 'PRODUCT_REQ', field })).toContain('NODE_NOT_FOUND')
  })
})
