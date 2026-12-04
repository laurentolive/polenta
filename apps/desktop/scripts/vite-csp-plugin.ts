/**
 * GH88 — plugins Vite de la CSP (specs/GH88-design.md) :
 *  - `cspMetaPlugin` (renderer desktop, build) : meta CSP en tête d'`index.html`, seulement en
 *    phase 2 (`CSP_ENFORCED`) — une meta ne peut pas être en `Report-Only`. Jamais en dev (D7).
 *  - `cspDevHeaderPlugin` (client web, `pnpm dev:web`) : en-tête `Report-Only` sur les réponses du
 *    serveur de dev, comme le serveur web en production mais sans blocage (preamble Fast Refresh).
 */
import type { Plugin } from 'vite'
import { CSP_ENFORCED, appCsp, cspForPath, injectCspMeta } from '../src/shared/csp'

export function cspMetaPlugin(): Plugin {
  return {
    name: 'polenta-csp-meta',
    apply: 'build',
    transformIndexHtml: html => (CSP_ENFORCED ? injectCspMeta(html, appCsp('desktop')) : html),
  }
}

export function cspDevHeaderPlugin(): Plugin {
  return {
    name: 'polenta-csp-dev-header',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const csp = cspForPath((req.url ?? '/').split('?')[0], false)
        res.setHeader(csp.name, csp.value)
        next()
      })
    },
  }
}
