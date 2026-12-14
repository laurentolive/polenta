import { describe, expect, it } from 'vitest'
import type { TypeTreeNode } from '@polenta/types'
import { refreshTreeFromDisk } from './treeRefresh'

// GH490 — arbre affiché mis à jour par une relecture du disque, rangement local préservé.

const item = (objectId: string, name: string, id = `item-${objectId}`): TypeTreeNode =>
  ({ id, kind: 'item', name, objectId, children: [] })
const folder = (id: string, name: string, children: TypeTreeNode[]): TypeTreeNode =>
  ({ id, kind: 'folder', name, children } as TypeTreeNode)

describe('refreshTreeFromDisk', () => {
  const prevDisk = [folder('f1', 'Perf', [item('R1', 'Ancien', 'n1')]), item('R2', 'Deux')]

  it('titre modifié sur disque : repris, élément à sa place', () => {
    const next = [folder('f1', 'Perf', [item('R1', 'Nouveau', 'n1')]), item('R2', 'Deux')]
    expect(refreshTreeFromDisk(prevDisk, prevDisk, next)).toEqual(next)
  })

  it('objet créé sur disque : ajouté en fin de racine', () => {
    const next = [...prevDisk, item('R3', 'Trois')]
    expect(refreshTreeFromDisk(prevDisk, prevDisk, next)).toEqual(next)
  })

  it('objet disparu du disque : retiré de l\'arbre affiché', () => {
    const next = [folder('f1', 'Perf', [item('R1', 'Ancien', 'n1')])]
    expect(refreshTreeFromDisk(prevDisk, prevDisk, next)).toEqual(next)
  })

  it('rangement local non enregistré conservé, titres repris', () => {
    // L'utilisateur a sorti R1 du dossier et retiré R2 (non enregistré).
    const local = [folder('f1', 'Perf', []), item('R1', 'Ancien', 'n1')]
    const next = [folder('f1', 'Perf', [item('R1', 'Nouveau', 'n1')]), item('R2', 'Deux')]
    expect(refreshTreeFromDisk(local, prevDisk, next)).toEqual([folder('f1', 'Perf', []), item('R1', 'Nouveau', 'n1')])
  })

  it('objet déjà ajouté localement (création dans l\'app) : pas de doublon', () => {
    const local = [...prevDisk, item('R3', 'Trois', 'local-uuid')]
    const next = [...prevDisk, item('R3', 'Trois')]
    expect(refreshTreeFromDisk(local, prevDisk, next)).toEqual(local)
  })

  it('relecture identique : arbre inchangé', () => {
    expect(refreshTreeFromDisk(prevDisk, prevDisk, prevDisk)).toEqual(prevDisk)
  })
})
