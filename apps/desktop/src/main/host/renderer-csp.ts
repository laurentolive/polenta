import { pathToFileURL } from 'url'
import type { Session } from 'electron'
import { appCsp, cspHeaderName } from '../../shared/csp'

/**
 * GH88 — CSP des fenêtres du renderer desktop (principale, impression PDF, snapshot draw.io), posée
 * en en-tête de réponse par `session.webRequest` : vaut en `file://` (vérifié sous Electron 45,
 * specs/GH88-design.md) comme sur le serveur de dev. Phase 1 : `Report-Only`. Phase 2 : appliquée
 * au build (en plus de la meta d'`index.html`), toujours `Report-Only` en dev (D7, preamble Fast
 * Refresh de Vite).
 */
export interface RendererCspOptions {
  /** Dossier du renderer buildé (`out/renderer`). */
  rendererRoot: string
  /** `ELECTRON_RENDERER_URL` en dev. */
  devUrl?: string
  enforced: boolean
}

export function rendererCspHeaders(url: string, opts: RendererCspOptions): Record<string, string[]> | null {
  if (!isRendererUrl(url, opts)) return null
  return { [cspHeaderName(opts.enforced && !opts.devUrl)]: [appCsp('desktop')] }
}

function isRendererUrl(url: string, { rendererRoot, devUrl }: RendererCspOptions): boolean {
  if (devUrl) return url.startsWith(devUrl.replace(/\/?$/, '/')) || url === devUrl
  const root = pathToFileURL(rendererRoot).href.replace(/\/?$/, '/')
  // Lettre de lecteur et casse des dossiers sous Windows : comparaison insensible à la casse.
  return process.platform === 'win32'
    ? url.toLowerCase().startsWith(root.toLowerCase())
    : url.startsWith(root)
}

/** Seul écouteur `onHeadersReceived` de la session (Electron n'en garde qu'un). */
export function installRendererCsp(session: Pick<Session, 'webRequest'>, opts: RendererCspOptions): void {
  session.webRequest.onHeadersReceived((details, callback) => {
    // Une CSP d'en-tête ne vaut que pour un document.
    const csp = details.resourceType === 'mainFrame' || details.resourceType === 'subFrame'
      ? rendererCspHeaders(details.url, opts)
      : null
    callback(csp ? { responseHeaders: { ...details.responseHeaders, ...csp } } : {})
  })
}
