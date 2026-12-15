import { test, expect, type Locator } from '@playwright/test'
import { setupSession } from './support/session'

/**
 * GH497 — un diagramme draw.io plus large que le champ ne dépasse plus du cadre de l'exigence :
 * il garde sa taille (largeur enregistrée inchangée) et une barre de défilement horizontale,
 * propre au diagramme, donne accès au reste. Vérifié en lecture (Vue document, rendu statique)
 * et en édition (node view Tiptap, cadre partagé avec les images).
 */
const s = setupSession()
// Images de la démo absentes (maquettes) : 404 sans rapport.
test.beforeEach(() => s.allowConsoleErrors(/status of 404/))

interface Req { id: string; objectTypeRef: string; status: string; fields?: Record<string, unknown> }
interface Status { name: string; isApproval?: boolean }
interface SchemaNode { name: string; objectTypes?: Array<{ name: string; label: string; statuses?: Status[] }>; children?: SchemaNode[] }

const WIDE = 2500

function typeOf(nodes: SchemaNode[], ref: string) {
  const [node, type] = ref.split('::')
  const flat = (ns: SchemaNode[]): SchemaNode[] => ns.flatMap((n) => [n, ...flat(n.children ?? [])])
  return flat(nodes).find((n) => n.name === node)?.objectTypes?.find((t) => t.name === type)
}
function typeLabel(nodes: SchemaNode[], ref: string): string {
  return typeOf(nodes, ref)?.label ?? ref.split('::')[1]
}
function statusesOf(nodes: SchemaNode[], ref: string): Status[] {
  return typeOf(nodes, ref)?.statuses ?? []
}

/** Élargit (width) le premier bloc drawio du champ. */
function widen(md: string): string {
  return md.replace(/```drawio\r?\n([\s\S]*?)\r?\n```/, (_all, json: string) => {
    const payload = JSON.parse(json) as Record<string, unknown>
    return '```drawio\n' + JSON.stringify({ ...payload, width: WIDE, height: 200 }) + '\n```'
  })
}

/** Le bloc reste dans le cadre, défile horizontalement et garde sa largeur. */
async function expectScrollsInside(scroller: Locator, frame: Locator, content: Locator) {
  await expect(content).toBeVisible()
  const box = await scroller.boundingBox()
  const frameBox = await frame.boundingBox()
  expect(box && frameBox).toBeTruthy()
  expect(box!.x + box!.width, JSON.stringify({ box, frameBox, html: await scroller.evaluate((el) => el.outerHTML.slice(0, 400)), frameHtml: await frame.evaluate((el) => el.outerHTML.slice(0, 300)) })).toBeLessThanOrEqual(frameBox!.x + frameBox!.width + 1)
  const m = await scroller.evaluate((el) => ({ sw: el.scrollWidth, cw: el.clientWidth, ox: getComputedStyle(el).overflowX }))
  expect(m.ox).toBe('auto')
  expect(m.sw).toBeGreaterThan(m.cw)
  expect(Math.round((await content.boundingBox())!.width)).toBeGreaterThanOrEqual(WIDE)
  // La zone défile : on peut atteindre la partie droite du diagramme.
  await scroller.evaluate((el) => { el.scrollLeft = el.scrollWidth })
  expect(await scroller.evaluate((el) => el.scrollLeft)).toBeGreaterThan(0)
}

test('GH497-1 — diagramme plus large que le champ : défilement horizontal, en lecture et en édition', async () => {
  const P = s.project.localPath
  const reqs = await s.invoke<Req[]>('requirements:list', P)
  const schema = await s.invoke<{ nodes: SchemaNode[] }>('schema:get', P)
  const source = reqs.find((r) => Object.values(r.fields ?? {}).some((v) => typeof v === 'string' && v.includes('```drawio')))
  expect(source, 'exigence de la démo portant un diagramme draw.io').toBeTruthy()
  const [fieldName, md] = Object.entries(source!.fields ?? {}).find(([, v]) => typeof v === 'string' && v.includes('```drawio')) as [string, string]
  const fence = widen(md).match(/```drawio\n[\s\S]*?\n```/)![0]
  // Une exigence approuvée n'est pas modifiable : le diagramme élargi est posé sur une exigence
  // non approuvée du même type, dans le même champ.
  const approval = new Set(statusesOf(schema.nodes, source!.objectTypeRef).filter((st) => st.isApproval).map((st) => st.name))
  const target = reqs.find((r) => r.objectTypeRef === source!.objectTypeRef && !approval.has(r.status) && typeof r.fields?.[fieldName] === 'string')
  expect(target, 'exigence non approuvée du même type').toBeTruthy()
  await s.invoke('requirements:update', P, target!.id, { fields: { ...target!.fields, [fieldName]: `${target!.fields![fieldName] as string}\n\n${fence}\n` } })

  await s.openView('Exigences')
  const combo = s.page.locator('input.input-field.cursor-pointer').first()
  await combo.click()
  await combo.fill(typeLabel(schema.nodes, target!.objectTypeRef))
  await combo.press('Enter')
  await s.page.getByTitle('Vue document').click()
  await s.page.waitForLoadState('networkidle')

  const card = s.page.locator('[data-node-id]').filter({ has: s.page.locator('span.font-mono', { hasText: new RegExp(`^${target!.id}$`) }) }).first()
  await card.scrollIntoViewIfNeeded()

  // Lecture : placeholder statique.
  const staticBlock = card.locator(`.static-drawio[data-drawio-width="${WIDE}"]`)
  await expect(staticBlock.locator('.mxgraph svg').first()).toBeVisible()
  await expectScrollsInside(staticBlock, card, staticBlock.locator(':scope > span').first())

  // Édition : un clic sur le diagramme passe le champ en édition (node view Tiptap).
  await staticBlock.click()
  // Le diagramme élargi est le dernier bloc du champ.
  const scroller = card.locator('.ProseMirror [data-media-scroll]').last()
  await expect(scroller).toBeVisible()
  await expectScrollsInside(scroller, card, scroller.locator(':scope > div').first())
})
