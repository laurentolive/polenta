import * as fs from 'fs'
import * as path from 'path'
import { test, expect, type Page } from '@playwright/test'
import yaml from 'js-yaml'
import { setupSession } from './support/session'

/**
 * GH476 — élément choisi dans le panneau latéral alors qu'il est dans un dossier replié de la Vue
 * Excel ou de la Vue Document : les dossiers parents se déplient, la ligne (ou la carte) est montrée
 * et sélectionnée. Arbre : `f1` ⊃ { `n4`, `f1a` ⊃ { `n5` } }. Un repli manuel ensuite est respecté.
 */
const s = setupSession()

const TYPE = 'gh476_req'
const REF = `root::${TYPE}`
const LABEL = 'GH476 Exigence'
const COLS = ['section', 'name', 'id', 'status']
const objectIds: Record<string, string> = {}
let username = ''

const treeFile = () => path.join(s.project.localPath, '.polenta', 'trees', 'root', `${TYPE}.yaml`)
const grid = () => s.page.locator('[data-excel-grid]')
const row = (nodeId: string) => grid().locator(`tr[data-node-id="${nodeId}"]`)
const scroller = () => s.page.locator('[data-view-scroll]')
const card = (nodeId: string) => scroller().locator(`[data-node-id="${nodeId}"]`)
const press = (key: string) => s.page.keyboard.press(key)

async function openTable() {
  await s.openView('Exigences')
  const combo = s.page.locator('input.input-field.cursor-pointer').first()
  await combo.click()
  await combo.fill(LABEL)
  await combo.press('Enter')
  await s.page.getByTitle('Vue tableau').click()
  await expect(row('n1')).toBeVisible()
}

/** Replie le dossier `folderId` dans la Vue Excel (flèche ← sur sa ligne). */
async function collapseExcelFolder(folderId: string) {
  await grid().locator(`tr[data-node-id="${folderId}"] td[data-col="name"]`).click()
  await press('ArrowLeft')
}

/**
 * Clic dans le panneau latéral : déplie les dossiers `folders` qui ne le sont pas déjà (double-clic,
 * qui replierait un dossier déjà déplié par un test précédent), puis clique `nodeId`.
 */
async function pickInSidebar(nodeId: string, folders: string[]) {
  const chain = [...folders, nodeId]
  for (let i = 0; i < folders.length; i++) {
    if ((await s.page.locator(`[data-tree-node="${chain[i + 1]}"]`).count()) === 0) {
      await s.page.locator(`[data-tree-node="${chain[i]}"]`).dblclick()
    }
  }
  await s.page.locator(`[data-tree-node="${nodeId}"]`).click()
}

/** Contour du « goto » (élément ciblé) présent sur la carte ou la ligne. */
async function expectOutlined(locator: ReturnType<Page['locator']>, outlined: boolean) {
  const cls = await locator.first().getAttribute('class')
  expect(/outline-2|ring-2/.test(cls ?? '')).toBe(outlined)
}

test.beforeAll(async () => {
  const { localPath } = s.project
  const schema = await s.invoke<{ nodes: Array<{ name: string; objectTypes?: unknown[] }> }>('schema:get', localPath)
  schema.nodes.find(n => n.name === 'root')!.objectTypes!.push({
    name: TYPE, label: LABEL, prefix: 'GH476K', category: 'requirement',
    fields: [],
    statuses: [{ name: 'draft', label: 'Brouillon' }],
  })
  await s.invoke('schema:save', localPath, schema)
  for (const key of ['n1', 'n2', 'n3', 'n4', 'n5']) {
    const created = await s.invoke<{ id: string }>('requirements:create', localPath, { objectTypeRef: REF, title: key.toUpperCase(), fields: {} })
    objectIds[key] = created.id
  }
  const item = (nodeId: string) => ({ id: nodeId, kind: 'item', name: nodeId.toUpperCase(), objectId: objectIds[nodeId], children: [] })
  await fs.promises.mkdir(path.dirname(treeFile()), { recursive: true })
  await fs.promises.writeFile(treeFile(), yaml.dump({
    nodeId: 'root', typeId: TYPE,
    root: [
      item('n1'),
      item('n2'),
      item('n3'),
      {
        id: 'f1', kind: 'folder', name: 'Dossier', children: [
          item('n4'),
          { id: 'f1a', kind: 'folder', name: 'Sous-dossier', children: [item('n5')] },
        ],
      },
    ],
  }))
  username = await s.invoke<string>('auth:project-username', localPath)
  await s.invoke('pref:set-field-visibility', localPath, username, REF, { excel: COLS })
})

test('A — Vue Excel : élément choisi dans l’arbre, dossiers parents repliés → dépliés, ligne visible et sélectionnée ; repli manuel respecté', async () => {
  await openTable()
  await collapseExcelFolder('f1')
  await expect(row('n4')).toHaveCount(0)
  await expect(row('n5')).toHaveCount(0)

  await pickInSidebar('n5', ['f1', 'f1a'])

  await expect(row('n5')).toBeVisible()
  await expect(row('n5')).toHaveAttribute('data-selected', '')
  await expect(row('f1a')).toBeVisible()
  await s.shot('gh476-a-excel-revealed')

  // Repli manuel du dossier parent : il reste replié (la cible n'est pas redéployée à chaque rendu).
  await collapseExcelFolder('f1')
  await expect(row('n5')).toHaveCount(0)
  await s.page.waitForTimeout(300)
  await expect(row('n5')).toHaveCount(0)
})

test('B — Vue Document : élément choisi dans l’arbre, dossiers parents repliés → dépliés, carte visible et ciblée', async () => {
  await openTable()
  await s.page.getByTitle('Vue document').click()
  await expect(scroller()).toBeVisible()
  // Replie `f1` dans la Vue Document (titre de dossier : bouton de repli).
  await scroller().locator('[data-node-id="f1"] button').first().click()
  await expect(card('n5')).toHaveCount(0)

  await pickInSidebar('n5', ['f1', 'f1a'])

  await expect(card('n5')).toBeVisible()
  await expectOutlined(card('n5'), true)
  await s.shot('gh476-b-word-revealed')
})
