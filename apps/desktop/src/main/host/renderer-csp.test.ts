import { describe, expect, it, vi } from 'vitest'
import * as path from 'path'
import { pathToFileURL } from 'url'
import { appCsp } from '../../shared/csp'
import { installRendererCsp, rendererCspHeaders } from './renderer-csp'

const root = path.resolve('/app/resources/app.asar/out/renderer')
const indexUrl = `${pathToFileURL(path.join(root, 'index.html')).href}?__print=1`

describe('GH88 — CSP des fenêtres du renderer', () => {
  it('U6 — page du renderer buildé : en-tête selon la phase', () => {
    expect(rendererCspHeaders(indexUrl, { rendererRoot: root, enforced: false }))
      .toEqual({ 'Content-Security-Policy-Report-Only': [appCsp('desktop')] })
    expect(rendererCspHeaders(indexUrl, { rendererRoot: root, enforced: true }))
      .toEqual({ 'Content-Security-Policy': [appCsp('desktop')] })
  })

  it('U6 — serveur de dev : toujours Report-Only (D7)', () => {
    const opts = { rendererRoot: root, devUrl: 'http://localhost:5173', enforced: true }
    expect(rendererCspHeaders('http://localhost:5173/?__jump=1', opts))
      .toEqual({ 'Content-Security-Policy-Report-Only': [appCsp('desktop')] })
    expect(rendererCspHeaders('http://localhost:5173', opts)).not.toBeNull()
    expect(rendererCspHeaders('http://localhost:51734/', opts)).toBeNull()
  })

  it('U6 — autres URL : rien', () => {
    const opts = { rendererRoot: root, enforced: false }
    expect(rendererCspHeaders('https://forge.example.com/login', opts)).toBeNull()
    expect(rendererCspHeaders(pathToFileURL(path.resolve('/app/other/index.html')).href, opts)).toBeNull()
    expect(rendererCspHeaders(`${pathToFileURL(root).href}-evil/index.html`, opts)).toBeNull()
  })

  it('U7 — en-tête ajouté aux documents seulement, en-têtes existants conservés', () => {
    let listener: ((d: unknown, cb: (r: unknown) => void) => void) | undefined
    const session = { webRequest: { onHeadersReceived: vi.fn((l) => { listener = l }) } }
    installRendererCsp(session as never, { rendererRoot: root, enforced: false })
    const call = (resourceType: string) => {
      let result: unknown
      listener!({ url: indexUrl, resourceType, responseHeaders: { 'X-A': ['1'] } }, r => { result = r })
      return result
    }
    expect(call('mainFrame')).toEqual({ responseHeaders: { 'X-A': ['1'], 'Content-Security-Policy-Report-Only': [appCsp('desktop')] } })
    expect(call('subFrame')).toHaveProperty('responseHeaders')
    expect(call('script')).toEqual({})
  })
})
