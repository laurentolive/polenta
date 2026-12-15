import { test, expect } from '@playwright/test'
import { setupSession } from './support/session'

/**
 * GH493 — le filtre de l'arbre appartient à l'onglet ET au type affiché. Un lien d'élément écrit
 * dans un richtext, vers une exigence d'un autre type, ouvre ce type dans le même onglet : la cible
 * est visible (arbre et Document), alors que le filtre du type d'origine ne la contient pas.
 * Précédent ramène sur le type d'origine avec son filtre. Types et exigences créés par IPC.
 */
const s = setupSession()

const SRC = { name: 'gh493_fonc', label: 'GH493 Fonction', prefix: 'GH493F' }
const DST = { name: 'gh493_exig', label: 'GH493 Exigence', prefix: 'GH493E' }
const SRC_TITLES = ['GH493 allumer le produit', 'GH493 enregistrer l’usage']
const DST_TITLE = 'GH493 démarrage par bouton'

const sidebar = () => s.page.getByTestId('sidebar')
const filterInput = () => sidebar().getByPlaceholder('Filtrer…')
const inTree = (title: string) => sidebar().getByText(title, { exact: true })
const param = (name: string) => new URL(s.page.url()).searchParams.get(name)

let dstId = ''

test.beforeAll(async () => {
  const { localPath } = s.project
  const schema = await s.invoke<{ nodes: Array<{ name: string; objectTypes?: unknown[] }> }>('schema:get', localPath)
  for (const t of [SRC, DST]) {
    schema.nodes.find(n => n.name === 'root')!.objectTypes!.push({
      ...t, category: 'requirement',
      fields: [{ name: 'description', label: 'Description', type: 'richtext' }],
      statuses: [{ name: 'draft', label: 'Brouillon' }],
    })
  }
  await s.invoke('schema:save', localPath, schema)
  dstId = (await s.invoke<{ id: string }>('requirements:create', localPath, {
    objectTypeRef: `root::${DST.name}`, title: DST_TITLE, fields: { description: 'Cible.' },
  })).id
  for (const title of SRC_TITLES) {
    await s.invoke('requirements:create', localPath, {
      objectTypeRef: `root::${SRC.name}`, title, fields: { description: `Voir ${dstId}.` },
    })
  }
})

test('GH493 — lien vers un autre type sous filtre : cible affichée, filtre retrouvé par Précédent', async () => {
  await s.openView('Exigences')
  await s.page.getByTitle('Vue document').click()
  const combo = s.page.locator('input.input-field.cursor-pointer').first()
  await combo.click()
  await combo.fill(SRC.label)
  await combo.press('Enter')
  await expect(inTree(SRC_TITLES[1])).toBeVisible()

  // Filtre du type d'origine : il ne contient pas la cible du lien.
  await filterInput().fill('allumer')
  await expect(inTree(SRC_TITLES[1])).toHaveCount(0)
  await expect(inTree(SRC_TITLES[0])).toBeVisible()

  const ref = s.page.locator(`[data-node-id] [data-element-ref="${dstId}"]`).first()
  await ref.scrollIntoViewIfNeeded()
  await ref.click()
  await expect.poll(() => param('type')).toBe(DST.name)
  expect(param('item')).toBe(dstId)

  // Type cible : pas de filtre, l'exigence est dans l'arbre et dans le Document.
  await expect(filterInput()).toHaveValue('')
  await expect(inTree(DST_TITLE)).toBeVisible()
  await expect(s.page.locator('[data-node-id]').filter({ hasText: DST_TITLE })).toBeVisible()
  await s.shot('gh493-link-target')

  // Précédent : le type d'origine retrouve son filtre.
  await s.page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur())
  await s.page.keyboard.press('Alt+ArrowLeft')
  await expect.poll(() => param('type')).toBe(SRC.name)
  await expect(filterInput()).toHaveValue('allumer')
  await expect(inTree(SRC_TITLES[0])).toBeVisible()
  await expect(inTree(SRC_TITLES[1])).toHaveCount(0)
})
