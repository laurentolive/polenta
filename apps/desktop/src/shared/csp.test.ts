import { describe, expect, it } from 'vitest'
import {
  APP_CSP, DRAWIO_EDITOR_CSP, INFO_PAGE_CSP, appCsp, cspForPath, cspHeaderName, injectCspMeta, serializeCsp,
} from './csp'

/** Valeurs d'une directive dans une politique sérialisée. */
function directive(policy: string, name: string): string[] | undefined {
  const found = policy.split(';').map(p => p.trim().split(/\s+/)).find(([n]) => n === name)
  return found?.slice(1)
}

describe('GH88 — CSP', () => {
  it.each(['desktop', 'web'] as const)('U1 — %s : script-src exactement self, ni unsafe-eval ni unsafe-inline', (target) => {
    const policy = appCsp(target)
    expect(directive(policy, 'script-src')).toEqual(["'self'"])
    for (const name of ['script-src', 'default-src']) {
      expect(directive(policy, name)).not.toContain("'unsafe-eval'")
      expect(directive(policy, name)).not.toContain("'unsafe-inline'")
    }
    expect(policy).not.toContain('unsafe-eval')
  })

  it('U2 — frame-ancestors en web seulement (interdit en meta)', () => {
    expect(directive(appCsp('web'), 'frame-ancestors')).toEqual(["'self'"])
    expect(directive(appCsp('desktop'), 'frame-ancestors')).toBeUndefined()
  })

  it('U3 — WebSocket autorisé, images distantes refusées', () => {
    const policy = appCsp('web')
    expect(directive(policy, 'connect-src')).toEqual(["'self'", 'ws:', 'wss:'])
    expect(directive(policy, 'img-src')).toEqual(["'self'", 'data:', 'blob:'])
    expect(directive(policy, 'object-src')).toEqual(["'none'"])
  })

  it('U4 — politique draw.io limitée au chemin de l’éditeur', () => {
    expect(cspForPath('/drawio-editor/index.html', false).value).toBe(serializeCsp(DRAWIO_EDITOR_CSP))
    expect(cspForPath('/drawio-editor/js/app.min.js', true).value).toContain("'unsafe-eval'")
    for (const p of ['/', '/web.html', '/assets/index-abc.js', '/drawio-editorX', '/x/drawio-editor/']) {
      expect(cspForPath(p, false).value).toBe(appCsp('web'))
    }
  })

  it('U5 — nom d’en-tête selon la phase', () => {
    expect(cspHeaderName(false)).toBe('Content-Security-Policy-Report-Only')
    expect(cspHeaderName(true)).toBe('Content-Security-Policy')
    expect(cspForPath('/', true).name).toBe('Content-Security-Policy')
  })

  it('page d’information : aucun script ni ressource', () => {
    const policy = serializeCsp(INFO_PAGE_CSP)
    expect(directive(policy, 'default-src')).toEqual(["'none'"])
    expect(directive(policy, 'script-src')).toBeUndefined()
  })

  it('U11 — meta insérée en tête de <head>, avant les scripts', () => {
    const html = '<!doctype html>\n<html>\n  <head>\n    <meta charset="UTF-8" />\n    <script type="module" src="/x.js"></script>\n  </head>\n</html>'
    const out = injectCspMeta(html, appCsp('desktop'))
    const meta = out.indexOf('http-equiv="Content-Security-Policy"')
    expect(meta).toBeGreaterThan(out.indexOf('<head>'))
    expect(meta).toBeLessThan(out.indexOf('<script'))
    expect(out).toContain(`content="${appCsp('desktop')}"`)
  })

  it('U11 — <head> avec attribut accepté, absence de <head> refusée', () => {
    expect(injectCspMeta('<html><head data-x="1"><script></script></head></html>', 'p'))
      .toMatch(/<head data-x="1">\s*<meta http-equiv="Content-Security-Policy" content="p" \/>/)
    expect(() => injectCspMeta('<html><body></body></html>', 'p')).toThrow(/<head>/)
    expect(() => injectCspMeta('<html><header></header></html>', 'p')).toThrow(/<head>/)
  })

  it('sérialisation stable', () => {
    expect(serializeCsp({ a: ['x', 'y'], b: ['z'] })).toBe('a x y; b z')
    expect(Object.keys(APP_CSP)[0]).toBe('default-src')
  })
})
