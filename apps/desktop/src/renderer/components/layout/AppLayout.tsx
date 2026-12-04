import { Outlet, useRouterState, useNavigate, useRouter } from '@tanstack/react-router'
import { useState, useRef, useCallback, useEffect, type MouseEvent as ReactMouseEvent } from 'react'
import { ActivityBar } from './ActivityBar'
import { Sidebar } from './Sidebar'
import { SystemViewProvider } from '../../contexts/SystemViewContext'
import { SearchProvider } from '../../contexts/SearchContext'
import { VersioningProvider } from '../../contexts/VersioningContext'
import { SelectedRepoProvider } from '../../contexts/SelectedRepoContext'
import { TerminalProvider } from '../../contexts/TerminalContext'
import { TerminalPanel } from '../terminal/TerminalPanel'
import { CompareRefsProvider } from '../../contexts/CompareRefsContext'
import { useAutoPull } from '../../hooks/useAutoPull'
import { useWindowTitle } from '../../lib/useWindowTitle'
import { ForgeAccessBanner } from './ForgeAccessBanner'
import { RepoAccessBanner } from './RepoAccessBanner'
import { JobBanner } from '../admin/JobBanner'
import { capabilities } from '../../platform'
import { isSidebarToggleShortcut, loadSidebarCollapsed, saveSidebarCollapsed } from './sidebarCollapse'
import { isProductVersionsPath } from '../versions/useVersions'
import { isValidationPath } from '../validation/useValidations'
import { ElementNavProvider } from '../../contexts/ElementNavContext'
import { ElementPreviewPopup } from '../element/ElementPreviewPopup'
import { UpdateInstallingOverlay } from './UpdateInstallingOverlay'
import { EXECUTIONS_PATH } from '../../lib/executionsRoute'
import { useOptionalTabs } from '../../contexts/TabsContext'

export type Panel = 'account' | 'project' | 'search' | 'version' | 'requirements' | 'tests' | 'campaigns' | 'issues' | 'validation' | 'dashboard' | 'parameters' | 'merge'

const SIDEBAR_ONLY_PANELS: Panel[] = ['account']

const SIDEBAR_WIDTH_KEY = 'polenta.sidebarWidth'
const SIDEBAR_WIDTH_DEFAULT = 260
const SIDEBAR_WIDTH_MIN = 160
const SIDEBAR_WIDTH_MAX = 500

/** Shared with TabsContext.tsx so both derive "current project" from the exact same rule. */
export function deriveCurrentProjectId(search: string): string | null {
  return new URLSearchParams(search ?? '').get('projectId')
}

/** category (from the `category` search param of /product and /components) tells requirements
 *  apart from tests/campaigns — those two routes host all three, split only by that param. Doc
 *  routes (/req/, /test/, /campaign/) already know their own kind from the path, no param needed. */
export function deducePanel(pathname: string, category?: string): Panel {
  if (pathname === '/search') return 'search'

  if (pathname === '/product' || pathname === '/components') {
    if (category === 'test') return 'tests'
    if (category === 'campaign') return 'campaigns'
    if (category === 'issue') return 'issues'
    return 'requirements'
  }

  if (isValidationPath(pathname)) return 'validation'
  if (pathname === '/query' || pathname === '/dashboard') return 'dashboard'
  if (pathname === '/parameters') return 'parameters'
  // GH243 — Constellation : panneau Exigences ; modifications locales et « Impact à vérifier » :
  // panneau Version (ex-vue Changesets, retirée).
  if (pathname === '/constellation') return 'requirements'

  if (pathname.startsWith('/req/')) return 'requirements'
  if (pathname.startsWith('/test/')) return 'tests'
  if (pathname.startsWith('/campaign/')) return 'campaigns'
  // GH400 — vue Exécutions : panneau Campagnes (icônes Campagnes / Exécutions).
  if (pathname === EXECUTIONS_PATH) return 'campaigns'
  // GH233 — pendant une résolution de conflits : « Fichiers en conflit » (pas d'icône dédiée).
  if (pathname === '/merge-resolve') return 'merge'

  if (
    pathname === '/graph' ||
    pathname === '/diff' ||
    pathname === '/version-diff' ||
    pathname === '/versioning' ||
    pathname === '/local-impact' ||
    pathname === '/revalidation' ||
    pathname === '/baseline' ||
    // GH201 — sous-panneau « Produit » : accueil, backlog, page d'une version.
    isProductVersionsPath(pathname)
  ) {
    return 'version'
  }

  return 'project'
}

