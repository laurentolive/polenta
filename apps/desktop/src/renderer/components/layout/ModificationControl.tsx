import { useEffect, useState, type ReactNode } from 'react'
import { flushSync } from 'react-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useTranslation, Trans } from 'react-i18next'
import { GitMerge, RefreshCw, X } from 'lucide-react'
import { api } from '../../api'
import { useTabs } from '../../contexts/TabsContext'
import { useModificationMode, type PendingRepo } from '../../hooks/useModificationMode'
import { designateNotices, useDesignateIntegration } from '../../hooks/useDesignateIntegration'
import { useVersioning } from '../../contexts/VersioningContext'
import type { PinPropagationOutcome } from '../../lib/workspaceActions'
import { branchErrorText } from '../../lib/branchErrors'
import {
  offIntegrationRepos, publishWorkspace, PublishBlockedError, PublishConflictError, PublishDivergedError, PublishNetworkError,
  PublishRepoError, type EphemeralBranch, type OffIntegrationRepo, type PublishedRepo,
} from '../../lib/publishWorkspace'
import { PinPropagationWarning } from '../sidebar/version/PinPropagationWarning'
import { primeMergeSession } from '../merge/useMergeSession'
import { useOpenMergeResolution } from '../merge/useOpenMergeResolution'
import { backdropDismiss } from '../../lib/backdropDismiss'

/** Popover anchored under its trigger (T92 — replaces the old full-screen centered `Overlay`).
 *  GH39: also used by `SyncIndicator`, the other header control.
 *  Click-away capture (no dimming) + Escape to close, reusing the pattern already established by
 *  `FieldConfigModal` (SystemView.tsx) rather than inventing a new one. Positioned `absolute`
 *  relative to `ModificationControl`'s own `relative` root, so it stays anchored under the button
 *  regardless of which view's header it's rendered in. */
export function PublishPopover({ children, onClose }: { children: ReactNode; onClose: () => void }) {
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [onClose])

  return (
    <>
      <div className="fixed inset-0 z-40" {...backdropDismiss(onClose)} />
      {/* GH468 — hauteur bornée à la fenêtre : au-delà, le contenu défile (sinon les boutons du bas,
          « Résoudre les conflits » ou « Fermer », sortent de l'écran). */}
      <div
        className="absolute right-0 top-full mt-2 z-50 bg-surface border border-edge rounded-lg shadow-xl p-6 w-96 max-h-[calc(100vh-8rem)] overflow-y-auto break-words"
        onClick={e => e.stopPropagation()}
      >
        {children}
      </div>
    </>
  )
}

interface Props {
  currentProjectId: string | null
}

function repoName(repo: { name: string; label?: string }): string {
  return repo.label || repo.name
}

function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err)
}

// GH246 — référence stable : `offRepos` est une dépendance de l'effet qui remet `mergeInitialized`
// à false, popup fermée. Un `[]` recréé à chaque rendu relançait cet effet sans fin (boucle de rendu).
const NO_OFF_REPOS: Awaited<ReturnType<typeof offIntegrationRepos>> = []

