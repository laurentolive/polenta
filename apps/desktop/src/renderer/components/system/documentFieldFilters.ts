import type { LinkTypeDefinition, ObjectTypeDefinition, TypeTreeNode } from '@polenta/types'
import type { ActiveColumnFilter } from '../grid/columnFilters'
import { getRelevantLinkTypes, linkColumnLabel } from './linkUtils'

/**
 * GH499 — filtre par champ de la Vue Document : champs proposés et éléments retenus. Même règle que
 * le filtre de colonne de la Vue Tableau (texte affiché, ET entre champs) ; les champs non affichés
 * dans le Document sont filtrables aussi.
 */

/** Toujours affichés dans l'en-tête d'une carte du Document (cf. `WordView.ItemCard`). */
export const DOCUMENT_HEADER_FIELDS = ['section', 'name', 'id', 'status', 'version'] as const

const OPTIONAL_SYSTEM_FIELDS = ['createdAt', 'author']
const REQUIREMENT_ONLY_FIELDS = ['coverageStatus', 'designStatus', 'validationStatus']

export interface DocumentFilterField {
  key: string
  label: string
}

/**
 * Champs proposés, dans l'ordre de l'onglet Document de 👁 (en-tête, système, champs du type,
 * colonnes calculées, un type de lien par case) ; pas d'`Étapes` (non filtrable, comme en Tableau).
 * `systemLabel` : libellé d'un champ système (mêmes clés i18n que 👁).
 */
export function documentFilterFields(opts: {
  typeDef: ObjectTypeDefinition | undefined
  linkTypes: LinkTypeDefinition[]
  objectTypeRef: string | undefined
  computed: ReadonlyArray<{ key: string; label: string }>
  systemLabel: (key: string) => string
}): DocumentFilterField[] {
  const { typeDef, linkTypes, objectTypeRef, computed, systemLabel } = opts
  const category = typeDef?.category
  const out: DocumentFilterField[] = []
  const seen = new Set<string>()
  const push = (key: string, label: string) => {
    if (seen.has(key)) return
    seen.add(key)
    out.push({ key, label })
  }
  for (const key of [...DOCUMENT_HEADER_FIELDS, ...OPTIONAL_SYSTEM_FIELDS]) push(key, systemLabel(key))
  if (category === 'requirement') for (const key of REQUIREMENT_ONLY_FIELDS) push(key, systemLabel(key))
  for (const f of typeDef?.fields ?? []) push(f.name, f.label || f.name)
  for (const c of computed) push(c.key, c.label)
  for (const { lt } of getRelevantLinkTypes(linkTypes, objectTypeRef, category)) {
    push(`link::${lt.name}`, linkColumnLabel(lt, 'both', objectTypeRef, category) || lt.name)
  }
  return out
}

/**
 * IDs des éléments qui passent tous les filtres actifs ; `undefined` sans filtre actif (rien
 * n'est exclu). `textOf` : texte affiché du champ, celui de la Vue Tableau.
 */
export function fieldFilterKeep<O>(
  root: readonly TypeTreeNode[],
  objectsById: ReadonlyMap<string, O>,
  active: readonly ActiveColumnFilter[],
  textOf: (node: TypeTreeNode, obj: O | undefined, key: string) => string,
): Set<string> | undefined {
  if (active.length === 0) return undefined
  const keep = new Set<string>()
  const visit = (nodes: readonly TypeTreeNode[]) => {
    for (const node of nodes) {
      if (node.kind === 'folder') { visit(node.children); continue }
      if (!node.objectId) continue
      const obj = objectsById.get(node.objectId)
      if (active.every(({ key, re }) => re.test(textOf(node, obj, key)))) keep.add(node.objectId)
    }
  }
  visit(root)
  return keep
}
