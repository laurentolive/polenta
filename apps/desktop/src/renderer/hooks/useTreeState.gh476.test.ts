import { describe, expect, it } from 'vitest'
import type { TypeTreeNode } from '@polenta/types'
import { treeAncestorIds } from './useTreeState'

const item = (id: string): TypeTreeNode => ({ id, kind: 'item', name: id, objectId: id.toUpperCase(), children: [] })
const folder = (id: string, children: TypeTreeNode[]): TypeTreeNode => ({ id, kind: 'folder', name: id, children })

// a ─ a1 ─ x
//   └ a2
// b
const root = [folder('a', [folder('a1', [item('x')]), item('a2')]), item('b')]

describe('GH476 — treeAncestorIds', () => {
  it('U1 — dossiers parents, de la racine au parent direct', () => {
    expect(treeAncestorIds(root, 'x')).toEqual(['a', 'a1'])
    expect(treeAncestorIds(root, 'a2')).toEqual(['a'])
  })

  it('U2 — élément ou dossier de premier niveau : aucun parent', () => {
    expect(treeAncestorIds(root, 'b')).toEqual([])
    expect(treeAncestorIds(root, 'a')).toEqual([])
  })

  it('U3 — nœud absent de l’arbre : null (pas encore reçu, à ne pas confondre avec « sans parent »)', () => {
    expect(treeAncestorIds(root, 'zz')).toBeNull()
    expect(treeAncestorIds([], 'x')).toBeNull()
  })
})