export function ModificationControl({ currentProjectId }: Props) {
  const { t } = useTranslation()
  const { attemptOpenTab } = useTabs()
  const qc = useQueryClient()
  const {
    repoPath, branch, integrationBranch, mode, pendingChangesCount, refetch, workspaceDir, flatNodes, tree,
    pendingRepos,
  } = useModificationMode(currentProjectId)
  // GH38: identity of the set of repos the popup was opened for — any repo gaining or losing
  // pending changes while the title is being typed makes the popup stale, like a branch change.
  const pendingSignature = pendingRepos.map(r => `${r.repoPath}:${r.count}:${r.setAside}`).join('|')
  // VersioningContext tracks the root repo independently (its own 3s poll) — nudge it to
  // refresh immediately after a checkout so the header's readonly indicator doesn't lag by up
  // to 3s, same pattern as VersionRepoFolder's checkout mutations.
  const { refetch: refetchVersioning } = useVersioning()
  // GH106 — "Désigner" replaces the dead-end "not the configured integration branch" message.
  const designation = useDesignateIntegration(workspaceDir, flatNodes)
  const designationNotices = designation.outcome ? designateNotices(designation.outcome, t) : []

  const [showPublishPopup, setShowPublishPopup] = useState(false)
  // T87: the popup can sit open while `branch` changes underneath it (someone else checks out a
  // different branch on the same repo from the Version panel while the user is mid-title-entry).
  // Captured when the popup opens, checked again at submit time — if either no longer matches,
  // refuse the stale submission instead of silently publishing against a branch the user never
  // saw when they typed the title.
  const [popupOpenedFor, setPopupOpenedFor] = useState<{ repoPath: string; branch: string; pending: string } | null>(null)
  const [title, setTitle] = useState('')
  const [publishError, setPublishError] = useState<
    // GH38: `repoPath`/`integrationBranch` are those of the repo that failed — not necessarily the
    // repo concerné — and `published` the repos already published before it in the same run.
    // GH37: `title`/`ephemeral` let the merge editor finish this publication once resolved.
    | {
        kind: 'conflict'; message: string; files: string[]; workBranch: string; ephemeral: boolean; repoPath: string
        integrationBranch: string; title: string; published: string[]
      }
    // GH15: `detail` = cause from the main process (e.g. a timeout naming the network setting).
    | { kind: 'network'; message: string; detail: string }
    // GH106: `designatable` = blocked repos sitting on an undesignated `int-*`, fixable in one click;
    // `repoPaths[i]` is the repo of `repos[i]`, so a fixed repo's line can be dropped on its own.
    | {
        kind: 'blocked'; message: string; repos: string[]; repoPaths?: string[]
        designatable?: { repoPath: string; branch: string; name: string }[]
      }
    | { kind: 'generic'; message: string; published: string[] }
    | null
  >(null)
  const [pushError, setPushError] = useState<string | null>(null)
  const [pinWarning, setPinWarning] = useState<PinPropagationOutcome | null>(null)
  // GH133: « Fusionner dans <intégration> » — only offered when a repo to publish sits on a
  // user-owned branch; initialized from the choice remembered per branch once those repos are known.
  const [merge, setMerge] = useState(true)
  const [mergeInitialized, setMergeInitialized] = useState(false)
  // GH133: repos just published on their own branch, without merging — confirmation to the user.
  const [unmergedNotice, setUnmergedNotice] = useState<PublishedRepo[]>([])
  // T87: an ephemeral `dev-<slug>` branch created by a previous "Publier" attempt that conflicted
  // and was therefore never cleaned up — the user is left checked out on it. Tracked (scoped to
  // the repo it was created for) so that retrying "Publier" from that same branch still finishes
  // the nominal flow (checkout back to the integration branch + delete it) instead of silently
  // treating it as a user-owned advanced branch that's never cleaned up, once `branch` no longer
  // equals `integrationBranch`. Deliberately NOT reset by the mode/branch-change effect below —
  // the whole point is to survive exactly the branch change a conflict causes.
  // GH38: still a single entry — a multi-repo publish stops at the first failing repo, so at most
  // one repo can be left on its ephemeral branch.
  const [ephemeralBranch, setEphemeralBranch] = useState<EphemeralBranch | null>(null)
  // GH485 — contenu de la popup au moment de la confirmation : pendant la publication, la popup l'affiche
  // tel quel. La publication modifie elle-même les dépôts (commit, branche éphémère) : l'état relu alors ne
  // décrit plus ce qui est publié, et « L'état a changé » ne doit valoir qu'avant la confirmation.
  const [submitted, setSubmitted] = useState<{ offRepos: OffIntegrationRepo[]; pendingRepos: PendingRepo[] } | null>(null)

  // The mode (or the resolved repo/branch itself) can change out from under an open dialog for
  // reasons outside this component's control (someone else checks out a different branch on the
  // same repo from the Version panel, a merge completes elsewhere, …). Close any transient dialog
  // rather than letting it act on a branch it was no longer opened for.
  useEffect(() => {
    setShowPublishPopup(false)
    setPopupOpenedFor(null)
    setPushError(null)
    // T82: a pin-propagation warning is scoped to the repo/publish that produced it — clear it
    // when switching mode (which also happens when the resolved repo itself changes) so a stale
    // warning about a different repo doesn't linger indefinitely.
    setPinWarning(null)
    // `publishError` is deliberately NOT reset here: it's a record of what the last publish
    // attempt did, not a live view of current branch state, and `onError`'s conflict path calls
    // `refetch()` to make `branch` catch up for a correct retry — that branch change must not
    // wipe the very error dialog it was just shown for. It's cleared explicitly by the user
    // (Fermer / Résolution manuelle) or by the next successful publish.
  }, [mode, repoPath, branch])

  function invalidateAll() {
    refetch()
    refetchVersioning()
  }

  // Plain repo, or workspace structure still loading: `tree` is empty — fall back to the repo
  // concerné alone, i.e. exactly the pre-GH38 behavior.
  const publishRoots = tree.length > 0
    ? tree
    : [{ name: 'root', repoPath, url: '', pin: '', isInterface: false, children: [] }]

  const { data: username = 'local' } = useQuery({
    queryKey: ['project-username', repoPath],
    queryFn: () => api.auth.projectUsername(repoPath),
    enabled: !!repoPath,
    retry: false,
  })

  // GH133: read when the popup opens (and again if the pending repos change under it).
  const { data: offRepos = NO_OFF_REPOS } = useQuery({
    queryKey: ['publish-off-integration', repoPath, branch, pendingSignature],
    queryFn: () => offIntegrationRepos(publishRoots, ephemeralBranch),
    enabled: showPublishPopup && !!repoPath,
  })

  // GH414 — « Rafraîchir » : compteur de retard ; clic = fetch, puis merge de l'intégration dans la
  // branche de travail. Un conflit ouvre la résolution existante (GH37).
  // Le compteur lit les refs locales : il se met à jour à chaque tick de l'auto-pull (qui fetch et
  // invalide cette requête), et au clic. Pas de fetch à l'ouverture : décision de useAutoPull.
  const { data: refreshState } = useQuery({
    queryKey: ['sync:refresh-state', repoPath, integrationBranch],
    queryFn: () => api.sync.refreshState(repoPath, integrationBranch),
    enabled: !!repoPath && !!integrationBranch && mode === 'active',
    refetchInterval: 3000,
  })
  const openResolution = useOpenMergeResolution(currentProjectId)
  const [refreshNotice, setRefreshNotice] = useState<string | null>(null)
  function refreshResult(res: Awaited<ReturnType<typeof api.sync.refreshBranch>>): string | null {
    switch (res.outcome) {
      case 'offline': return t('layout.modificationControl.refreshOffline')
      case 'access-revoked': return t('layout.modificationControl.refreshAccessRevoked')
      case 'integration-updated': return t('layout.modificationControl.refreshIntegrationUpdated')
      case 'up-to-date': return t('layout.modificationControl.refreshUpToDate')
      case 'merged': return [
        t('layout.modificationControl.refreshMerged', { count: res.pulled }),
        res.wip ? t('layout.modificationControl.refreshWip') : null,
      ].filter(Boolean).join(' ')
      case 'conflicts': return null
    }
  }
  const refreshMutation = useMutation({
    mutationFn: () => api.sync.refreshBranch(repoPath, integrationBranch),
    onSuccess: async (res) => {
      if (res.outcome === 'conflicts') {
        setRefreshNotice(null)
        const ok = await openResolution.open(repoPath, res.leftRef, res.rightRef, {
          kind: 'merge', from: res.leftRef, into: res.rightRef, wip: res.wip,
        })
        if (!ok) setRefreshNotice(t('layout.modificationControl.refreshOpenError'))
        return
      }
      setRefreshNotice(refreshResult(res))
    },
    onError: err => setRefreshNotice(t('layout.modificationControl.refreshFailed', { error: errorMessage(err) })),
    onSettled: () => {
      invalidateAll()
      void qc.invalidateQueries({ queryKey: ['sync:refresh-state'] })
    },
  })

  // GH133 (Q2/Q3): unticked only if every repo off its integration branch was last published from
  // that same branch without merging; no remembered choice, or differing ones → ticked.
  useEffect(() => {
    if (!showPublishPopup) { setMergeInitialized(false); return }
    if (mergeInitialized || offRepos.length === 0) return
    let cancelled = false
    Promise.all(offRepos.map(r => api.pref.getPublishMerge(r.repo.repoPath, username, r.branch).catch(() => null)))
      .then(choices => {
        if (cancelled) return
        setMerge(!choices.every(c => c === false))
        setMergeInitialized(true)
      })
    return () => { cancelled = true }
  }, [showPublishPopup, offRepos, username, mergeInitialized])

  // Push is best-effort and doesn't gate "Publier" completing — the merges are already durable
  // locally at this point. Deliberately not awaited: a slow/flaky remote shouldn't keep the dialog
  // on "Publication…" once the local work is safely merged. GH38: one push per published repo,
  // failures aggregated and prefixed with the repo's name. GH39: each repo's outcome is also kept as
  // its last sync error (`['sync:last-error', repoPath]`, shared with the auto-pull) so a failed push
  // stays visible on the sync indicator once this notification is dismissed — which, conversely,
  // ignores a repo flagged `sync:pushing` (legitimately ahead until its push lands).
  function pushPublished(published: PublishedRepo[]) {
    published.forEach(r => qc.setQueryData(['sync:pushing', r.repoPath], true))
    // GH133: a repo published without merging pushes its own branch (created on origin if absent;
    // a non fast-forward is refused, never forced).
    Promise.allSettled(published.map(r => api.sync.pushBranch(r.repoPath, r.pushBranch)))
      .then(results => {
        results.forEach((res, i) => {
          const { repoPath } = published[i]
          qc.setQueryData(['sync:pushing', repoPath], false)
          qc.setQueryData(['sync:last-error', repoPath],
            res.status === 'rejected' ? (res.reason instanceof Error ? res.reason.message : String(res.reason)) : null)
          qc.invalidateQueries({ queryKey: ['sync:integration-state', repoPath] })
        })
        const errors = results.flatMap((res, i) => res.status === 'rejected'
          ? [`${repoName(published[i])} : ${res.reason instanceof Error ? res.reason.message : t('layout.modificationControl.pushError')}`]
          : [])
        setPushError(errors.length > 0 ? errors.join(' — ') : null)
      })
  }

  // GH38: "Publier" publishes every repo of the workspace that has something to publish, children
  // before parents, each through the unchanged T87/T154 single-repo flow (see `publishWorkspace`).
  // `mode` (repo concerné) still drives the button's visibility; a candidate repo on a blocked
  // branch is refused by `publishWorkspace` before anything is touched.
  const publishMutation = useMutation({
    mutationFn: async () => {
      // GH133 (Q2): the choice is remembered for each repo published from a user-owned branch.
      await Promise.all(offRepos.map(r => api.pref.setPublishMerge(r.repo.repoPath, username, r.branch, merge).catch(() => {})))
      return publishWorkspace({
        workspaceDir,
        flatNodes,
        roots: publishRoots,
        title,
        ephemeral: ephemeralBranch,
        onEphemeralChange: setEphemeralBranch,
        merge: offRepos.length > 0 ? merge : true,
      })
    },
    onSuccess: (result) => {
      setShowPublishPopup(false)
      setPopupOpenedFor(null)
      setTitle('')
      setPublishError(null)
      setUnmergedNotice(result.published.filter(r => !r.merged))
      // T82: set before invalidateAll() below, which can flip `mode`/`branch` and would otherwise
      // race the reset effect that clears pinWarning.
      setPinWarning(result.pinOutcome)
      invalidateAll()

      pushPublished(result.published)
    },
    onError: (err: unknown) => {
      setShowPublishPopup(false)
      setPopupOpenedFor(null)
      if (err instanceof PublishBlockedError) {
        // GH38: refused before anything was touched.
        setPublishError({
          kind: 'blocked',
          message: t('layout.modificationControl.blockedRepos'),
          repos: err.repos.map(r => `${repoName(r.repo)} : ${r.branch || 'HEAD'} ≠ ${r.integrationBranch}`),
          repoPaths: err.repos.map(r => r.repo.repoPath),
          designatable: err.repos
            .filter(r => r.branch.startsWith('int-'))
            .map(r => ({ repoPath: r.repo.repoPath, branch: r.branch, name: repoName(r.repo) })),
        })
        return
      }
      if (err instanceof PublishDivergedError) {
        // GH39: refused before anything was touched, like a blocked branch.
        setPublishError({
          kind: 'blocked',
          message: t('layout.modificationControl.divergedRepos'),
          repos: err.repos.map(r => `${repoName(r.repo)} : ${r.conflicts.join(', ')}`),
        })
        return
      }
      if (err instanceof PublishNetworkError) {
        // T154: thrown before any branch/commit was created — nothing to refetch or clean up,
        // every repo is exactly as it was before the click.
        setPublishError({
          kind: 'network',
          message: t('layout.modificationControl.networkErrorRepo', { repo: repoName(err.repo) }),
          detail: branchErrorText(new Error(err.detail)),
        })
        return
      }
      // The failing repo may now be checked out on its ephemeral branch, and the repos published
      // before it have changed too — without this refetch an immediate retry (before the next 3s
      // poll) would not recognize `continuingEphemeral` from a stale `sync:status`.
      invalidateAll()
      if (err instanceof PublishRepoError) {
        // GH38: the repos published before the failing one are merged for good — push them too.
        pushPublished(err.published)
        const published = err.published.map(repoName)
        if (err.reason instanceof PublishConflictError) {
          setPublishError({
            kind: 'conflict',
            message: t('layout.modificationControl.conflictOnRepo', { repo: repoName(err.repo) }),
            files: err.reason.conflicts,
            workBranch: err.reason.workBranch,
            ephemeral: err.reason.ephemeral,
            repoPath: err.repo.repoPath,
            integrationBranch: err.integrationBranch,
            title,
            published,
          })
          return
        }
        setPublishError({
          kind: 'generic',
          message: t('layout.modificationControl.failedOnRepo', { repo: repoName(err.repo), error: err.message }),
          published,
        })
        return
      }
      setPublishError({
        kind: 'generic',
        message: err instanceof Error ? err.message : t('layout.modificationControl.genericError'),
        published: [],
      })
    },
  })

  // GH37: opens (or reopens, with its draft) the conflict resolution of the repo that failed, in
  // a tab of its own — the merge editor finishes the publication from there.
  const resolveMutation = useMutation({
    mutationFn: (e: Extract<NonNullable<typeof publishError>, { kind: 'conflict' }>) =>
      api.mergeResolution.open(e.repoPath, e.workBranch, e.integrationBranch, {
        kind: 'publish', workBranch: e.workBranch, integrationBranch: e.integrationBranch, title: e.title, ephemeral: e.ephemeral,
      }),
    onSuccess: (session) => {
      setPublishError(null)
      primeMergeSession(qc, session)
      void qc.invalidateQueries({ queryKey: ['merge-resolution', 'list'] })
      // Called from an async callback, not a click: without flushSync the router's (synchronous)
      // location update renders before the new tab becomes active, and the tab-sync effect of
      // TabsContext rewrites the *previous* tab to /merge-resolve. GH407 — gardée : page active
      // modifiée → « Quitter cette page ? » ; Rester laisse la session à « Reprendre la résolution ».
      flushSync(() => attemptOpenTab('/merge-resolve', { id: session.id, projectId: currentProjectId ?? '' }))
    },
  })

  // GH37: resolutions left in progress (drafts) on the repos of this workspace — the way back to
  // one after the app restarted, when "Publier" no longer knows about the conflicted branch.
  const workspaceRepoPaths = flatNodes.length > 0 ? flatNodes.map(n => n.repoPath) : [repoPath]
  const { data: openResolutions = [] } = useQuery({
    queryKey: ['merge-resolution', 'list', workspaceRepoPaths],
    queryFn: () => api.mergeResolution.list(workspaceRepoPaths),
    enabled: !!repoPath,
  })

  if (!repoPath || mode === 'other') return null

  const isStalePopup =
    !!popupOpenedFor && (
      popupOpenedFor.repoPath !== repoPath || popupOpenedFor.branch !== branch || popupOpenedFor.pending !== pendingSignature
    )

  function submitPublish() {
    if (!title.trim() || publishMutation.isPending || isStalePopup) return
    setSubmitted({ offRepos, pendingRepos })
    publishMutation.mutate()
  }

  // GH485 — pendant la publication, la popup affiche le contenu confirmé (voir `submitted`).
  const shown = publishMutation.isPending && submitted ? submitted : { offRepos, pendingRepos }
  const showNotifications = !!pushError || !!refreshNotice || unmergedNotice.length > 0
    || (!!pinWarning && (pinWarning.conflicted.length > 0 || pinWarning.failed.length > 0))
  // GH133: one line per repo off its integration branch, prefixed with the repo name in multi-repo.
  const prefixRepo = flatNodes.length > 1 || shown.offRepos.length > 1
  const integrations = new Set(shown.offRepos.map(r => r.integrationBranch))

  return (
    <div className="relative flex items-center gap-2 shrink-0">
      {mode === 'blocked' && (
        <span className="text-xs text-ink-3 bg-surface border border-edge rounded px-2 py-1 max-w-sm text-right flex flex-col items-end gap-1">
          <span>
            <Trans
              i18nKey="layout.modificationControl.notDesignated"
              values={{ branch, integrationBranch }}
              components={{ mono: <span className="font-mono" /> }}
            />
          </span>
          <button
            type="button"
            onClick={() => designation.designate(repoPath, branch)}
            disabled={designation.isPending}
            className="btn-primary-sm"
          >
            {designation.isPending ? t('layout.modificationControl.designating') : t('layout.modificationControl.designate', { branch })}
          </button>
          {designation.error && (
            <span className="text-status-danger">
              {t('layout.modificationControl.designateFailed', { error: errorMessage(designation.error) })}
            </span>
          )}
        </span>
      )}
      {mode !== 'blocked' && designationNotices.length > 0 && (
        <span className="text-xs text-ink-3 bg-surface border border-edge rounded px-2 py-1 max-w-sm flex items-start gap-1">
          <span className="flex flex-col">{designationNotices.map(n => <span key={n}>{n}</span>)}</span>
          <button type="button" onClick={designation.reset} className="text-ink-3 hover:text-ink shrink-0" title={t('common.close')}>
            <X size={12} />
          </button>
        </span>
      )}
      <PinPropagationWarning outcome={designation.pinWarning} onDismiss={designation.dismissPinWarning} />

      {openResolutions.length > 0 && (
        <button
          type="button"
          onClick={() => attemptOpenTab('/merge-resolve', { id: openResolutions[0].id, projectId: currentProjectId ?? '' })}
          className="btn-secondary-sm flex items-center gap-1.5 text-status-warning"
          title={openResolutions.map(s => `${s.leftRef} → ${s.rightRef}`).join('\n')}
        >
          <GitMerge size={12} />
          {t('layout.modificationControl.resumeResolution', { count: openResolutions.length })}
        </button>
      )}

      {mode === 'active' && refreshState && (
        <button
          type="button"
          onClick={() => { setRefreshNotice(null); refreshMutation.mutate() }}
          disabled={refreshMutation.isPending}
          title={
            refreshState.onIntegration ? t('layout.modificationControl.refreshOnIntegration')
              : refreshState.integrationState === 'diverged' ? t('layout.modificationControl.refreshDiverged')
                : refreshState.behind > 0 ? t('layout.modificationControl.refreshBehind', { count: refreshState.behind })
                  : t('layout.modificationControl.refreshNothing')
          }
          className="btn-secondary-sm flex items-center gap-1.5"
        >
          <RefreshCw size={12} className={refreshMutation.isPending ? 'animate-spin' : ''} />
          {t('layout.modificationControl.refresh')}
          {refreshState.behind > 0 && <span className="tabular-nums text-ink-3">{refreshState.behind}</span>}
        </button>
      )}

      {mode === 'active' && (
        <button
          type="button"
          onClick={() => { setShowPublishPopup(true); setPopupOpenedFor({ repoPath, branch, pending: pendingSignature }) }}
          disabled={pendingRepos.length === 0 && pendingChangesCount === 0}
          className="btn-primary-sm flex items-center gap-1.5 shadow"
        >
          <GitMerge size={12} />
          {t('layout.modificationControl.publish')}
        </button>
      )}

      {showNotifications && (
        <div className="absolute right-0 top-full mt-1.5 z-40 flex flex-col items-end gap-1.5">
          {unmergedNotice.length > 0 && (
            <div className="bg-surface border border-edge rounded px-2 py-1.5 max-w-xs shadow flex items-start gap-2">
              <div className="text-xs text-ink-2 leading-snug">
                {unmergedNotice.map(r => (
                  <p key={r.repoPath}>
                    {prefixRepo && `${repoName(r)} : `}
                    <Trans
                      i18nKey="layout.modificationControl.publishedUnmerged"
                      values={{ branch: r.pushBranch, integration: r.integrationBranch }}
                      components={{ mono: <span className="font-mono" /> }}
                    />
                  </p>
                ))}
              </div>
              <button type="button" onClick={() => setUnmergedNotice([])} className="text-ink-3 hover:text-ink shrink-0">
                <X size={12} />
              </button>
            </div>
          )}

          {refreshNotice && (
            <div className="bg-surface border border-edge rounded px-2 py-1.5 max-w-xs shadow flex items-start gap-2">
              <p className="text-xs text-ink-2 leading-snug">{refreshNotice}</p>
              <button type="button" onClick={() => setRefreshNotice(null)} className="text-ink-3 hover:text-ink shrink-0">
                <X size={12} />
              </button>
            </div>
          )}

          {pushError && (
            <div className="bg-surface border border-edge rounded px-2 py-1.5 max-w-xs shadow flex items-start gap-2">
              <p className="text-xs text-status-warning leading-snug">
                {t('layout.modificationControl.pushFailed', { error: pushError })}
              </p>
              <button type="button" onClick={() => setPushError(null)} className="text-ink-3 hover:text-ink shrink-0">
                <X size={12} />
              </button>
            </div>
          )}

          {pinWarning && (pinWarning.conflicted.length > 0 || pinWarning.failed.length > 0) && (
            <div className="bg-surface border border-edge rounded px-2 py-1.5 max-w-xs shadow">
              <PinPropagationWarning outcome={pinWarning} onDismiss={() => setPinWarning(null)} />
            </div>
          )}
        </div>
      )}

      {mode === 'active' && showPublishPopup && (
        <PublishPopover onClose={() => setShowPublishPopup(false)}>
          <h2 className="font-semibold mb-4 text-sm text-ink">{t('layout.modificationControl.publish')}</h2>
          {shown.offRepos.length > 0 && (
            <div className="mb-4 rounded border border-status-warning-border bg-status-warning-bg px-3 py-2">
              {shown.offRepos.map(r => (
                <p key={r.repo.repoPath} className="text-xs text-ink-2 leading-snug mb-1">
                  {prefixRepo && `${repoName(r.repo)} : `}
                  <Trans
                    i18nKey={merge ? 'layout.modificationControl.offIntegrationMerge' : 'layout.modificationControl.offIntegrationNoMerge'}
                    values={{ branch: r.branch, integration: r.integrationBranch }}
                    components={{ mono: <span className="font-mono" /> }}
                  />
                </p>
              ))}
              <label className="flex items-center gap-2 text-xs text-ink mt-2 cursor-pointer">
                <input type="checkbox" checked={merge} onChange={e => setMerge(e.target.checked)} />
                {integrations.size === 1
                  ? (
                    <Trans
                      i18nKey="layout.modificationControl.mergeInto"
                      values={{ integration: [...integrations][0] }}
                      components={{ mono: <span className="font-mono" /> }}
                    />
                  )
                  : t('layout.modificationControl.mergeIntoIntegration')}
              </label>
            </div>
          )}
          <input
            type="text"
            value={title}
            onChange={e => setTitle(e.target.value)}
            onKeyDown={e => {
              if (e.key === 'Enter') submitPublish()
            }}
            placeholder={t('layout.modificationControl.titlePlaceholder')}
            className="input-field w-full mb-4"
            autoFocus
          />
          {shown.pendingRepos.length > 0 && (
            <div className="mb-4">
              <p className="text-xs text-ink-2 mb-1">{t('layout.modificationControl.reposToPublish')}</p>
              <ul className="text-xs text-ink-2 list-disc list-inside">
                {shown.pendingRepos.map(r => (
                  <li key={r.repoPath}>
                    {repoName(r)}{' '}
                    <span className="text-ink-3">
                      {r.setAside ? t('layout.modificationControl.setAsideCommits') : t('layout.modificationControl.repoFiles', { count: r.count })}
                    </span>
                  </li>
                ))}
              </ul>
              {flatNodes.length > 1 && (
                <p className="text-xs text-ink-3 mt-1">{t('layout.modificationControl.parentsNote')}</p>
              )}
            </div>
          )}
          {isStalePopup && !publishMutation.isPending && (
            <p className="text-xs text-status-warning mb-3">
              {t('layout.modificationControl.staleState')}
            </p>
          )}
          <div className="flex gap-3 justify-end">
            <button
              type="button"
              onClick={() => setShowPublishPopup(false)}
              className="btn-secondary"
            >
              {t('common.cancel')}
            </button>
            <button
              type="button"
              onClick={submitPublish}
              disabled={!title.trim() || publishMutation.isPending || isStalePopup}
              className="btn-primary"
            >
              {publishMutation.isPending ? t('layout.modificationControl.publishing') : t('layout.modificationControl.publish')}
            </button>
          </div>
        </PublishPopover>
      )}

      {publishError && (
        <PublishPopover onClose={() => setPublishError(null)}>
          <h2 className="font-semibold text-sm text-ink mb-2">{t('layout.modificationControl.publishImpossible')}</h2>
          <p className="text-xs text-ink-2 mb-2">
            {publishError.message}
          </p>
          {publishError.kind === 'network' && publishError.detail && (
            <p className="text-xs text-ink-3 mb-2 break-words">{publishError.detail}</p>
          )}
          {publishError.kind === 'conflict' && publishError.files.length > 0 && (
            // GH468 — une liste de conflits peut compter des dizaines de fichiers : défilante, pour que
            // les boutons d'action restent visibles sans défiler la popup.
            <ul className="text-xs font-mono text-ink-2 mb-2 list-disc list-inside max-h-40 overflow-y-auto">
              {publishError.files.map(f => <li key={f}>{f}</li>)}
            </ul>
          )}
          {publishError.kind === 'blocked' && (
            <ul className="text-xs font-mono text-ink-2 mb-2 list-disc list-inside">
              {publishError.repos.map(r => <li key={r}>{r}</li>)}
            </ul>
          )}
          {publishError.kind === 'blocked' && (publishError.designatable ?? []).length > 0 && (
            <div className="flex flex-col items-start gap-1 mb-2">
              {publishError.designatable!.map(d => (
                <button
                  key={d.repoPath}
                  type="button"
                  disabled={designation.isPending}
                  className="btn-secondary-sm"
                  onClick={async () => {
                    try {
                      await designation.designateAsync(d.repoPath, d.branch)
                    } catch {
                      return  // shown below from designation.error
                    }
                    // Fixed: drop its line; repos blocked for another reason (detached HEAD…) stay
                    // listed. Once none is left, the user just retries "Publier".
                    setPublishError(prev => {
                      if (prev?.kind !== 'blocked') return prev
                      const keep = prev.repos.map((_, i) => prev.repoPaths?.[i] !== d.repoPath)
                      const repos = prev.repos.filter((_, i) => keep[i])
                      if (repos.length === 0) return null
                      return {
                        ...prev,
                        repos,
                        repoPaths: prev.repoPaths?.filter((_, i) => keep[i]),
                        designatable: (prev.designatable ?? []).filter(x => x.repoPath !== d.repoPath),
                      }
                    })
                  }}
                >
                  {d.name} — {t('layout.modificationControl.designate', { branch: d.branch })}
                </button>
              ))}
              {designation.error && (
                <p className="text-xs text-status-danger">
                  {t('layout.modificationControl.designateFailed', { error: errorMessage(designation.error) })}
                </p>
              )}
            </div>
          )}
          {(publishError.kind === 'conflict' || publishError.kind === 'generic') && publishError.published.length > 0 && (
            <p className="text-xs text-ink-3 mb-2">
              {t('layout.modificationControl.alreadyPublished', { repos: publishError.published.join(', ') })}
            </p>
          )}
          {resolveMutation.isError && (
            <p className="text-xs text-status-danger mb-2">
              {resolveMutation.error instanceof Error ? resolveMutation.error.message : String(resolveMutation.error)}
            </p>
          )}
          <div className="flex gap-2 justify-end mt-4">
            <button type="button" onClick={() => setPublishError(null)} className="btn-secondary-sm">
              {t('common.close')}
            </button>
            {publishError.kind === 'conflict' && (
              <button
                type="button"
                // GH38: the repo that conflicted, not necessarily the repo concerné.
                onClick={() => resolveMutation.mutate(publishError)}
                disabled={resolveMutation.isPending}
                className="btn-primary-sm flex items-center gap-1"
              >
                <GitMerge size={11} />
                {t('layout.modificationControl.resolveConflicts')}
              </button>
            )}
          </div>
        </PublishPopover>
      )}
    </div>
  )
}
