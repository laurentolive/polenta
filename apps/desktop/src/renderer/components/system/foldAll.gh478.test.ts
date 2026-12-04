import { describe, it, expect } from 'vitest'
import type { TypeTreeNode } from '@polenta/types'
import { collapsibleFolderIds, foldAllAction } from './foldAll'

const item = (id: string): TypeTreeNode => ({ id, kind: 'item', name: id, objectId: id, children: [] })
const folder = (id: string, children: TypeTreeNode[]): TypeTreeNode => ({ id, kind: 'folder', name: id, children })

// f1 { i1, f2 { i2 } }, f3 {} (vide), i3 à la racine
const root = [folder('f1', [item('i1'), folder('f2', [item('i2')])]), folder('f3', []), item('i3')]

describe('GH478 — tout déplier / tout replier', () => {
  it('dossiers repliables : tous niveaux, sans les dossiers vides', () => {
    expect(collapsibleFolderIds(root)).toEqual(['f1', 'f2'])
  })

  it('rien de replié → tout replier (tous niveaux)', () => {
    expect(foldAllAction(root, [])).toEqual({ action: 'collapse', next: ['f1', 'f2'] })
  })

  it('un dossier replié, même imbriqué → tout déplier', () => {
    expect(foldAllAction(root, ['f2'])).toEqual({ action: 'expand', next: [] })
  })

  it('ID obsolètes ou dossier vide seuls dans la liste : ne comptent pas comme repliés', () => {
    expect(foldAllAction(root, ['gone', 'f3'])).toEqual({ action: 'collapse', next: ['f1', 'f2'] })
  })

  it('aucun dossier repliable → pas de bouton', () => {
    expect(foldAllAction([item('a'), folder('vide', [])], [])).toBeNull()
    expect(foldAllAction([], [])).toBeNull()
  })
})
