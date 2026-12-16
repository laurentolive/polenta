import { test, expect } from '@playwright/test'
import { setupSession } from './support/session'

/**
 * GH504 — Vue Édition : ouvrir le sélecteur de paramètres (`{` ou bouton `{x}`) ne fait pas sortir le
 * champ richtext. Avant le correctif, le focus parti dans la recherche du sélecteur désactivait le
 * contexte richtext : la barre d'outils (qui porte `{x}`) disparaissait tant que le sélecteur était
 * ouvert. Un observateur relève chaque disparition du bouton entre l'ouverture et le choix.
 */
const s = setupSession()

const PARAM = 'Gh504Delai'
const TITLE = 'GH504 édition'

interface Field { name: string; type: string }
interface ObjType { name: string; label?: string; category: string; fields: Field[] }
interface Schema { nodes: Array<{ name: string; objectTypes?: ObjType[] }> }

const repo = () => s.project.localPath
const editor = () => s.page.locator('.ProseMirror[contenteditable="true"]').first()
const picker = () => s.page.getByPlaceholder('Rechercher un paramètre…')
const candidate = () => s.page.locator('[data-floating-menu] button').filter({ hasText: PARAM }).first()
const insertButton = () => s.page.getByTitle('Insérer un paramètre')

let field = ''
let typeLabel = ''

test.beforeAll(async () => {
  await s.invoke('parameters:create', repo(), { name: PARAM, value: '5', unit: 's', description: 'GH504' }, s.project.workspaceDir)
  const schema = await s.invoke<Schema>('schema:get', repo())
  const root = schema.nodes.find(n => n.name === 'root')!
  const type = root.objectTypes!.find(t => t.label === 'Exigence Produit') ?? root.objectTypes!.find(t => t.category === 'requirement')!
  typeLabel = type.label ?? type.name
  field = type.fields.find(f => f.type === 'richtext')!.name
  await s.invoke('requirements:create', repo(), {
    objectTypeRef: `root::${type.name}`, title: TITLE, status: 'draft', fields: { [field]: 'Délai' },
  })
})

/** Nombre de fois où le bouton `{x}` a quitté le DOM depuis l'appel. */
async function watchToolbar() {
  await s.page.evaluate(() => {
    const w = window as unknown as { __gh504Gone: number; __gh504Obs?: MutationObserver }
    w.__gh504Gone = 0
    w.__gh504Obs?.disconnect()
    let present = !!document.querySelector('[title="Insérer un paramètre"]')
    w.__gh504Obs = new MutationObserver(() => {
      const now = !!document.querySelector('[title="Insérer un paramètre"]')
      if (present && !now) w.__gh504Gone++
      present = now
    })
    w.__gh504Obs.observe(document.body, { childList: true, subtree: true })
  })
}
const toolbarGone = () => s.page.evaluate(() => (window as unknown as { __gh504Gone: number }).__gh504Gone)

async function openEdit() {
  await s.page.reload()
  await s.page.waitForLoadState('networkidle')
  await s.openView('Exigences')
  const combo = s.page.locator('input.input-field.cursor-pointer').first()
  await combo.click()
  await combo.fill(typeLabel)
  await combo.press('Enter')
  await s.page.getByTestId('sidebar').getByText(TITLE, { exact: true }).dblclick()
  await expect.poll(() => new URL(s.page.url()).searchParams.get('view')).toBe('edit')
  await editor().click()
  await s.page.keyboard.press('Control+End')
  await expect(insertButton().first()).toBeVisible()
}

test('`{` tapé : la barre d\'outils reste, la référence est insérée', async () => {
  await openEdit()
  await watchToolbar()
  await s.page.keyboard.type(' {')
  await expect(picker()).toBeFocused()
  await picker().fill('gh504')
  await expect(insertButton().first()).toBeVisible()
  await candidate().click()
  await expect(editor()).toContainText(`{${PARAM}}`)
  await expect(editor()).toBeFocused()
  expect(await toolbarGone()).toBe(0)
})

test('bouton {x} : la barre d\'outils reste, la référence est insérée', async () => {
  await openEdit()
  await watchToolbar()
  await insertButton().first().dispatchEvent('mousedown')
  await expect(picker()).toBeFocused()
  await picker().fill('gh504')
  await expect(insertButton().first()).toBeVisible()
  await candidate().click()
  await expect(editor()).toContainText(`{${PARAM}}`)
  expect(await toolbarGone()).toBe(0)
})
