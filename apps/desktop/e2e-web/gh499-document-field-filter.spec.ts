import * as fs from 'fs'
import * as path from 'path'
import PizZip from 'pizzip'
import { test, expect } from '@playwright/test'
import yaml from 'js-yaml'
import { setupSession } from './support/session'
import { E2E } from './support/env'

/**
 * GH499 — Vue Document : filtre par champ (bouton à droite de 👁, popup). Champ affiché (Priorité,
 * enum à libellés) et champ non affiché (Note), ET entre champs et avec le filtre global, sections
 * vides retirées, `Échap` dans une saisie, clic extérieur, aller-retour Tableau, export docx, regex
 * invalide, « Effacer les filtres ». Type, éléments et arbre créés par IPC / fixture.
 */
const s = setupSession()

const TYPE = 'gh499_req'
const REF = `root::${TYPE}`
const LABEL = 'GH499 Exigence'
const ITEMS = [
  { title: 'Alphagh499', prio: 'h', note: 'batterie' },
  { title: 'Bravogh499', prio: 'h', note: 'moteur' },
  { title: 'Charliegh499', prio: 'b', note: 'moteur' },
  { title: 'Deltagh499', prio: 'b', note: 'batterie' },
]

const treeFile = () => path.join(s.project.localPath, '.polenta', 'trees', 'root', `${TYPE}.yaml`)
const doc = () => s.page.locator('[data-view-scroll]')
const popup = () => s.page.getByTestId('document-filter-popup')
const button = () => s.page.getByTestId('document-filter-button')
const count = () => s.page.getByTestId('document-filter-count')
const fieldInput = (key: string) => s.page.getByTestId(`document-filter-field-${key}`).getByTestId('document-filter-input')
const shownCards = () => doc().locator('[data-node-id^="n"]').evaluateAll(els => els.map(e => (e as HTMLElement).dataset.nodeId))
const shownFolders = () => doc().locator('[data-node-id^="f"]').evaluateAll(els => els.map(e => (e as HTMLElement).dataset.nodeId))

test.beforeAll(async () => {
  const { localPath } = s.project
  const schema = await s.invoke<{ nodes: Array<{ name: string; objectTypes?: unknown[] }> }>('schema:get', localPath)
  schema.nodes.find(n => n.name === 'root')!.objectTypes!.push({
    name: TYPE, label: LABEL, prefix: 'GH499R', category: 'requirement',
    statuses: [{ name: 'draft', label: 'Brouillon' }],
    fields: [
      { name: 'prio', label: 'Priorité', type: 'enum', values: ['h', 'b'], valueLabels: { h: 'Haute', b: 'Basse' } },
      { name: 'note', label: 'Note', type: 'text' },
    ],
  })
  await s.invoke('schema:save', localPath, schema)
  const ids: string[] = []
  for (const it of ITEMS) {
    ids.push((await s.invoke<{ id: string }>('requirements:create', localPath, {
      objectTypeRef: REF, title: it.title, fields: { prio: it.prio, note: it.note },
    })).id)
  }
  const node = (i: number) => ({ id: `n${i}`, kind: 'item', name: ITEMS[i].title, objectId: ids[i], children: [] })
  await fs.promises.mkdir(path.dirname(treeFile()), { recursive: true })
  await fs.promises.writeFile(treeFile(), yaml.dump({
    nodeId: 'root', typeId: TYPE,
    root: [
      { id: 'fA', kind: 'folder', name: 'Groupe A', children: [node(0), node(1)] },
      { id: 'fB', kind: 'folder', name: 'Groupe B', children: [node(2), node(3)] },
    ],
  }))
  const username = await s.invoke<string>('auth:project-username', localPath)
  await s.invoke('pref:set-field-visibility', localPath, username, REF, { word: ['prio'] })
})

