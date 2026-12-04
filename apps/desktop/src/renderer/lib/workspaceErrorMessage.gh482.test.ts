import { describe, expect, it } from 'vitest'

import { workspaceErrorMessage } from './workspaceErrorMessage'

/**
 * GH482 — un échec de clone/fetch d'une dépendance ne s'affiche plus comme « Erreur de parsing » :
 * il dit ce qui a échoué et propose de réessayer (fetchFailed). Les autres cas gardent leur message.
 */

const t = (key: string, opts?: Record<string, unknown>) => `${key}|${opts?.repoName ?? ''}|${opts?.error ?? ''}`

describe('GH482 — message d\'un parse-error du workspace', () => {
  it('échec de clone/fetch : message « Impossible de récupérer », avec la cause de git', () => {
    const msg = workspaceErrorMessage(
      { repoName: 'VE22B', error: "error: unable to read askpass response … | polenta-askpass: connexion fermée", fetchFailed: true },
      t,
    )
    expect(msg).toBe('schema.structureTab.fetchFailed|VE22B|error: unable to read askpass response … | polenta-askpass: connexion fermée')
  })

  it('erreur de lecture (YAML, cycle) : message « Erreur de parsing » inchangé', () => {
    expect(workspaceErrorMessage({ repoName: 'VE22B', error: 'bad yaml' }, t)).toBe('schema.structureTab.parseError|VE22B|bad yaml')
  })

  it('accès refusé (GH30) : message complet, sans préfixe', () => {
    expect(workspaceErrorMessage({ repoName: 'VE22B', error: 'Votre compte n\'a pas accès', remoteAccess: true, fetchFailed: true }, t))
      .toBe('Votre compte n\'a pas accès')
  })
})
