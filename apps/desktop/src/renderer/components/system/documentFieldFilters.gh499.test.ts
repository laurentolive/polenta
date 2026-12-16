import { describe, expect, it } from 'vitest'
import type { LinkTypeDefinition, ObjectLink, ObjectTypeDefinition, TypeTreeNode } from '@polenta/types'
import { activeColumnFilters, removeColumnFilter, type ColumnFilters } from '../grid/columnFilters'
import { NO_FILTER_OPTIONS } from '../../lib/textFilter'
import { displayCellText, enumLabelFieldsOf, linkCellText, rawCellText, type CellTextContext } from './cellDisplayText'
import { documentFilterFields, fieldFilterKeep } from './documentFieldFilters'

const typeDef = {
  name: 'exig', label: 'Exigence', prefix: 'EX', category: 'requirement',
  fields: [
    { name: 'priority', label: 'Priorité', type: 'enum', values: ['high', 'low'], valueLabels: { high: 'Haute', low: 'Basse' } },
    { name: 'note', label: 'Note', type: 'text' },
  ],
  statuses: [{ name: 'draft', label: 'Brouillon' }, { name: 'approved', label: 'Approuvé' }],
} as unknown as ObjectTypeDefinition

const item = (objectId: string, name = objectId): TypeTreeNode => ({ id: `n-${objectId}`, kind: 'item', name, objectId, children: [] })
const folder = (id: string, children: TypeTreeNode[]): TypeTreeNode => ({ id, kind: 'folder', name: id, children })

const links: ObjectLink[] = [
  { id: 'l1', type: 'refines', sourceId: 'EX-1', targetId: 'EX-2' },
  { id: 'l2', type: 'refines', sourceId: 'EX-3', targetId: 'EX-1' },
] as unknown as ObjectLink[]
const linksByObjectId = new Map<string, ObjectLink[]>([['EX-1', links], ['EX-2', [links[0]]], ['EX-3', [links[1]]]])

const ctx: CellTextContext = {
  sectionNumbers: new Map([['n-EX-1', '1.2']]),
  linksByObjectId,
  coverageLabel: id => (id === 'EX-1' ? 'Couvert' : ''),
  statusLabels: { draft: 'Brouillon', approved: 'Approuvé' },
  enumLabelFields: enumLabelFieldsOf(typeDef),
}

describe('GH499 — cellDisplayText (règle de la Vue Tableau)', () => {
  const obj = { id: 'EX-1', status: 'approved', priority: 'high', note: 'batterie' }
  it('section, nom, ID sans objet, champ brut', () => {
    expect(rawCellText(item('EX-1', 'Titre'), obj, 'section', ctx)).toBe('1.2')
    expect(rawCellText(item('EX-1', 'Titre'), obj, 'name', ctx)).toBe('Titre')
    expect(rawCellText(item('EX-9'), undefined, 'id', ctx)).toBe('EX-9')
    expect(rawCellText(item('EX-1'), obj, 'note', ctx)).toBe('batterie')
  })
  it('liens : deux sens séparés par « | », un seul sens', () => {
    expect(rawCellText(item('EX-1'), obj, 'link::refines', ctx)).toBe('EX-2 | EX-3')
    expect(rawCellText(item('EX-1'), obj, 'link-out::refines', ctx)).toBe('EX-2')
    expect(linkCellText(linksByObjectId, 'EX-1', 'refines', 'in')).toBe('EX-3')
  })
  it('libellés : statut, enum, couverture', () => {
    expect(displayCellText(item('EX-1'), obj, 'status', ctx)).toBe('Approuvé')
    expect(rawCellText(item('EX-1'), obj, 'status', ctx)).toBe('approved')
    expect(displayCellText(item('EX-1'), obj, 'priority', ctx)).toBe('Haute')
    expect(displayCellText(item('EX-1'), obj, 'coverageStatus', ctx)).toBe('Couvert')
    expect(displayCellText(item('EX-2'), obj, 'coverageStatus', ctx)).toBe('')
  })
})

describe('GH499 — documentFilterFields', () => {
  const linkTypes = [
    { name: 'refines', labelSourceToTarget: 'raffine', labelTargetToSource: 'est raffinée par', sourceRefs: ['requirement'], targetRefs: ['requirement'] },
    { name: 'verification', labelSourceToTarget: 'vérifie', labelTargetToSource: 'est vérifiée par', sourceRefs: ['test'], targetRefs: ['requirement'] },
  ] as unknown as LinkTypeDefinition[]
  const fields = (category: string) => documentFilterFields({
    typeDef: { ...typeDef, category } as ObjectTypeDefinition, linkTypes, objectTypeRef: 'root::exig',
    computed: [{ key: 'query::Q1', label: 'Dernier résultat' }], systemLabel: k => `sys:${k}`,
  })

  it('en-tête, système, champs du type, colonnes calculées, un lien par type ; pas d’étapes', () => {
    const keys = fields('requirement').map(f => f.key)
    expect(keys).toEqual([
      'section', 'name', 'id', 'status', 'version', 'createdAt', 'author',
      'coverageStatus', 'designStatus', 'validationStatus',
      'priority', 'note', 'query::Q1', 'link::refines', 'link::verification',
    ])
    expect(keys).not.toContain('steps')
    expect(fields('requirement').find(f => f.key === 'priority')!.label).toBe('Priorité')
  })

  it('vérification et reflets réservés aux exigences', () => {
    const keys = fields('test').map(f => f.key)
    expect(keys).not.toContain('coverageStatus')
    expect(keys).not.toContain('designStatus')
  })
})

describe('GH499 — fieldFilterKeep', () => {
  const root = [
    folder('A', [item('EX-1'), item('EX-2')]),
    folder('B', [item('EX-3'), { id: 'n-orphan', kind: 'item', name: 'sans objet', children: [] }]),
  ]
  const objects = new Map(Object.entries({
    'EX-1': { id: 'EX-1', status: 'approved', priority: 'high', note: 'batterie' },
    'EX-2': { id: 'EX-2', status: 'draft', priority: 'high', note: 'moteur' },
    'EX-3': { id: 'EX-3', status: 'approved', priority: 'low', note: 'batterie' },
  }))
  const opts = (o: Partial<typeof NO_FILTER_OPTIONS> = {}) => ({ ...NO_FILTER_OPTIONS, ...o })
  const keys = ['status', 'priority', 'note']
  const run = (filters: ColumnFilters) =>
    fieldFilterKeep(root, objects, activeColumnFilters(filters, keys), (n, o, k) => displayCellText(n, o, k, ctx))

  it('sans filtre actif : rien n’est exclu', () => {
    expect(run({})).toBeUndefined()
    expect(run({ note: { text: '', options: opts() } })).toBeUndefined()
  })
  it('un champ, sur le libellé affiché', () => {
    expect([...run({ priority: { text: 'Haute', options: opts() } })!]).toEqual(['EX-1', 'EX-2'])
  })
  it('deux champs : ET', () => {
    expect([...run({ priority: { text: 'haute', options: opts() }, status: { text: 'approuv', options: opts() } })!]).toEqual(['EX-1'])
  })
  it('regex invalide : sans effet', () => {
    expect(run({ note: { text: '(', options: opts({ regex: true }) } })).toBeUndefined()
  })
  it('removeColumnFilter retire une clé, même objet si absente', () => {
    const f: ColumnFilters = { note: { text: 'x', options: opts() } }
    expect(removeColumnFilter(f, 'note')).toEqual({})
    expect(removeColumnFilter(f, 'status')).toBe(f)
  })
})
