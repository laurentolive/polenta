/**
 * GH482 — message affiché pour un `parse-error` du workspace. Sans import : testable sans i18n ni API.
 * Accès refusé (GH30) : message complet tel quel. Clone/fetch échoué : « Impossible de récupérer ».
 * Autre erreur de lecture : « Erreur de parsing ».
 */
export function workspaceErrorMessage(
  result: { repoName: string; error: string; remoteAccess?: boolean; fetchFailed?: boolean },
  t: (key: string, opts?: Record<string, unknown>) => string,
): string {
  if (result.remoteAccess) return result.error
  const key = result.fetchFailed ? 'schema.structureTab.fetchFailed' : 'schema.structureTab.parseError'
  return t(key, { repoName: result.repoName, error: result.error })
}
