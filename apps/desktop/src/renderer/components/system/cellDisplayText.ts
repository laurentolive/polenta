import type { ObjectLink, ObjectTypeDefinition, SchemaField, TypeTreeNode } from '@polenta/types'
import { parseLinkColumn, type LinkColumnDirection } from './linkUtils'
import { isReflectionColumn, reflectionText, type ReflectionsData } from './ReflectionCell'

/**
 * GH499 — texte d'une cellule de la Vue Système, extrait d'`ExcelView` (GH136, GH224, GH210) pour
 * que le filtre par champ de la Vue Document compare exactement le texte filtré par la Vue Tableau.
 */
export interface CellTextContext {
  sectionNumbers?: ReadonlyMap<string, string>
  linksByObjectId?: ReadonlyMap<string, ObjectLink[]>
  /** Libellé du badge de vérification d'un élément (vide sans entrée de couverture). */
  coverageLabel?: (objectId: string) => string
  reflections?: ReflectionsData
  /** Statut : nom → libellé. */
  statusLabels?: Readonly<Record<string, string>>
  /** Champs enum à libellés (GH136), par nom. */
  enumLabelFields?: ReadonlyMap<string, SchemaField>
}

type CellObject = object | null | undefined

/** Champs enum à libellés d'un type (GH136). */
export function enumLabelFieldsOf(typeDef: ObjectTypeDefinition | undefined): Map<string, SchemaField> {
  return new Map((typeDef?.fields ?? []).filter(f => f.type === 'enum' && f.valueLabels).map(f => [f.name, f]))
}

/** GH137 — IDs liés d'un type de lien ; `both` sépare sortants et entrants par ` | `. */
export function linkCellText(
  linksByObjectId: ReadonlyMap<string, ObjectLink[]> | undefined, objectId: string, linkTypeName: string,
  direction: LinkColumnDirection = 'both',
): string {
  if (!linksByObjectId || !objectId) return ''
  const filtered = (linksByObjectId.get(objectId) ?? []).filter(l => l.type === linkTypeName)
  const outgoing = direction === 'in' ? [] : filtered.filter(l => l.sourceId === objectId).map(l => l.targetId)
  const incoming = direction === 'out' ? [] : filtered.filter(l => l.targetId === objectId).map(l => l.sourceId)
  const parts: string[] = []
  if (outgoing.length > 0) parts.push(outgoing.join(', '))
  if (incoming.length > 0) parts.push(incoming.join(', '))
  return parts.join(' | ')
}

function fieldValue(obj: object, field: string): string {
  const val = (obj as Record<string, unknown>)[field]
  return val === undefined || val === null ? '' : String(val)
}

/** Valeur brute (éditée) d'une cellule. */
export function rawCellText(node: TypeTreeNode, obj: CellObject, col: string, ctx: CellTextContext): string {
  if (col === 'section') return ctx.sectionNumbers?.get(node.id) ?? ''
  if (col === 'name') return node.name
  const link = parseLinkColumn(col)
  if (link) return linkCellText(ctx.linksByObjectId, node.objectId ?? '', link.typeName, link.direction)
  return obj ? fieldValue(obj, col) : (col === 'id' ? node.objectId ?? '' : '')
}

/** Texte affiché : libellé du statut, d'une valeur d'enum, du badge de vérification, d'un reflet. */
export function displayCellText(node: TypeTreeNode, obj: CellObject, col: string, ctx: CellTextContext): string {
  if (col === 'coverageStatus') return node.objectId && ctx.coverageLabel ? ctx.coverageLabel(node.objectId) : ''
  if (isReflectionColumn(col)) return reflectionText(col, node.objectId ? ctx.reflections?.byId.get(node.objectId) : undefined)
  const text = rawCellText(node, obj, col, ctx)
  if (col === 'status') return ctx.statusLabels?.[text] ?? text
  const field = text ? ctx.enumLabelFields?.get(col) : undefined
  return field?.valueLabels?.[text] ?? text
}
