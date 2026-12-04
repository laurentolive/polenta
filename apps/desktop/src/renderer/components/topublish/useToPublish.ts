import { useQueries } from '@tanstack/react-query'
import type { PublishChanges } from '@polenta/api-client'
import { api } from '../../api'
import { useModificationMode, type PendingRepo } from '../../hooks/useModificationMode'

/** GH480 — un repo de « À publier » : son périmètre, relu toutes les 3 s comme le statut des repos. */
export interface ToPublishRepo {
  repo: PendingRepo
  integrationBranch: string | undefined
  changes: PublishChanges | undefined
  loading: boolean
  error: unknown
}

/**
 * Les repos que « Publier » publiera (`pendingRepos`, mêmes règles) et leurs fichiers à publier
 * (`sync:publish-changes`) par rapport à leur intégration.
 */
export function useToPublish(projectId: string): ToPublishRepo[] {
  const { pendingRepos } = useModificationMode(projectId)
  const integrations = useQueries({
    queries: pendingRepos.map(r => ({
      queryKey: ['baseline:integration-branch', r.repoPath],
      queryFn: () => api.baseline.getIntegrationBranch(r.repoPath),
      staleTime: 60_000,
    })),
  })
  const changes = useQueries({
    queries: pendingRepos.map((r, i) => ({
      queryKey: ['sync:publish-changes', r.repoPath, integrations[i]?.data ?? null],
      queryFn: () => api.sync.publishChanges(r.repoPath, integrations[i]!.data!),
      enabled: !!integrations[i]?.data,
      refetchInterval: 3000,
    })),
  })
  return pendingRepos.map((repo, i) => ({
    repo,
    integrationBranch: integrations[i]?.data,
    changes: changes[i]?.data,
    loading: changes[i]?.isLoading ?? true,
    error: changes[i]?.error ?? null,
  }))
}
