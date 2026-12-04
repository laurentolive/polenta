import { test, expect } from '@playwright/test'
import { setupSession } from './support/session'

/**
 * GH479 — un filtre appartient à son onglet. Le filtre de l'arbre latéral (texte et options Aa / [W]
 * / .*) tapé dans un onglet ne filtre pas les autres, et se retrouve en revenant sur l'onglet. Les
 * filtres de colonne du Tableau ne passent pas non plus d'un onglet à l'autre (même type affiché
 * dans les deux). Types et exigences créés par IPC.
 */
const s = setupSession()

const TYPES = [
  { name: 'gh479_metier', label: 'GH479 Métier', prefix: 'GH479M' },
  { name: 'gh479_fonc', label: 'GH479 Fonctionnelle', prefix: 'GH479F' },
]
const METIER = ['GH479 métier réglementaire', 'GH479 métier confort']
const FONC = ['GH479 fonc réglementaire', 'GH479 fonc autonomie']

const sidebar = () => s.page.getByTestId('sidebar')
const filterInput = () => sidebar().getByPlaceholder('Filtrer…')
const tabs = () => s.page.getByTestId('tab')
const grid = () => s.page.locator('[data-view-scroll]')
const inTree = (title: string) => sidebar().getByText(title, { exact: true })

async function selectType(label: string, firstTitle: string) {
  await s.openView('Exigences')
  const combo = s.page.locator('input.input-field.cursor-pointer').first()
  await combo.click()
  await combo.fill(label)
  await combo.press('Enter')
  await expect(inTree(firstTitle)).toBeVisible()
}

async function newTab() {
  await s.page.getByTitle('Nouvel onglet (Ctrl+T)').click()
}

test.beforeAll(async () => {
  const { localPath } = s.project
  const schema = await s.invoke<{ nodes: Array<{ name: string; objectTypes?: unknown[] }> }>('schema:get', localPath)
  for (const t of TYPES) {
    schema.nodes.find(n => n.name === 'root')!.objectTypes!.push({
      ...t, category: 'requirement', fields: [],
      statuses: [{ name: 'draft', label: 'Brouillon' }],
    })
  }
  await s.invoke('schema:save', localPath, schema)
  for (const [type, titles] of [[TYPES[0], METIER], [TYPES[1], FONC]] as const) {
    for (const title of titles) {
      await s.invoke('requirements:create', localPath, { objectTypeRef: `root::${type.name}`, title, fields: {} })
    }
  }
})

test('GH479 — filtre de l’arbre : propre à chaque onglet, retrouvé en y revenant', async () => {
  await selectType(TYPES[0].label, METIER[0])
  await newTab()
  await expect(tabs()).toHaveCount(2)
  await selectType(TYPES[1].label, FONC[0])

  // Onglet 1 : filtre (texte + option « mot entier ») sur « réglementaire ».
  await tabs().first().click()
  await expect(inTree(METIER[1])).toBeVisible()
  await filterInput().fill('réglementaire')
  await sidebar().getByTitle(/mot entier/i).click()
  await expect(inTree(METIER[1])).toHaveCount(0)
  await expect(inTree(METIER[0])).toBeVisible()

  // Onglet 2 : aucun filtre, toutes ses exigences visibles, option non cochée.
  await tabs().nth(1).click()
  await expect(inTree(FONC[0])).toBeVisible()
  await expect(filterInput()).toHaveValue('')
  await expect(inTree(FONC[1])).toBeVisible()
  await expect(sidebar().getByTitle(/mot entier/i)).not.toHaveClass(/bg-status-info-bg/)

  // Retour sur l'onglet 1 : son filtre est toujours là et appliqué.
  await tabs().first().click()
  await expect(filterInput()).toHaveValue('réglementaire')
  await expect(sidebar().getByTitle(/mot entier/i)).toHaveClass(/bg-status-info-bg/)
  await expect(inTree(METIER[0])).toBeVisible()
  await expect(inTree(METIER[1])).toHaveCount(0)

  // L'effacer dans l'onglet 1 ne touche pas l'onglet 2, et inversement.
  await filterInput().fill('')
  await tabs().nth(1).click()
  await filterInput().fill('autonomie')
  await expect(inTree(FONC[0])).toHaveCount(0)
  await tabs().first().click()
  await expect(filterInput()).toHaveValue('')
  await expect(inTree(METIER[1])).toBeVisible()
})

test('GH479 — filtre de colonne du Tableau : ne passe pas dans un autre onglet du même type', async () => {
  await selectType(TYPES[0].label, METIER[0])
  await s.page.getByTitle('Vue tableau').click()
  const firstTabId = await s.page.locator('[data-testid="tab"][data-active]').getAttribute('data-tab-id')
  await newTab()
  await selectType(TYPES[0].label, METIER[0])
  await s.page.getByTitle('Vue tableau').click()
  await expect(grid().getByText(METIER[1], { exact: true })).toBeVisible()

  // Filtre de colonne « Titre » dans l'onglet courant : une seule ligne.
  await s.page.getByTestId('excel-header-name').locator('[data-column-filter-icon]').click()
  await s.page.locator('[data-column-filter-popover]').getByTestId('column-filter-input').fill('confort')
  await s.page.getByTestId('excel-header-id').click()
  await expect(grid().getByText(METIER[0], { exact: true })).toHaveCount(0)

  // L'autre onglet, même type : toutes les lignes.
  await s.page.locator(`[data-testid="tab"][data-tab-id="${firstTabId}"]`).click()
  await expect(grid().getByText(METIER[0], { exact: true })).toBeVisible()
  await expect(grid().getByText(METIER[1], { exact: true })).toBeVisible()
})
