import * as fs from 'fs'
import * as path from 'path'
import { test, expect, type ElectronApplication, type Page } from '@playwright/test'
import { pathToFileURL } from 'url'
import { APP_ROOT, launch, newProfile } from './support/app'
import { CSP_ENFORCED } from '../src/shared/csp'
import { cspLogFile, flushCspViolations, formatCspViolations, watchCspViolations, type CspViolation } from '../e2e-web/support/csp-violations'

/**
 * GH88 — CSP des fenêtres du renderer desktop (specs/GH88-tests.md U6/AC2, relevé de phase 1).
 * Sans forge : profil isolé, démarrage, puis, si `POLENTA_E2E_DESKTOP_WORKSPACE` désigne un
 * workspace local (copie de la démo), ouverture du projet et des vues principales. Les violations
 * vont dans `e2e-web/.csp/desktop-gh88-csp.jsonl` (relevé commun, `scripts/csp-violations-report.ts`).
 */
const WORKSPACE = process.env['POLENTA_E2E_DESKTOP_WORKSPACE'] ?? ''

test.describe.configure({ mode: 'serial' })

const INDEX_URL = pathToFileURL(path.join(APP_ROOT, 'out', 'renderer', 'index.html')).href

let app: ElectronApplication
let page: Page
let seen: CspViolation[]
let logFile: string

test.beforeAll(async () => {
  ;({ app, page } = await launch(newProfile()))
  logFile = cspLogFile('desktop-gh88-csp.spec.ts')
  seen = await watchCspViolations(app.context())
  // Écouteur posé après la première page : rechargée pour qu'il voie le démarrage (par l'URL
  // d'`index.html` : le routeur a remplacé le chemin, qui n'existe pas sur le disque).
  await page.goto(INDEX_URL)
  await page.waitForLoadState('domcontentloaded')
})

// eslint-disable-next-line no-empty-pattern -- Playwright exige un motif objet pour le 1er argument (fixtures)
test.afterEach(async ({}, testInfo) => {
  const violations = flushCspViolations(seen, logFile, testInfo.title)
  if (CSP_ENFORCED) expect(violations, formatCspViolations(violations)).toEqual([])
})

test.afterAll(async () => {
  await app?.close()
})

test('AC2 — la fenêtre principale reçoit la politique (eval signalé ou refusé)', async () => {
  // Code confié à la page (minuterie avec chaîne) : `evaluate` passe par CDP, qui lève le contrôle.
  await page.evaluate(() => {
    const w = window as unknown as Record<string, unknown>
    w['__gh88Eval'] = 'pending'
    setTimeout("window.__gh88Eval = 'ran'", 0)
    setTimeout(() => { if (w['__gh88Eval'] === 'pending') w['__gh88Eval'] = 'blocked' }, 50)
  })
  const state = () => page.evaluate(() => (window as unknown as Record<string, unknown>)['__gh88Eval'])
  await expect.poll(state).not.toBe('pending')
  expect(await state()).toBe(CSP_ENFORCED ? 'blocked' : 'ran')
  await expect.poll(() => seen.filter(v => v.directive === 'script-src').length).toBeGreaterThan(0)
  const evalViolations = seen.filter(v => v.directive === 'script-src')
  expect(evalViolations[0]!.disposition).toBe(CSP_ENFORCED ? 'enforce' : 'report')
  expect(evalViolations[0]!.documentURI).toMatch(/^file/) // Chromium masque le chemin d'une page file://
  // Violation provoquée exprès : pas dans le relevé.
  seen.splice(0, seen.length, ...seen.filter(v => v.directive !== 'script-src'))
})

test('relevé — projet de démo et vues principales', async () => {
  test.skip(!WORKSPACE || !fs.existsSync(path.join(WORKSPACE, '.polenta', 'workspace.yaml')), 'POLENTA_E2E_DESKTOP_WORKSPACE absent')
  await page.evaluate(dir => window.polenta.invoke('workspace:mark-recent', dir), WORKSPACE)
  const projectId = Buffer.from(WORKSPACE, 'utf-8').toString('base64url')
  await page.goto(`${INDEX_URL}?__open=${encodeURIComponent(`/dashboard?projectId=${projectId}`)}`)
  await page.waitForLoadState('domcontentloaded')
  const bar = page.locator('button.w-12.h-12[title]')
  await expect(bar.first()).toBeVisible({ timeout: 60_000 })
  for (const title of await bar.evaluateAll(bs => bs.map(b => b.getAttribute('title') ?? ''))) {
    if (!title || /Compte|Paramètres|Account|Settings/.test(title)) continue
    await bar.and(page.locator(`[title="${title}"]`)).click()
    await page.waitForTimeout(1_500)
  }
})
