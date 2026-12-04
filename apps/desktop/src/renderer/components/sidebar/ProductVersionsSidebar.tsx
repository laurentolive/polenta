import { useNavigate, useRouterState } from '@tanstack/react-router'
import { useTranslation } from 'react-i18next'
import { AlertTriangle, Lock } from 'lucide-react'
import { useVersioning } from '../../contexts/VersioningContext'
import { useFlaggedElements } from '../../hooks/useFlaggedElements'
import { ProductVersionsPanel } from './version/ProductVersionsPanel'

/**
 * GH480 — panneau « Versions produit » de la barre d'activité, séparé de la gestion de configuration
 * (panneau Modifications) : « Impact à vérifier » (GH243) puis les versions du composant (GH201).
 */
export function ProductVersionsSidebar({ projectId }: { projectId: string }) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const { isReadonly } = useVersioning()
  const pathname = useRouterState({ select: s => s.location.pathname })
  const flaggedCount = useFlaggedElements(projectId).data?.length ?? 0

  return (
    <div className="flex flex-col h-full overflow-hidden" data-testid="product-versions-sidebar">
      <div className="px-3 py-1.5 border-b border-edge shrink-0 flex items-center justify-between">
        <p className="section-label">{t('layout.activityBar.productVersions')}</p>
        {isReadonly && (
          <span title={t('sidebar.version.readonlyTooltip')}>
            <Lock size={11} className="text-status-warning" />
          </span>
        )}
      </div>
      {flaggedCount > 0 && (
        <button type="button" onClick={() => navigate({ to: '/revalidation', search: { projectId } })}
          className={`w-full flex items-center gap-2 px-4 py-1.5 text-xs text-left border-b border-edge-subtle shrink-0 ${pathname === '/revalidation' ? 'bg-hover text-prim font-medium' : 'text-ink-2 hover:bg-hover'}`}
          data-testid="version-revalidation-entry">
          <AlertTriangle size={13} className="shrink-0 text-status-warning" />
          <span className="flex-1 truncate">{t('impactAnalysisPage.revalidation.listTitle')}</span>
          <span className="text-ink-3">{flaggedCount}</span>
        </button>
      )}
      <div className="flex-1 overflow-hidden">
        <ProductVersionsPanel projectId={projectId} />
      </div>
    </div>
  )
}
