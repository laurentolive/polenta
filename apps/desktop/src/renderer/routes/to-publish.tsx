import { createFileRoute } from '@tanstack/react-router'
import { useTranslation } from 'react-i18next'
import { ViewHeader } from '../components/layout/ViewHeader'
import { ToPublishView } from '../components/topublish/ToPublishView'
import { useSetTabTitle } from '../contexts/TabsContext'

/** GH480 — « À publier » : ce que « Publier » enverra, par rapport à l'intégration. URL : /to-publish?projectId=… */
export const Route = createFileRoute('/to-publish')({
  component: ToPublishPage,
  validateSearch: (s: Record<string, unknown>) => ({ projectId: (s['projectId'] as string) ?? '' }),
})

function ToPublishPage() {
  const { t } = useTranslation()
  const { projectId } = Route.useSearch()
  useSetTabTitle(t('sidebar.version.toPublish'))
  return (
    <div className="flex flex-col h-full overflow-hidden" data-testid="to-publish-page">
      <ViewHeader currentProjectId={projectId} title={t('sidebar.version.toPublish')} />
      <div className="flex-1 min-h-0">
        <ToPublishView projectId={projectId} />
      </div>
    </div>
  )
}
