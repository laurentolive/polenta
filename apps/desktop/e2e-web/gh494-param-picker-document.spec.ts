import { test, expect } from '@playwright/test'
import { setupSession } from './support/session'

/**
 * GH494 — Vue Document : choisir un paramètre dans le sélecteur ouvert par `{` insère la référence.
 * Avant le correctif, le champ de recherche du sélecteur prenait le focus, le champ richtext de la
 * vue Document refermait son édition (enregistrement de « … {. ») et le choix visait un éditeur démonté.
 * Chemins couverts : clic souris, Entrée, bouton `{x}` de la barre d'outils, Échap puis reprise de la saisie,
 * et la Vue tableau (non-régression).
 */
const s = setupSession()

const PARAM = 'Gh494DemiPeriode'

interface Field { name: string; type: string }
interface ObjType { name: string; label?: string; category: string; fields: Field[] }
interface Schema { nodes: Array<{ name: string; objectTypes?: ObjType[] }> }

const repo = () => s.project.localPath
const editor = () => s.page.locator('.ProseMirror[contenteditable="true"]').first()
const picker = () => s.page.getByPlaceholder('Rechercher un paramètre…')
const candidate = () => s.page.locator('[data-floating-menu] button').filter({ hasText: PARAM }).first()

let paramCreated = false
async function ensureParam() {
  if (paramCreated) return
  const existing = await s.invoke<Array<{ repoPath: string; parameters: Array<{ name: string }> }>>('parameters:list', repo(), s.project.workspaceDir)
  if (!existing.some(r => r.parameters.some(p => p.name === PARAM))) {
    await s.invoke('parameters:create', repo(), { name: PARAM, value: '200', unit: 'ms', description: 'GH494' }, s.project.workspaceDir)
  }
  paramCreated = true
}

async function createDraft(title: string, value: string): Promise<{ id: string; field: string }> {
  await ensureParam()
  const schema = await s.invoke<Schema>('schema:get', repo())
  const root = schema.nodes.find(n => n.name === 'root')!
  const type = root.objectTypes!.find(t => t.label === 'Exigence Produit') ?? root.objectTypes!.find(t => t.category === 'requirement')!
  const field = type.fields.find(f => f.type === 'richtext')!.name
  const { id } = await s.invoke<{ id: string }>('requirements:create', repo(), {
    objectTypeRef: `root::${type.name}`, title, status: 'draft', fields: { [field]: value },
  })
  return { id, field }
}

const valueOf = async (id: string, field: string) =>
  String((await s.invoke<{ fields: Record<string, unknown> }>('requirements:get', repo(), id)).fields[field] ?? '')

/** Vue Document, champ richtext de `id` passé en édition, caret en fin de texte. */
async function editInDocument(id: string, text: string) {
  await s.page.reload()
  await s.page.waitForLoadState('networkidle')
  await s.openView('Exigences')
  await s.page.getByTitle('Vue document').click()
  await s.page.waitForLoadState('networkidle')
  const card = s.page.locator('[data-node-id]').filter({ hasText: id }).first()
  await card.scrollIntoViewIfNeeded()
  await card.getByText(text).first().click()
  await editor().click()
  await s.page.keyboard.press('Control+End')
}

/** Ouvre le sélecteur par `{` et vérifie que l'éditeur reste monté pendant qu'il est ouvert. */
async function typeBrace() {
  await s.page.keyboard.type(' {')
  await expect(picker()).toBeFocused()
  await expect(editor()).toBeVisible()
  await picker().fill('gh494demi')
  await expect(candidate()).toBeVisible()
}

async function leaveAndCheck(id: string, field: string, expected: string) {
  await expect(editor()).toContainText(`{${PARAM}}`)
  await expect(editor()).toBeFocused()
  // Sortie du champ (focus vers un autre élément) → enregistrement.
  await s.page.getByPlaceholder('Filtrer…').first().focus()
  await expect.poll(() => valueOf(id, field)).toBe(expected)
}

test('clic souris sur un paramètre : la référence remplace le { tapé', async () => {
  const { id, field } = await createDraft('GH494 clic', 'La LED clignote à')
  await editInDocument(id, 'La LED clignote à')
  await typeBrace()
  await candidate().click()
  await expect(picker()).toHaveCount(0)
  await s.shot('gh494-click')
  await leaveAndCheck(id, field, `La LED clignote à {${PARAM}}`)
})

test('Entrée choisit le paramètre actif', async () => {
  const { id, field } = await createDraft('GH494 entree', 'Période Entrée')
  await editInDocument(id, 'Période Entrée')
  await typeBrace()
  await s.page.keyboard.press('Enter')
  await leaveAndCheck(id, field, `Période Entrée {${PARAM}}`)
})

test('bouton {x} de la barre d\'outils', async () => {
  const { id, field } = await createDraft('GH494 bouton', 'Période bouton')
  await editInDocument(id, 'Période bouton')
  await s.page.getByTitle('Insérer un paramètre').first().dispatchEvent('mousedown')
  await expect(picker()).toBeFocused()
  await picker().fill('gh494demi')
  await candidate().click()
  await leaveAndCheck(id, field, `Période bouton{${PARAM}}`)
})

test('Échap ferme le sélecteur et rend le focus au champ, toujours en édition', async () => {
  const { id, field } = await createDraft('GH494 echap', 'Période échap')
  await editInDocument(id, 'Période échap')
  await s.page.keyboard.type(' {')
  await expect(picker()).toBeFocused()
  await s.page.keyboard.press('Escape')
  await expect(picker()).toHaveCount(0)
  await expect(editor()).toBeFocused()
  await s.page.keyboard.type('x}')
  await s.page.getByPlaceholder('Filtrer…').first().focus()
  await expect.poll(() => valueOf(id, field)).toBe('Période échap {x}')
})

test('Vue tableau (non-régression) : clic sur un paramètre', async () => {
  const { id, field } = await createDraft('GH494 tableau', 'Période tableau')
  await s.page.reload()
  await s.page.waitForLoadState('networkidle')
  await s.openView('Exigences')
  await s.page.getByTitle('Vue tableau').click()
  await s.page.waitForLoadState('networkidle')
  await s.page.locator('main tbody tr').filter({ hasText: id }).first().locator('td').first().click()
  await editor().click()
  await s.page.keyboard.press('Control+End')
  await typeBrace()
  await candidate().click()
  await expect(editor()).toContainText(`{${PARAM}}`)
  await editor().evaluate(el => (el as HTMLElement).blur())
  await expect.poll(() => valueOf(id, field)).toBe(`Période tableau {${PARAM}}`)
})