/** GH483 — page mémorisée d'un panneau, rouverte au clic sur son icône. */
interface SavedRoute {
  pathname: string
  search: string
}

/** GH483 — état du panneau latéral propre à un onglet. */
interface TabPanelState {
  /** Replié / déplié (GH123). */
  collapsed: boolean
  /** Panneau sans route (Compte), affiché à la place de celui de la route. */
  override: Panel | null
  lastVersion: SavedRoute | null
  lastDashboard: SavedRoute | null
  lastCampaigns: SavedRoute | null
  lastValidation: SavedRoute | null
  /** Projet auquel appartiennent les routes mémorisées. */
  projectId: string | null
}

/** État d'un onglet qui n'en a pas encore : replié selon la préférence du poste (GH123). */
function freshTabPanel(projectId: string | null): TabPanelState {
  return {
    collapsed: loadSidebarCollapsed(),
    override: null,
    lastVersion: null,
    lastDashboard: null,
    lastCampaigns: null,
    lastValidation: null,
    projectId,
  }
}

export function AppLayout() {
  const navigate = useNavigate()
  const { pathname, search } = useRouterState({
    select: s => ({ pathname: s.location.pathname, search: s.location.searchStr })
  })

  const searchParams = new URLSearchParams(search ?? '')
  const currentProjectId = deriveCurrentProjectId(search)

  // T155: runs for as long as a project is open, independently of which panel is active — a
  // non-git-initiated user should never have to open the Version panel to stay up to date.
  // No-ops internally while `currentProjectId` is null. Called here rather than from inside
  // `VersioningProvider` below purely so it's unconditional, next to the other top-level hooks,
  // ahead of this component's early `if (!currentProjectId) return inner` (rules of hooks).
  useAutoPull(currentProjectId)
  // GH338 — titre de fenêtre posé ici (toujours monté), pas dans un panneau de la barre latérale.
  useWindowTitle(currentProjectId)

  // GH483 — état du panneau latéral rangé par onglet actif. Tous les onglets partagent cette
  // instance d'AppLayout (un onglet n'est qu'une URL) : un état unique s'appliquait à tous.
  const activeTabId = useOptionalTabs()?.activeTabId ?? ''
  const [panelByTab, setPanelByTab] = useState<Record<string, TabPanelState>>({})
  const panel = panelByTab[activeTabId] ?? freshTabPanel(currentProjectId)
  const updatePanel = useCallback((patch: Partial<TabPanelState>) => {
    setPanelByTab(prev => {
      const current = prev[activeTabId] ?? freshTabPanel(currentProjectId)
      return { ...prev, [activeTabId]: { ...current, ...patch } }
    })
  }, [activeTabId, currentProjectId])

  // Sidebar-only panels (account, search) have no dedicated route — track separately
  const sidebarOverride = panel.override
  const setSidebarOverride = useCallback((override: Panel | null) => updatePanel({ override }), [updatePanel])

  const routePanel = deducePanel(pathname, searchParams.get('category') ?? undefined)
  const activePanel: Panel = sidebarOverride ?? routePanel

  // Au changement de projet dans un onglet, les routes mémorisées (d'un autre projet) sont oubliées.
  // Déclaré avant les effets qui mémorisent la page courante : au même rendu, la nouvelle l'emporte.
  useEffect(() => {
    setPanelByTab(prev => {
      const current = prev[activeTabId] ?? freshTabPanel(currentProjectId)
      if (current.projectId === currentProjectId) return prev[activeTabId] ? prev : { ...prev, [activeTabId]: current }
      return {
        ...prev,
        [activeTabId]: { ...current, projectId: currentProjectId, lastVersion: null, lastDashboard: null, lastCampaigns: null, lastValidation: null },
      }
    })
  }, [activeTabId, currentProjectId])

  // Remembers which sub-view of the "version" panel (graph/baseline/version-diff) was
  // last open, so switching to another activity-bar panel and back
  // restores it instead of always resetting to the product versions (GH289) — see handleSelectPanel below.
  const lastVersionRoute = panel.lastVersion

  useEffect(() => {
    if (routePanel === 'version') {
      updatePanel({ lastVersion: { pathname, search: search ?? '' } })
    }
  }, [routePanel, pathname, search, updatePanel])

  // T109: même mécanisme pour le panneau "Suivi" (dashboard/query) — sans ça, cliquer sur
  // Suivi retombait toujours sur /query, quel que soit ce qui était affiché avant (un
  // dashboard bien chargé, cf. retour utilisateur), au lieu de restaurer la sous-vue quittée.
  const lastDashboardRoute = panel.lastDashboard

  useEffect(() => {
    if (routePanel === 'dashboard') {
      updatePanel({ lastDashboard: { pathname, search: search ?? '' } })
    }
  }, [routePanel, pathname, search, updatePanel])

  // GH400 — panneau Campagnes : dernière page affichée (Campagnes ou Exécutions), rouverte au clic
  // sur l'icône de la barre d'activité.
  const lastCampaignsRoute = panel.lastCampaigns

  useEffect(() => {
    if (routePanel === 'campaigns') updatePanel({ lastCampaigns: { pathname, search: search ?? '' } })
  }, [routePanel, pathname, search, updatePanel])

  // GH425 — panneau Validation : dernière page affichée (une validation, ou l'accueil), rouverte au
  // clic sur l'icône de la barre d'activité. Même URL, donc même clé de position de grille (GH300).
  const lastValidationRoute = panel.lastValidation

  useEffect(() => {
    if (routePanel === 'validation') updatePanel({ lastValidation: { pathname, search: search ?? '' } })
  }, [routePanel, pathname, search, updatePanel])

  const router = useRouter()

  const [sidebarWidth, setSidebarWidth] = useState<number>(() => {
    const stored = localStorage.getItem(SIDEBAR_WIDTH_KEY)
    const parsed = stored ? parseInt(stored, 10) : NaN
    return isNaN(parsed) ? SIDEBAR_WIDTH_DEFAULT : Math.min(SIDEBAR_WIDTH_MAX, Math.max(SIDEBAR_WIDTH_MIN, parsed))
  })

  const dragState = useRef<{ startX: number; startWidth: number } | null>(null)

  const handleDragMouseDown = useCallback((e: ReactMouseEvent) => {
    e.preventDefault()
    dragState.current = { startX: e.clientX, startWidth: sidebarWidth }

    const onMouseMove = (ev: MouseEvent) => {
      if (!dragState.current) return
      const dx = ev.clientX - dragState.current.startX
      const newWidth = Math.min(SIDEBAR_WIDTH_MAX, Math.max(SIDEBAR_WIDTH_MIN, dragState.current.startWidth + dx))
      setSidebarWidth(newWidth)
    }

    const onMouseUp = () => {
      document.removeEventListener('mousemove', onMouseMove)
      document.removeEventListener('mouseup', onMouseUp)
      dragState.current = null
    }

    document.addEventListener('mousemove', onMouseMove)
    document.addEventListener('mouseup', onMouseUp)
  }, [sidebarWidth])

  useEffect(() => {
    localStorage.setItem(SIDEBAR_WIDTH_KEY, String(sidebarWidth))
  }, [sidebarWidth])

  // GH123: sidebar collapsed/expanded, VS Code style — re-clicking the active activity-bar icon or
  // Ctrl+B toggles it. GH483: per tab. The per-machine preference (localStorage) only seeds tabs
  // that have no state yet (new tab, reload), and is written on an explicit choice only — never
  // on a mere switch between tabs, or a tab without state would follow the last choice made elsewhere.
  const sidebarCollapsed = panel.collapsed
  const setSidebarCollapsed = useCallback((collapsed: boolean) => {
    saveSidebarCollapsed(collapsed)
    updatePanel({ collapsed })
  }, [updatePanel])

  useEffect(() => {
    // Bubble phase on window: a richtext editor (Ctrl+B = bold) has already handled the key, and
    // isSidebarToggleShortcut skips editable targets anyway.
    const onKeyDown = (e: KeyboardEvent) => {
      if (!isSidebarToggleShortcut(e)) return
      e.preventDefault() // web client: Firefox opens its bookmarks sidebar on Ctrl+B
      setSidebarCollapsed(!sidebarCollapsed)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [sidebarCollapsed, setSidebarCollapsed])

  function handleSelectPanel(p: Panel) {
    // GH123: the active icon no longer re-navigates to the panel's default route, it only
    // collapses/expands the sidebar. Collapsing Account also drops the override, so the next
    // expand shows the route's panel.
    if (p === activePanel) {
      if (!sidebarCollapsed) setSidebarOverride(null)
      setSidebarCollapsed(!sidebarCollapsed)
      return
    }
    setSidebarCollapsed(false)

    if (SIDEBAR_ONLY_PANELS.includes(p)) {
      setSidebarOverride(p)
      return
    }
    setSidebarOverride(null)

    switch (p) {
      case 'project':
        if (currentProjectId) {
          navigate({ to: '/schema', search: { repoPath: '', projectId: currentProjectId } })
        } else {
          navigate({ to: '/' })
        }
        break
      case 'version':
        if (currentProjectId) {
          const params = new URLSearchParams(lastVersionRoute?.search ?? '')
          switch (lastVersionRoute?.pathname) {
            case '/baseline':
              navigate({ to: '/baseline', search: { projectId: currentProjectId } })
              break
            case '/local-impact':
            case '/revalidation':
              navigate({ to: lastVersionRoute.pathname, search: { projectId: currentProjectId } })
              break
            case '/versions':
              navigate({ to: '/versions', search: { projectId: currentProjectId } })
              break
            case '/version-diff':
              navigate({
                to: '/version-diff',
                search: {
                  projectId: currentProjectId,
                  repoPath: params.get('repoPath') ?? '',
                  ref1: params.get('ref1') ?? undefined,
                  sha1: params.get('sha1') ?? undefined,
                  ref2: params.get('ref2') ?? undefined,
                  sha2: params.get('sha2') ?? undefined,
                },
              })
              break
            case '/graph':
              navigate({ to: '/graph', search: { projectId: currentProjectId, sha: params.get('sha') ?? undefined } })
              break
            default:
              // GH201 — page d'une version ou backlog : retour à la même page.
              if (lastVersionRoute && isProductVersionsPath(lastVersionRoute.pathname)) {
                router.history.push(`${lastVersionRoute.pathname}${lastVersionRoute.search}`)
                break
              }
              // GH289 — sans sous-vue mémorisée, le panneau Version s'ouvre sur la version produit.
              navigate({ to: '/versions', search: { projectId: currentProjectId } })
          }
        }
        break
      case 'campaigns':
        // GH400 — retour à la vue Exécutions (même type, même mode) si c'est elle qui était affichée.
        if (lastCampaignsRoute?.pathname === EXECUTIONS_PATH) {
          router.history.push(`${lastCampaignsRoute.pathname}${lastCampaignsRoute.search}`)
          break
        }
      // fallthrough
      case 'requirements':
      case 'tests':
      case 'issues': {
        const category = p === 'requirements' ? 'requirement' : p === 'tests' ? 'test' : p === 'issues' ? 'issue' : 'campaign'
        // Carries the current `repo` forward instead of clearing it (as the old single "Système"
        // entry always did): with three tabs now sharing this reset, clearing repo on every click
        // sends SystemViewContext down its `!urlRepo` branch each time — which waits on every
        // workspace repo's schema (`allSchemasLoaded`) before it can even pick a default node/type.
        // Cheap for a mono-repo project, but on a workspace with several component repos (polenta-repo.yaml dependencies)
        // that's real git/disk I/O on the main process, repeated on every tab switch — the
        // multi-second freeze reported after this change. Only node/type are tab-specific and need
        // clearing; the selected component stays valid across Exigences/Tests/Campagnes.
        navigate({ to: '/product', search: { projectId: currentProjectId ?? '', tab: undefined, repo: searchParams.get('repo') ?? undefined, node: undefined, type: undefined, category } })
        break
      }
      case 'validation':
        if (currentProjectId) {
          // GH425 — retour sur la validation quittée (même URL, donc même position de grille, GH300) ;
          // sans page mémorisée, l'accueil du panneau.
          if (lastValidationRoute) router.history.push(`${lastValidationRoute.pathname}${lastValidationRoute.search}`)
          else navigate({ to: '/validations', search: { projectId: currentProjectId } })
        }
        break
      case 'parameters':
        if (currentProjectId) navigate({ to: '/parameters', search: { projectId: currentProjectId, repo: undefined } })
        break
      case 'dashboard':
        if (currentProjectId) {
          const params = new URLSearchParams(lastDashboardRoute?.search ?? '')
          if (lastDashboardRoute?.pathname === '/query') {
            navigate({ to: '/query', search: { projectId: currentProjectId, queryId: params.get('queryId') ?? undefined } })
          } else {
            // Défaut, et cas `/dashboard` : redirige vers le dernier dashboard consulté si
            // connu, sinon vers le premier de la liste (T109) — jamais un simple retour à
            // la vue Requêtes vide.
            navigate({ to: '/dashboard', search: { projectId: currentProjectId, dashboardId: params.get('dashboardId') ?? undefined } })
          }
        }
        break
      case 'search':
        if (currentProjectId) {
          navigate({ to: '/search', search: { projectId: currentProjectId } })
        }
        break
    }
  }

  const inner = (
    <div className="flex h-full overflow-hidden bg-canvas">
      <ActivityBar activePanel={activePanel} onSelect={handleSelectPanel} hasProject={!!currentProjectId} sidebarCollapsed={sidebarCollapsed} />
      <Sidebar activePanel={activePanel} currentProjectId={currentProjectId} width={sidebarWidth} collapsed={sidebarCollapsed} />
      {!sidebarCollapsed && (
        <div
          className="bg-edge hover:bg-status-info-solid cursor-col-resize shrink-0 transition-colors"
          style={{ width: 4 }}
          onMouseDown={handleDragMouseDown}
        />
      )}
      <div className="flex-1 flex flex-col overflow-hidden">
        <ForgeAccessBanner />
        {capabilities.serverAdmin && <JobBanner />}
        {currentProjectId && <RepoAccessBanner projectId={currentProjectId} />}
        <main className="flex-1 overflow-auto">
          <Outlet />
        </main>
        {/* GH238 — terminal des vues Version (rien hors projet ouvert : pas de TerminalProvider). */}
        <TerminalPanel />
      </div>
      {/* GH302 — l'application se ferme pour laisser place à l'installeur. */}
      <UpdateInstallingOverlay />
    </div>
  )

  // VersioningProvider is mounted whenever a project is open so that VersioningContext
  // (branch name, isReadonly) is available to all routes — including SystemView.
  // SelectedRepoProvider and SystemViewProvider are nested inside so they can consume
  // useVersioning(). `key={currentProjectId}` on SelectedRepoProvider forces a remount
  // (fresh selection state, back to the new root) on project switch instead of an
  // internal reset effect.
  //
  // SystemViewProvider is mounted unconditionally (not just while routePanel === 'system')
  // even though it's only consumed by the Système views: wrapping `inner` in it only when
  // on that panel used to make `inner` change JSX type at that slot every time the user
  // entered/left Système, forcing React to unmount and remount the entire app shell
  // (ActivityBar, Sidebar, main/Outlet) — wiping any in-memory state living below AppLayout,
  // including the Version panel's remembered sub-view.
  // SystemViewProvider's own effects already no-op outside /product and /components.
  if (!currentProjectId) return inner

  return (
    <VersioningProvider currentProjectId={currentProjectId}>
      <SelectedRepoProvider key={currentProjectId}>
        <TerminalProvider>
          <CompareRefsProvider>
            <SystemViewProvider currentProjectId={currentProjectId}>
              {/* GH229 — liens sur les ID d'élément et popup d'aperçu, pour tous les écrans. */}
              <ElementNavProvider currentProjectId={currentProjectId}>
                <SearchProvider key={currentProjectId} currentProjectId={currentProjectId}>
                  {inner}
                </SearchProvider>
                <ElementPreviewPopup />
              </ElementNavProvider>
            </SystemViewProvider>
          </CompareRefsProvider>
        </TerminalProvider>
      </SelectedRepoProvider>
    </VersioningProvider>
  )
}
