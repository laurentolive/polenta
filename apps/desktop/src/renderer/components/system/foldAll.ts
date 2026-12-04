import type { TypeTreeNode } from '@polenta/types'

/** GH478 — dossiers repliables de l'arbre (ceux qui ont au moins un enfant), à tous les niveaux. */
export function collapsibleFolderIds(root: readonly TypeTreeNode[]): string[] {
  const out: string[] = []
  const walk = (nodes: readonly TypeTreeNode[]) => {
    for (const n of nodes) {
      if (n.kind !== 'folder') continue
      if (n.children.length > 0) out.push(n.id)
      walk(n.children)
    }
  }
  walk(root)
  return out
}

/**
 * GH478 — action du bouton « tout déplier / tout replier » : au moins un dossier repliable replié →
 * `expand` (plus rien de replié) ; sinon `collapse` (tous les dossiers repliables). `null` : aucun
 * dossier à replier, pas de bouton.
 */
export function foldAllAction(
  root: readonly TypeTreeNode[],
  collapsed: readonly string[],
): { action: 'expand' | 'collapse'; next: string[] } | null {
  const folders = collapsibleFolderIds(root)
  if (folders.length === 0) return null
  const collapsedSet = new Set(collapsed)
  return folders.some(id => collapsedSet.has(id))
    ? { action: 'expand', next: [] }
    : { action: 'collapse', next: folders }
}
