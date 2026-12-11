import { test, expect, type Page } from '@playwright/test'
import { activityBar, setupSession } from './support/session'

/**
 * GH483 — le panneau latéral appartient à son onglet. Replier ou déplier la barre dans un onglet ne
 * touche pas les autres ; le panneau Compte ouvert dans un onglet n'apparaît pas dans les autres ; la
 * sous-vue mémorisée d'un panneau (Campagnes → Exécutions) reste celle de l'onglet où elle a été vue.
 * La préférence du poste (GH123) ne sert qu'aux onglets sans état et survit au rechargement.
 */
const s = setupSession()

const KEY = 'polenta.sidebarCollapsed'

const sidebar = () => s.page.getByTestId('sidebar')
const tabs = () => s.page.getByTestId('tab')

function button(page: Page, title: string) {
  return activityBar(page).and(page.locator(`[title="${title}"]`))
}

async function newTab() {
  await s.page.getByTitle('Nouvel onglet (Ctrl+T)').click()
  await s.page.waitForLoadState('networkidle')
  await s.openView('Exigences')
}

/** Ctrl+B hors champ éditable : focus rendu au corps de la page. */
async function pressToggle() {
  await s.page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur())
  await s.page.keyboard.press('Control+b')
}

/** Navigation dans l'onglet courant, comme un lien de l'application (entrée d'historique). */
async function goto(url: string) {
  await s.page.evaluate(u => {
    history.pushState({}, '', u)
    dispatchEvent(new PopStateEvent('popstate'))
  }, url)
  await s.page.waitForLoadState('networkidle')
}

test.beforeEach(async () => {
  await s.page.evaluate(k => localStorage.removeItem(k), KEY)
  await s.page.reload()
  await s.page.waitForLoadState('networkidle')
  await s.openView('Exigences')
  await expect(sidebar()).toBeVisible()
})

test('repli / dépli dans un onglet : les autres onglets gardent leur état', async () => {
  await newTab()
  await expect(tabs()).toHaveCount(2)

  // Onglet B (nouveau, déplié) : replié avec Ctrl+B.
  await pressToggle()
  await expect(sidebar()).toBeHidden()
  await expect(button(s.page, 'Exigences')).toHaveAttribute('aria-expanded', 'false')

  // Onglet A : resté déplié.
  await tabs().first().click()
  await expect(sidebar()).toBeVisible()
  await expect(button(s.page, 'Exigences')).toHaveAttribute('aria-expanded', 'true')

  // Retour sur B : replié.
  await tabs().nth(1).click()
  await expect(sidebar()).toBeHidden()

  // A replié : B reste replié, et A le reste au retour.
  await tabs().first().click()
  await expect(sidebar()).toBeVisible()
  await pressToggle()
  await expect(sidebar()).toBeHidden()
  await tabs().nth(1).click()
  await expect(sidebar()).toBeHidden()

  // B déplié : A reste replié.
  await pressToggle()
  await expect(sidebar()).toBeVisible()
  await tabs().first().click()
  await expect(sidebar()).toBeHidden()
  await expect(button(s.page, 'Exigences')).toHaveAttribute('aria-expanded', 'false')
})

test('repli par le clic sur l\'icône active : seul l\'onglet courant change', async () => {
  await newTab()
  await tabs().first().click()
  await expect(sidebar()).toBeVisible()

  // Clic sur l'icône active dans A : repli de A seulement.
  await button(s.page, 'Exigences').click()
  await expect(sidebar()).toBeHidden()
  await tabs().nth(1).click()
  await expect(sidebar()).toBeVisible()
  await expect(button(s.page, 'Exigences')).toHaveAttribute('aria-expanded', 'true')
})

test('panneau Compte ouvert dans un onglet : absent des autres onglets', async () => {
  await newTab()
  await tabs().first().click()

  await button(s.page, 'Compte').click()
  await expect(button(s.page, 'Compte')).toHaveAttribute('aria-expanded', 'true')

  await tabs().nth(1).click()
  await expect(button(s.page, 'Compte')).not.toHaveAttribute('aria-expanded')
  await expect(button(s.page, 'Exigences')).toHaveAttribute('aria-expanded', 'true')

  await tabs().first().click()
  await expect(button(s.page, 'Compte')).toHaveAttribute('aria-expanded', 'true')
})

test('sous-vue mémorisée (Campagnes → Exécutions) : reprise dans son onglet seulement', async () => {
  await goto(s.projectUrl('/executions'))
  await expect(button(s.page, 'Campagnes')).toHaveAttribute('aria-expanded', 'true')
  expect(s.page.url()).toContain('/executions')

  await newTab()
  await button(s.page, 'Campagnes').click()
  // Onglet neuf : pas de sous-vue mémorisée, la vue Campagnes par défaut — pas Exécutions.
  await expect(button(s.page, 'Campagnes')).toHaveAttribute('aria-expanded', 'true')
  expect(s.page.url()).toContain('category=campaign')
  expect(s.page.url()).not.toContain('/executions')

  // Onglet A : Exécutions toujours là, et reprise au clic sur l'icône depuis un autre panneau.
  await tabs().first().click()
  expect(s.page.url()).toContain('/executions')
  await button(s.page, 'Exigences').click()
  await button(s.page, 'Campagnes').click()
  await expect(button(s.page, 'Campagnes')).toHaveAttribute('aria-expanded', 'true')
  expect(s.page.url()).toContain('/executions')
})

test('préférence du poste : replié survit au rechargement', async () => {
  await pressToggle()
  await expect(sidebar()).toBeHidden()
  await s.page.reload()
  await s.page.waitForLoadState('networkidle')
  await expect(sidebar()).toBeHidden()
})