test('GH499 — filtre par champ en Vue Document', async () => {
  const p = s.page
  await s.openView('Exigences')
  const combo = p.locator('input.input-field.cursor-pointer').first()
  await combo.click()
  await combo.fill(LABEL)
  await combo.press('Enter')

  // 1. Pas de bouton en Vue Tableau ; en Vue Document, juste à droite de 👁.
  await p.getByTitle('Vue tableau').click()
  await expect(p.locator('[data-excel-grid] tr[data-node-id="n0"]')).toBeVisible()
  await expect(button()).toHaveCount(0)
  await p.getByTitle('Vue document').click()
  await expect(doc().locator('[data-node-id="n3"]')).toBeVisible()
  const eye = await p.getByTitle('Configurer les colonnes').boundingBox()
  const filterBox = await button().boundingBox()
  expect(filterBox!.x).toBeGreaterThan(eye!.x)
  expect(filterBox!.x - (eye!.x + eye!.width)).toBeLessThan(16)
  await expect(count()).toHaveCount(0)

  // 2. Popup : champs affichés (en-tête + Priorité) puis « Champs non affichés » (Note…).
  await button().click()
  await expect(popup()).toBeVisible()
  const order = await popup().locator('[data-testid^="document-filter-"]').evaluateAll(els => els.map(e => (e as HTMLElement).dataset.testid))
  expect(order.indexOf('document-filter-field-prio')).toBeGreaterThanOrEqual(0)
  expect(order.indexOf('document-filter-field-prio')).toBeLessThan(order.indexOf('document-filter-hidden'))
  expect(order.indexOf('document-filter-hidden')).toBeLessThan(order.indexOf('document-filter-field-note'))
  expect(order.indexOf('document-filter-field-name')).toBeLessThan(order.indexOf('document-filter-hidden'))
  expect(order).not.toContain('document-filter-field-steps')
  await s.shot('gh499-popup')

  // 3. Priorité = « Haute » (libellé) : Alpha, Bravo ; la section B disparaît ; pastille 1.
  await p.getByTestId('document-filter-field-prio').getByRole('checkbox').check()
  await expect(fieldInput('prio')).toBeFocused()
  await fieldInput('prio').fill('Haute')
  await expect.poll(shownCards).toEqual(['n0', 'n1'])
  expect(await shownFolders()).toEqual(['fA'])
  await expect(count()).toHaveText('1')

  // 4. Note (non affichée) = « batterie » : ET → Alpha seul ; pastille 2.
  await p.getByTestId('document-filter-field-note').getByRole('checkbox').check()
  await fieldInput('note').fill('batterie')
  await expect.poll(shownCards).toEqual(['n0'])
  await expect(count()).toHaveText('2')
  await s.shot('gh499-filtered')

  // 5. `Échap` dans la saisie : texte vidé, popup ouverte ; clic extérieur : fermée, filtre gardé.
  await fieldInput('note').press('Escape')
  await expect(fieldInput('note')).toHaveValue('')
  await expect(popup()).toBeVisible()
  await expect.poll(shownCards).toEqual(['n0', 'n1'])
  await expect(count()).toHaveText('1')
  await doc().click({ position: { x: 4, y: 4 } })
  await expect(popup()).toHaveCount(0)
  await expect.poll(shownCards).toEqual(['n0', 'n1'])

  // 6. Tableau non filtré par ces filtres ; retour au Document : filtre retrouvé.
  await p.getByTitle('Vue tableau').click()
  await expect(p.locator('[data-excel-grid] tr[data-node-id="n3"]')).toBeVisible()
  await expect(p.locator('[data-excel-grid] tr[data-node-id="n2"]')).toBeVisible()
  await p.getByTitle('Vue document').click()
  await expect.poll(shownCards).toEqual(['n0', 'n1'])
  await expect(count()).toHaveText('1')

  // 7. Filtre global du panneau : ET.
  const sidebarFilter = p.getByPlaceholder('Filtrer…').first()
  await sidebarFilter.fill('Bravogh499')
  await expect.poll(shownCards).toEqual(['n1'])
  // `Échap` hors saisie ferme la popup sans toucher au filtre global.
  await button().click()
  await p.getByTestId('document-filter-clear').focus()
  await p.keyboard.press('Escape')
  await expect(popup()).toHaveCount(0)
  await expect(sidebarFilter).toHaveValue('Bravogh499')
  await expect.poll(shownCards).toEqual(['n1'])
  await sidebarFilter.fill('')
  await expect.poll(shownCards).toEqual(['n0', 'n1'])

  // 8. Export docx depuis le Document filtré : seuls les éléments affichés.
  await p.getByRole('button', { name: 'Exporter' }).first().click()
  const download = p.waitForEvent('download')
  await p.getByRole('button', { name: 'Word' }).click()
  const file = path.join(E2E.downloadsDir, 'gh499-document-export.docx')
  await (await download).saveAs(file)
  const xml = new PizZip(await fs.promises.readFile(file)).file('word/document.xml')!.asText()
  // Export standard : une entrée (titre de niveau 2) par élément, ses champs cochés (Priorité, brute).
  expect(xml.match(/w:val="Heading2"/g)).toHaveLength(2)
  expect(xml.match(/<w:t xml:space="preserve">h<\/w:t>/g)).toHaveLength(2)
  expect(xml).not.toContain('<w:t xml:space="preserve">b</w:t>')
  await p.getByRole('button', { name: 'Fermer' }).click()

  // 9. Regex invalide sur Note : aucune carte exclue de plus.
  await button().click()
  await p.getByTestId('document-filter-field-note').getByTitle(/expression régulière/i).click()
  await fieldInput('note').fill('(')
  await expect.poll(shownCards).toEqual(['n0', 'n1'])
  await expect(count()).toHaveText('1')

  // 10. « Effacer les filtres » : tout réapparaît, pastille absente, cases décochées.
  await p.getByTestId('document-filter-clear').click()
  await expect.poll(shownCards).toEqual(['n0', 'n1', 'n2', 'n3'])
  await expect(count()).toHaveCount(0)
  await expect(p.getByTestId('document-filter-field-prio').getByRole('checkbox')).not.toBeChecked()
  await expect(p.getByTestId('document-filter-clear')).toBeDisabled()

  // 11. GH463 — « + Nouvel élément » sous filtre : filtres effacés, la nouvelle carte est visible.
  await fieldInput('prio').waitFor({ state: 'detached' })
  await p.getByTestId('document-filter-field-prio').getByRole('checkbox').check()
  await fieldInput('prio').fill('Haute')
  await expect.poll(shownCards).toEqual(['n0', 'n1'])
  await doc().click({ position: { x: 4, y: 4 } })
  await p.getByTestId('sidebar').getByRole('button', { name: 'Nouvel élément', exact: true }).click()
  await p.getByRole('button', { name: 'Créer un élément', exact: true }).click()
  await expect(count()).toHaveCount(0)
  // Les 4 cartes et la nouvelle (ID de nœud généré), plus les 2 sections.
  await expect(doc().locator('[data-node-id]')).toHaveCount(7)
})
