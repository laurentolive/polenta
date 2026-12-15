import fs from 'node:fs'
import path from 'node:path'
import yaml from 'js-yaml'
import { test, expect } from '@playwright/test'
import { setupSession } from './support/session'

/**
 * GH478 — bouton « Tout déplier / Tout replier » : barre d'outils, en Tableau comme en Document
 * (GH501). Un dossier replié (même imbriqué) → tout déplier ; sinon tout replier, à
 * tous les niveaux. Enregistré comme un repli à la main ; Tableau et Document indépendants ; pas de
 * bouton en liste plate. Type, exigences et arbre écrits par IPC / fichier.
 */
const s = setupSession()

const TYPE = 'gh478_req'
const LABEL = 'GH478 Exigence'
const REF = `root::${TYPE}`
const TITLES = ['GH478 A1', 'GH478 A2', 'GH478 B1', 'GH478 R']

const treeFile = () => path.join(s.project.localPath, '.polenta', 'trees', 'root', `${TYPE}.yaml`)
const excel = () => s.page.locator('[data-excel-grid]')
const doc = () => s.page.locator('[data-view-scroll]')
const foldAll = () => s.page.getByTestId('fold-all')
const row = (id: string) => excel().locator(`tr[data-node-id="${id}"]`)
const heading = (id: string) => doc().locator(`[data-node-id="${id}"]`)

async function selectType() {
  await s.openView('Exigences')
  const combo = s.page.locator('input.input-field.cursor-pointer').first()
  await combo.click()
  await combo.fill(LABEL)
  await combo.press('Enter')
}

test.beforeAll(async () => {
  const { localPath } = s.project
  const schema = await s.invoke<{ nodes: Array<{ name: string; objectTypes?: unknown[] }> }>('schema:get', localPath)
  schema.nodes.find(n => n.name === 'root')!.objectTypes!.push({
    name: TYPE, label: LABEL, prefix: 'GH478', category: 'requirement', fields: [],
    statuses: [{ name: 'draft', label: 'Brouillon' }],
  })
  await s.invoke('schema:save', localPath, schema)
  const ids: string[] = []
  for (const title of TITLES) {
    ids.push((await s.invoke<{ id: string }>('requirements:create', localPath, { objectTypeRef: REF, title, fields: {} })).id)
  }
  const it = (n: number) => ({ id: `i${n}`, kind: 'item', name: TITLES[n], objectId: ids[n], children: [] })
  // fa « Groupe A » { A1, fb « Sous-groupe » { A2 } }, fc « Groupe B » { B1 }, fv (vide), R à la racine.
  await fs.promises.mkdir(path.dirname(treeFile()), { recursive: true })
  await fs.promises.writeFile(treeFile(), yaml.dump({
    nodeId: 'root', typeId: TYPE,
    root: [
      { id: 'fa', kind: 'folder', name: 'Groupe A', children: [it(0), { id: 'fb', kind: 'folder', name: 'Sous-groupe', children: [it(1)] }] },
      { id: 'fc', kind: 'folder', name: 'Groupe B', children: [it(2)] },
      { id: 'fv', kind: 'folder', name: 'Vide', children: [] },
      it(3),
    ],
  }))
})

test('GH478 — Tableau : tout replier (tous niveaux), tout déplier, retrouvé au rechargement', async () => {
  await selectType()
  await s.page.getByTitle('Vue tableau').click()
  await expect(row('i1')).toBeVisible()

  // GH501 — bouton dans la barre d'outils, comme en Document, plus dans l'en-tête du tableau.
  await expect(foldAll()).toHaveCount(1)
  await expect(excel().getByTestId('fold-all')).toHaveCount(0)

  // Rien de replié : le bouton propose « Tout replier ».
  await expect(foldAll()).toHaveAttribute('data-action', 'collapse')
  await expect(foldAll()).toHaveAttribute('title', 'Tout replier')
  await foldAll().click()
  for (const id of ['i0', 'i1', 'i2', 'fb']) await expect(row(id)).toHaveCount(0)
  for (const id of ['fa', 'fc', 'fv', 'i3']) await expect(row(id)).toBeVisible()
  await expect(foldAll()).toHaveAttribute('data-action', 'expand')

  // Enregistré : retrouvé après rechargement de la page.
  await s.page.reload()
  await expect(row('fa')).toBeVisible()
  await expect(row('i0')).toHaveCount(0)
  await expect(foldAll()).toHaveAttribute('data-action', 'expand')

  // « Tout déplier » : toutes les lignes, sous-dossier compris.
  await foldAll().click()
  for (const id of ['i0', 'i1', 'i2', 'i3', 'fb']) await expect(row(id)).toBeVisible()
  await expect(foldAll()).toHaveAttribute('data-action', 'collapse')

  // Un seul dossier imbriqué replié à la main (chevron) : le bouton propose « Tout déplier ».
  await row('fb').locator('td').first().click()
  await expect(row('i1')).toHaveCount(0)
  await expect(foldAll()).toHaveAttribute('data-action', 'expand')
  await expect(foldAll()).toHaveAttribute('title', 'Tout déplier')
  await foldAll().click()
  await expect(row('i1')).toBeVisible()
})

test('GH478 — Document : son propre bouton et son propre état', async () => {
  await selectType()
  await s.page.getByTitle('Vue tableau').click()
  await expect(foldAll()).toHaveAttribute('data-action', 'collapse')
  await foldAll().click()
  await expect(row('i0')).toHaveCount(0)

  // Le Document n'est pas replié par le Tableau.
  await s.page.getByTitle('Vue document').click()
  await expect(heading('i0')).toBeVisible()
  await expect(foldAll()).toHaveCount(1)
  await expect(foldAll()).toHaveAttribute('data-action', 'collapse')
  await foldAll().click()
  for (const id of ['i0', 'i1', 'i2', 'fb']) await expect(heading(id)).toHaveCount(0)
  for (const id of ['fa', 'fc', 'i3']) await expect(heading(id)).toBeVisible()
  await foldAll().click()
  await expect(heading('i1')).toBeVisible()

  // Retour au Tableau : toujours replié (état propre à la vue).
  await s.page.getByTitle('Vue tableau').click()
  await expect(row('fa')).toBeVisible()
  await expect(row('i0')).toHaveCount(0)
  await foldAll().click()
  await expect(row('i0')).toBeVisible()
})

test('GH478 — liste plate (titres de dossiers masqués) : pas de bouton', async () => {
  const { localPath } = s.project
  const username = await s.invoke<string>('auth:project-username', localPath)
  await s.invoke('pref:set-field-visibility', localPath, username, REF, { showFoldersExcel: false, showFoldersWord: false })
  await s.page.reload()
  await selectType()
  await s.page.getByTitle('Vue tableau').click()
  await expect(row('i0')).toBeVisible()
  await expect(foldAll()).toHaveCount(0)
  await s.page.getByTitle('Vue document').click()
  await expect(heading('i0')).toBeVisible()
  await expect(foldAll()).toHaveCount(0)
})
