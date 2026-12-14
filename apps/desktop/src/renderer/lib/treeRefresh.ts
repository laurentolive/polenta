import type { TypeTreeNode } from '@polenta/types'

/**
 * GH490 — relecture d'un arbre de type modifié hors de l'application (serveur MCP, éditeur, pull)
 * alors que la vue est ouverte sur ce même type.
 *
 * L'arbre affiché (`root`) n'est pas remplacé par la relecture : il peut porter un rangement non
 * enregistré et un historique d'annulation (GH361). Mais le `name` d'un élément est le titre de son
 * objet (GH180) et les objets non classés sont ajoutés à la lecture : sans cette mise à jour, un
 * titre modifié ou un objet créé sur disque restait invisible jusqu'au redémarrage.
 *
 * Appliqué à chaque état (présent et historique), à partir de l'arbre précédemment lu (`prevDisk`)
 * et du nouveau (`nextDisk`) :
 * - chaque élément prend le titre lu sur disque ;
 * - un objet absent de `prevDisk` et présent dans `nextDisk` (créé ou ressorti ailleurs) est ajouté
 *   en fin de racine, tel que lu — un élément que l'utilisateur a retiré sans enregistrer, présent
 *   dans les deux lectures, ne revient pas ;
 * - un objet présent dans `prevDisk` et absent de `nextDisk` (supprimé, devenu terminal) est retiré.
 * La structure (dossiers, ordre, emplacement) reste celle de l'état traité.
 */
export function refreshTreeFromDisk(
  snapshot: TypeTreeNode[],
  prevDisk: TypeTreeNode[],
  nextDisk: TypeTreeNode[],
): TypeTreeNode[] {
  const prevItems = itemsByObjectId(prevDisk)
  const nextItems = itemsByObjectId(nextDisk)
  const gone = new Set([...prevItems.keys()].filter(id => !nextItems.has(id)))

  const update = (nodes: TypeTreeNode[]): TypeTreeNode[] => nodes.flatMap(n => {
    if (n.kind === 'item' && n.objectId) {
      if (gone.has(n.objectId)) return []
      const name = nextItems.get(n.objectId)?.name
      return [{ ...n, name: name ?? n.name, children: update(n.children ?? []) }]
    }
    return [{ ...n, children: update(n.children ?? []) }]
  })
  const updated = update(snapshot)

  const present = new Set(itemsByObjectId(updated).keys())
  const added = [...nextItems.values()].filter(n => !prevItems.has(n.objectId!) && !present.has(n.objectId!))
  return added.length > 0 ? [...updated, ...added.map(n => ({ ...n, children: [] }))] : updated
}

function itemsByObjectId(nodes: TypeTreeNode[], out = new Map<string, TypeTreeNode>()): Map<string, TypeTreeNode> {
  for (const n of nodes) {
    if (n.kind === 'item' && n.objectId && !out.has(n.objectId)) out.set(n.objectId, n)
    itemsByObjectId(n.children ?? [], out)
  }
  return out
}
