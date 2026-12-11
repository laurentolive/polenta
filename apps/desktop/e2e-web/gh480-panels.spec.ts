import { test, expect } from '@playwright/test'
import { activityBar, setupSession } from './support/session'

/**
 * GH480 — panneaux « Versions produit » et « Modifications » (sprint 1).
 * Scénarios E1–E3 de specs/GH480-tests.md. E4 (« Impact à vérifier » dans Versions produit) demande un
 * élément signalé dans le jeu de données : couvert par gh83 / t173.
 */
const s = setupSession()

function button(title: string) {
  return activityBar(s.page).and(s.page.locator(`[title="${title}"]`))
}

test('E1 — barre d\'activité : Versions produit puis Modifications, plus de « Version »', async () => {
  const titles = await activityBar(s.page).evaluateAll(els => els.map(e => e.getAttribute('title') ?? ''))
  const i = titles.indexOf('Versions produit')
  expect(i).toBeGreaterThanOrEqual(0)
  expect(titles[i + 1]).toBe('Modifications')
  expect(titles).not.toContain('Version')
})

test('E2 — clic sur Modifications → graphe ; clic sur Versions produit → accueil ; chacun rouvre sa dernière page', async () => {
  await s.openView('Modifications')
  await s.page.waitForURL(/\/graph/)

  await s.openView('Versions produit')
  await s.page.waitForURL(/\/versions(\?|$)/)
  await expect(s.page.getByTestId('product-versions-sidebar')).toBeVisible()

  // Backlog ouvert, puis passage par Modifications : Versions produit doit rouvrir le backlog.
  await s.page.evaluate(u => {
    history.pushState({}, '', u)
    dispatchEvent(new PopStateEvent('popstate'))
  }, s.projectUrl('/versions/backlog'))
  await s.openView('Modifications')
  await s.openView('Versions produit')
  await expect.poll(() => new URL(s.page.url()).pathname).toContain('/versions/backlog')
})

test('E3 — panneau Modifications : pas de bouton Versions produit ; les boutons de gestion de configuration sont là', async () => {
  await s.openView('Modifications')
  await expect(s.page.locator('[data-testid="version-product-button"]')).toHaveCount(0)
  await expect(button('Modifications')).toBeVisible()
  await expect(s.page.getByTitle('Baselines')).toBeVisible()
})
