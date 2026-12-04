/**
 * GH88 — regroupe les violations de CSP relevées par les e2e web (`e2e-web/.csp/*.jsonl`, phase 1)
 * en un tableau Markdown : une ligne par (directive, URI bloquée, source), avec le nombre
 * d'occurrences et des exemples de specs. Sortie sur stdout (reprise dans specs/GH88-violations.md).
 *
 *   tsx scripts/csp-violations-report.ts [dossier]
 */
import * as fs from 'fs'
import * as path from 'path'

interface Row { test: string; directive: string; blockedURI: string; sourceFile: string; line: number; disposition: string; documentURI: string; sample: string }

const dir = process.argv[2] ?? path.join(__dirname, '..', 'e2e-web', '.csp')
const files = fs.existsSync(dir) ? fs.readdirSync(dir).filter(f => f.endsWith('.jsonl')) : []

/** Chemin d'URL sans origine ni requête, empreinte de chunk réduite (`index-AbC123.js` → `index-*.js`). */
function short(uri: string): string {
  if (!uri || !/^[a-z]+:/i.test(uri)) return uri || '(inline)'
  try {
    const u = new URL(uri)
    if (u.protocol === 'data:' || u.protocol === 'blob:') return `${u.protocol}…`
    return u.pathname.replace(/-[A-Za-z0-9_-]{8}\.(js|css)$/, '-*.$1')
  } catch {
    return uri
  }
}

const groups = new Map<string, { rows: Row[]; specs: Set<string>; docs: Set<string> }>()
for (const file of files) {
  const spec = file.replace(/\.jsonl$/, '')
  for (const line of fs.readFileSync(path.join(dir, file), 'utf8').split('\n')) {
    if (!line.trim()) continue
    const row = JSON.parse(line) as Row
    const key = [row.directive, short(row.blockedURI), short(row.sourceFile), row.sample].join('|')
    const g = groups.get(key) ?? { rows: [], specs: new Set(), docs: new Set() }
    g.rows.push(row)
    g.specs.add(spec)
    g.docs.add(short(row.documentURI))
    groups.set(key, g)
  }
}

const sorted = [...groups.values()].sort((a, b) => b.specs.size - a.specs.size || b.rows.length - a.rows.length)
const cell = (s: string) => s.replace(/\|/g, '\\|').replace(/\n/g, ' ')
console.log(`Specs relevées : ${files.length} — violations : ${sorted.reduce((n, g) => n + g.rows.length, 0)} — groupes : ${sorted.length}\n`)
console.log('| # | Directive | Bloqué | Source (ligne) | Extrait | Documents | Occurrences | Specs (exemples) |')
console.log('|---|-----------|--------|----------------|---------|-----------|-------------|------------------|')
sorted.forEach((g, i) => {
  const r = g.rows[0]!
  const specs = [...g.specs]
  console.log(`| V${i + 1} | ${r.directive} | ${cell(short(r.blockedURI))} | ${cell(short(r.sourceFile))}:${r.line} | ${cell(r.sample ? '`' + r.sample.slice(0, 40) + '`' : '')} | ${cell([...g.docs].slice(0, 3).join(', '))} | ${g.rows.length} | ${specs.length} : ${specs.slice(0, 4).join(', ')}${specs.length > 4 ? '…' : ''} |`)
})
