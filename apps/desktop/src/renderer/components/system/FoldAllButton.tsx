import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { ChevronsDownUp, ChevronsUpDown } from 'lucide-react'
import type { TypeTreeNode } from '@polenta/types'
import { foldAllAction } from './foldAll'

/**
 * GH478 — bouton à bascule « Tout déplier » / « Tout replier » des dossiers d'une vue (Tableau :
 * en-tête de la colonne des chevrons ; Document : barre d'outils). Rien quand il n'y a aucun
 * dossier à replier.
 */
export function FoldAllButton({ root, collapsed, onChange, className }: {
  root: readonly TypeTreeNode[]
  collapsed: readonly string[]
  onChange: (ids: string[]) => void
  className?: string
}) {
  const { t } = useTranslation()
  const fold = useMemo(() => foldAllAction(root, collapsed), [root, collapsed])
  if (!fold) return null
  const label = fold.action === 'expand' ? t('system.systemView.expandAll') : t('system.systemView.collapseAll')
  return (
    <button
      type="button"
      data-testid="fold-all"
      data-action={fold.action}
      title={label}
      aria-label={label}
      onClick={e => { e.stopPropagation(); onChange(fold.next) }}
      className={className ?? 'flex items-center justify-center w-6 h-6 rounded text-ink-3 hover:text-ink hover:bg-hover transition-colors'}
    >
      {fold.action === 'expand' ? <ChevronsUpDown size={13} /> : <ChevronsDownUp size={13} />}
    </button>
  )
}
