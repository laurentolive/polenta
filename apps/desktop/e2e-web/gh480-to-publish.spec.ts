import { test, expect } from '@playwright/test'
import { setupSession } from './support/session'

/**
 * GH480 — vue « À publier » (sprint 2) : scénarios E6–E8 de specs/GH480-tests.md.
 * E9 (édition) et E10–E12 relèvent du sprint 3 ou de la vérification manuelle.
 */
const s = setupSession()
test.beforeEach(() => s.allowConsoleErrors(/status of 404/))

interface Req { id: string; status: string; fields: Record<string, unknown> }

async function changeOneRequirement(): Promise<string> {
  const { localPath } = s.project
  const reqs = await s.invoke<Req[]>('requirements:list', localPath)
  const target = reqs.find((r) => typeof r.fields?.['statement'] === 'string' && (r.fields['statement'] as string).trim().length > 20)!
  const before = target.fields['statement'] as string
  if (target.status === 'approved') await s.invoke('requirements:transition', localPath, target.id, { toStatus: 'draft' })
  await s.invoke('requirements:update', localPath, target.id, { fields: { ...target.fields, statement: before.replace(/SHALL/, 'SHALL immediately') } })
  return target.id
}

test('E6 — une exigence modifiée sur le disque : ligne à gauche, section à droite', async () => {
  const id = await changeOneRequirement()
  await s.page.goto(s.projectUrl('/to-publish'))
  await s.page.waitForLoadState('networkidle')
  const list = s.page.getByTestId('to-publish-list')
  await expect(list).toBeVisible()
  const row = list.getByTestId('to-publish-row').filter({ hasText: id })
  await expect(row).toHaveCount(1)
  await expect(row).toContainText('M')
  await expect(s.page.locator(`[data-file="requirements/${id}.yaml"]`)).toBeVisible()
  await expect(s.page.getByTestId('to-publish-count')).toContainText('fichier')
})

test('E7 — clic sur une ligne : l\'en-tête du fichier remonte en haut de la colonne droite', async () => {
  const id = await changeOneRequirement()
  await s.page.goto(s.projectUrl('/to-publish'))
  await s.page.waitForLoadState('networkidle')
  await s.page.getByTestId('to-publish-list').getByTestId('to-publish-row').filter({ hasText: id }).click()
  const section = s.page.locator(`[data-file="requirements/${id}.yaml"]`)
  await expect.poll(async () => section.evaluate((el) => {
    const scroller = el.closest('[data-testid="to-publish-diffs"]') as HTMLElement
    return Math.round(el.getBoundingClientRect().top - scroller.getBoundingClientRect().top)
  })).toBeLessThan(20)
})

test('E8 — repli d\'une section : son diff disparaît ; tout replier / tout déplier', async () => {
  const id = await changeOneRequirement()
  await s.page.goto(s.projectUrl('/to-publish'))
  await s.page.waitForLoadState('networkidle')
  const section = s.page.locator(`[data-file="requirements/${id}.yaml"]`)
  await expect(section.getByTestId('diff-mode-toggle').first()).toBeVisible()
  await section.getByTestId('to-publish-toggle').click()
  await expect(section.getByTestId('diff-mode-toggle')).toHaveCount(0)
  await s.page.getByRole('button', { name: 'Tout déplier' }).click()
  await expect(section.getByTestId('diff-mode-toggle').first()).toBeVisible()
  await s.page.getByRole('button', { name: 'Tout replier' }).click()
  await expect(section.getByTestId('diff-mode-toggle')).toHaveCount(0)
})
