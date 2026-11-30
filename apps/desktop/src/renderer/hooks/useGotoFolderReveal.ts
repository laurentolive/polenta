import { useEffect, useMemo } from 'react'
import type { TypeTreeNode } from '@polenta/types'
import { treeAncestorIds } from './useTreeState'

export interface GotoFolderRevealOptions {
  root: TypeTreeNode[]
  /** Cible « goto » (clic dans l'arbre, lien suivi, création) et son numéro de requête. */
  gotoNodeId?: string | null
  gotoSeq?: number
  /** Titres de dossiers masqués (liste plate) : le repli est ignoré, rien à déplier. */
  foldersHidden: boolean
  /** Dossiers repliés de la vue, détenus par SystemView. */
  collapsedFolders: string[]
  onCollapsedFoldersChange: (ids: string[]) => void
}

/**
 * GH476 — la cible « goto » est dans un dossier replié de la Vue Excel ou Document : ses dossiers
 * parents sont dépliés, comme dans l'arbre latéral (GH229), pour que la ligne ou la carte existe
 * et soit défilée. Le dépliage n'a lieu qu'à chaque nouvelle demande (ou quand la cible apparaît
 * dans l'arbre) : un repli fait ensuite par l'utilisateur est respecté.
 *
 * Renvoie `true` tant qu'un dossier parent de la cible reste replié : le défilement attend alors
 * que la cible soit rendue (il ne doit pas viser l'en-tête du dossier).
 */
export function useGotoFolderReveal({
  root, gotoNodeId, gotoSeq, foldersHidden, collapsedFolders, onCollapsedFoldersChange,
}: GotoFolderRevealOptions): boolean {
  const ancestors = useMemo(
    () => (foldersHidden || !gotoNodeId ? null : treeAncestorIds(root, gotoNodeId)),
    [root, gotoNodeId, foldersHidden],
  )
  const collapsedAncestors = useMemo(() => {
    if (!ancestors) return []
    const collapsed = new Set(collapsedFolders)
    return ancestors.filter(id => collapsed.has(id))
  }, [ancestors, collapsedFolders])

  const inTree = ancestors !== null
  useEffect(() => {
    if (!inTree || collapsedAncestors.length === 0) return
    onCollapsedFoldersChange(collapsedFolders.filter(id => !collapsedAncestors.includes(id)))
    // Seule une nouvelle demande (ou l'arrivée de la cible dans l'arbre) déplie : pas à chaque repli.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gotoNodeId, gotoSeq, inTree])

  return collapsedAncestors.length > 0
}
