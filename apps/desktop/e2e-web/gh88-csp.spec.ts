import { test, expect } from '@playwright/test'
import { setupSession } from './support/session'
import { CSP_ENFORCED, DRAWIO_EDITOR_CSP, INFO_PAGE_CSP, appCsp, cspHeaderName, serializeCsp } from '../src/shared/csp'

/**
 * GH88 — Content-Security-Policy du client web (specs/GH88-tests.md E1, E3, E7, E8). Le relevé des
 * violations sur tous les parcours est fait par `setupSession` (AC4, AC9).
 */
const s = setupSession()
const header = cspHeaderName(CSP_ENFORCED).toLowerCase()

test('E1 — page, fallback SPA et assets portent la politique de l’application (AC1)', async () => {
  const page = await s.context.request.get('/')
  expect(page.headers()[header]).toBe(appCsp('web'))
  const html = await page.text()
  const script = html.match(/<script[^>]+src="([^"]+)"/)?.[1]
  expect(script, 'script du build dans web.html').toBeTruthy()
  for (const url of [script!, '/dashboard', '/web.html']) {
    const res = await s.context.request.get(url)
    expect(res.status(), url).toBe(200)
    const policy = res.headers()[header]
    expect(policy, url).toBe(appCsp('web'))
    expect(policy).toContain("script-src 'self';")
    expect(policy).not.toContain('unsafe-eval')
  }
})

test('E3 — le bridge reçoit ses événements /events, sans violation connect-src (AC8)', async () => {
  const sockets: string[] = []
  s.page.on('websocket', ws => sockets.push(ws.url()))
  await s.page.reload()
  await s.page.waitForLoadState('networkidle')
  await expect.poll(() => sockets.some(u => /\/events$/.test(u))).toBe(true)
  // Les violations éventuelles (connect-src comprise) sont relevées par setupSession.
})

test('E4 — eval refusé (AC3) ; signalé sans blocage si la CSP est en Report-Only', async () => {
  // `page.evaluate` passe par CDP, qui lève le contrôle d'eval : le code évalué est confié à la
  // page (minuterie avec chaîne), qui l'exécute dans son propre contexte, soumis à la CSP.
  // Message console de la violation : « Refused to evaluate… » ou « Evaluating a string… » selon la version.
  s.allowConsoleErrors(/Refused to evaluate a string as JavaScript|Evaluating a string as JavaScript violates/)
  await s.page.evaluate(() => {
    const w = window as unknown as Record<string, unknown>
    w['__gh88Eval'] = 'pending'
    setTimeout("window.__gh88Eval = 'ran'", 0)
    setTimeout(() => { if (w['__gh88Eval'] === 'pending') w['__gh88Eval'] = 'blocked' }, 50)
  })
  await expect.poll(() => s.page.evaluate(() => (window as unknown as Record<string, unknown>)['__gh88Eval'])).not.toBe('pending')
  expect(await s.page.evaluate(() => (window as unknown as Record<string, unknown>)['__gh88Eval'])).toBe(CSP_ENFORCED ? 'blocked' : 'ran')
  let seen: string[] = []
  await expect.poll(() => (seen = [...seen, ...s.takeCspViolations().map(v => v.directive)]).length).toBeGreaterThan(0)
  expect(seen).toEqual(['script-src'])
})

test('E7 — l’éditeur draw.io a sa propre politique, pas celle de l’application (AC7)', async () => {
  const res = await s.context.request.get('/drawio-editor/index.html?embed=1&proto=json')
  expect(res.status()).toBe(200)
  expect(res.headers()[header]).toBe(serializeCsp(DRAWIO_EDITOR_CSP))
})

test('E8 — page d’information : politique dédiée, appliquée (AC12)', async () => {
  const res = await s.context.request.get('/auth/logged-out')
  expect(res.status()).toBe(200)
  expect(res.headers()['content-security-policy']).toBe(serializeCsp(INFO_PAGE_CSP))
  const info = await s.context.newPage()
  try {
    await info.goto('/auth/logged-out')
    await expect(info.getByText('Vous êtes déconnecté.')).toBeVisible()
    // Le style inline de la page s'applique (style-src 'unsafe-inline').
    expect(await info.locator('body').evaluate(b => getComputedStyle(b).maxWidth)).not.toBe('none')
  } finally {
    await info.close()
  }
})
