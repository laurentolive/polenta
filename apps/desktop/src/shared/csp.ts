/**
 * GH88 — Content-Security-Policy de l'application (specs/GH88.md, GH88-design.md) : seule source
 * des politiques, lue par le main (renderer desktop, page de retour OAuth), le serveur web, les
 * configurations Vite et les tests e2e. Ni Node ni DOM ici.
 */

/**
 * Phase de la CSP (spec § Phases). `false` : phase 1, politique en `Report-Only` (rien n'est
 * bloqué, les violations sont relevées). `true` : phase 2, politique appliquée (meta du desktop
 * buildé, en-tête du serveur web). Le développement reste en `Report-Only` (D7).
 *
 * Phase 2 depuis le sprint 2 : relevé de phase 1 sans violation (specs/GH88-violations.md, validé
 * 2026-12-04). Revenir à `false` le temps de relever les violations d'une nouvelle bibliothèque.
 */
export const CSP_ENFORCED = true

export type CspDirectives = Readonly<Record<string, readonly string[]>>

/** Politique de l'application (spec § Politique cible). */
export const APP_CSP: CspDirectives = {
  'default-src': ["'self'"],
  'script-src': ["'self'"],                     // D2 : ni unsafe-eval ni unsafe-inline
  'style-src': ["'self'", "'unsafe-inline'"],   // D1 : styles inline (richtext GH299, vega, React)
  'img-src': ["'self'", 'data:', 'blob:'],      // D6 : pas d'image distante
  'connect-src': ["'self'", 'ws:', 'wss:'],     // bridge web /events, HMR en dev
  'font-src': ["'self'", 'data:'],
  'worker-src': ["'self'", 'blob:'],
  'frame-src': ["'self'"],                      // éditeur draw.io web, same-origin (D5)
  'object-src': ["'none'"],
  'base-uri': ["'self'"],
  'form-action': ["'self'"],
}

/**
 * D5 — page de l'éditeur draw.io embarqué (`/drawio-editor/`, client web) : son bundle exige
 * `unsafe-eval` et des scripts inline. Limité à ce chemin ; la politique de l'application ne s'y
 * applique pas (l'iframe a sa propre réponse HTTP).
 */
export const DRAWIO_EDITOR_CSP: CspDirectives = {
  'default-src': ["'self'"],
  'script-src': ["'self'", "'unsafe-inline'", "'unsafe-eval'"],
  'style-src': ["'self'", "'unsafe-inline'"],
  'img-src': ["'self'", 'data:', 'blob:'],
  'connect-src': ["'self'"],
  'font-src': ["'self'", 'data:'],
  'worker-src': ["'self'", 'blob:'],
  'frame-src': ["'self'"],
  'object-src': ["'none'"],
  'base-uri': ["'self'"],
  'frame-ancestors': ["'self'"],
}

/**
 * D8 — pages d'information servies hors renderer (déconnexion, accès révoqué, erreurs de connexion
 * du serveur web ; page de retour OAuth du desktop) : aucun script, aucune ressource, styles inline
 * seulement. Appliquée dès la phase 1 (rien à mesurer sur ces pages).
 */
export const INFO_PAGE_CSP: CspDirectives = {
  'default-src': ["'none'"],
  'style-src': ["'unsafe-inline'"],
  'base-uri': ["'none'"],
  'form-action': ["'none'"],
  'frame-ancestors': ["'none'"],
}

export const DRAWIO_EDITOR_PATH = '/drawio-editor/'

export function serializeCsp(directives: CspDirectives): string {
  return Object.entries(directives).map(([name, values]) => [name, ...values].join(' ')).join('; ')
}

/**
 * Politique de l'application. Le web ajoute `frame-ancestors` (anti-encadrement), qui n'existe
 * qu'en en-tête : en meta (desktop) le navigateur l'ignore avec un avertissement.
 */
export function appCsp(target: 'desktop' | 'web'): string {
  return serializeCsp(target === 'web' ? { ...APP_CSP, 'frame-ancestors': ["'self'"] } : APP_CSP)
}

export type CspHeaderName = 'Content-Security-Policy' | 'Content-Security-Policy-Report-Only'

export function cspHeaderName(enforced: boolean): CspHeaderName {
  return enforced ? 'Content-Security-Policy' : 'Content-Security-Policy-Report-Only'
}

/** Politique d'une réponse du client web selon son chemin (serveur web et serveur de dev). */
export function cspForPath(pathname: string, enforced: boolean): { name: CspHeaderName; value: string } {
  const value = pathname.startsWith(DRAWIO_EDITOR_PATH) ? serializeCsp(DRAWIO_EDITOR_CSP) : appCsp('web')
  return { name: cspHeaderName(enforced), value }
}

/**
 * Meta CSP insérée en tête de `<head>` (desktop buildé, phase 2) : avant tout script ou style. Sans
 * `<head>`, erreur : le build échoue plutôt que de livrer une page sans politique.
 */
export function injectCspMeta(html: string, policy: string): string {
  const head = /<head(\s[^>]*)?>/i
  if (!head.test(html)) throw new Error('GH88 — <head> introuvable : meta CSP non insérée')
  const meta = `<meta http-equiv="Content-Security-Policy" content="${policy}" />`
  return html.replace(head, match => `${match}\n    ${meta}`)
}
