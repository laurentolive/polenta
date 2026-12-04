import type { BrowserContext } from '@playwright/test'
import * as fs from 'fs'
import * as path from 'path'

/**
 * GH88 — relevé des violations de CSP (`securitypolicyviolation`) de toutes les pages et frames
 * d'un contexte (iframe de l'éditeur draw.io comprise). Phase 1 : écrites dans
 * `e2e-web/.csp/<spec>.jsonl`, regroupées par `scripts/csp-violations-report.ts`. Phase 2 : un
 * test qui en relève échoue (`setupSession`, AC4).
 */
export interface CspViolation {
  directive: string
  blockedURI: string
  sourceFile: string
  line: number
  disposition: string
  documentURI: string
  sample: string
}

/** `apps/desktop/e2e-web/.csp`, quel que soit le dossier d'où Playwright est lancé. */
export const CSP_DIR = path.join(__dirname, '..', '.csp')

declare global {
  interface Window { __polentaCspViolation?: (v: CspViolation) => void }
}

export async function watchCspViolations(context: BrowserContext): Promise<CspViolation[]> {
  const seen: CspViolation[] = []
  await context.exposeBinding('__polentaCspViolation', (_source, v: CspViolation) => { seen.push(v) })
  await context.addInitScript(() => {
    document.addEventListener('securitypolicyviolation', (e) => {
      window.__polentaCspViolation?.({
        directive: e.effectiveDirective || e.violatedDirective,
        blockedURI: e.blockedURI,
        sourceFile: e.sourceFile,
        line: e.lineNumber,
        disposition: e.disposition,
        documentURI: e.documentURI,
        sample: e.sample,
      })
    }, true)
  })
  return seen
}

/** Fichier de relevé d'une spec, vidé au début de la spec. */
export function cspLogFile(specFile: string): string {
  fs.mkdirSync(CSP_DIR, { recursive: true })
  const file = path.join(CSP_DIR, `${path.basename(specFile).replace(/\.spec\.ts$/, '')}.jsonl`)
  fs.writeFileSync(file, '')
  return file
}

/** Ajoute au relevé les violations relevées depuis le dernier appel, et les retire de `seen`. */
export function flushCspViolations(seen: CspViolation[], file: string, test: string): CspViolation[] {
  const batch = seen.splice(0, seen.length)
  if (batch.length) fs.appendFileSync(file, batch.map(v => JSON.stringify({ test, ...v })).join('\n') + '\n')
  return batch
}

export function formatCspViolations(list: CspViolation[]): string {
  return list.map(v => `${v.directive} ← ${v.blockedURI || '(inline)'} (${v.sourceFile || v.documentURI}:${v.line}) ${v.sample}`).join('\n')
}
