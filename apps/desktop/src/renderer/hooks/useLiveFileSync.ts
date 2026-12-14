import { useEffect, useRef } from 'react'
import { useRouterState } from '@tanstack/react-router'
import { useQueryClient, type QueryFilters } from '@tanstack/react-query'
import { decodeProjectId } from '../lib/projectId'
import { isInsideWorkspace } from '../lib/pathScope'
import { deriveCurrentProjectId } from '../components/layout/AppLayout'
import { EVENTS_RECONNECTED } from '../lib/webEvents'
import { WORKSPACE_LINK_QUERY_KEYS } from './useWorkspaceLinks'
import { InvalidationBatcher } from '../lib/invalidationBatcher'

/**
 * Subscribes to `repo:file-changed`, pushed by the main process (RepoWatcherService, via
 * `registerHandlers`) whenever a watched repo changes out-of-band — an external edit, a
 * `git checkout`/`pull`, a bulk-import script writing directly to disk (as in the
 * exigences_320AW_RP1.yaml import). Without this, those changes only became visible after a
 * full app restart: schema.yaml's own cache got a manual "Actualiser" button fix earlier, but
 * the tree/objects/requirement/test caches populated by SystemView had no equivalent at all.
 *
 * Every affected query key consistently places `repoPath` at index 1 (`['schema', repoPath]`,
 * `['tree', repoPath, nodeId, typeId]`, `['objects', repoPath, category, nodeId, typeId]`,
 * `['requirement', repoPath, id]`, `['requirements-all', repoPath]`, …) — relied on below for
 * the `'*'` full-refresh case, where a ref change (checkout/pull/merge) gives no per-file
 * signal to narrow down.
 */
const DASHBOARD_KEYS = ['dashboards', 'dashboard', 'print-dashboard', 'suivi-updates']

/** GH343 — dossier du projet affiché (`projectId` de la route), `null` sans projet ou id illisible. */
function workspaceDirOf(projectId: string | null): string | null {
  if (!projectId) return null
  try {
    return decodeProjectId(projectId)
  } catch {
    return null
  }
}

export function useLiveFileSync(): void {
  const qc = useQueryClient()
  // GH343 — fenêtre sur un projet : les changements des repos d'un autre projet (ouvert dans une
  // autre fenêtre) ne la concernent pas — sans ce filtre, toute écriture là-bas relançait ici les
  // lectures des clés globales (couverture, widgets, versions…). Sans projet (accueil) : tout passe.
  const projectId = useRouterState({ select: s => deriveCurrentProjectId(s.location.searchStr) })
  const workspaceDirRef = useRef<string | null>(null)
  workspaceDirRef.current = workspaceDirOf(projectId)

  useEffect(() => {
    // GH397 — invalidations regroupées : une rafale d'écritures (import, agent MCP, autre onglet)
    // relance chaque lecture concernée une fois, pas une fois par fichier (lib/invalidationBatcher.ts).
    // GH389 — l'index des liens d'élément (versions, validations de tous les repos) en profite aussi.
    const batcher = new InvalidationBatcher(qc)
    const inv = (filters: QueryFilters) => batcher.add(filters)
    const unsubscribe = window.polenta.on('repo:file-changed', (...args: unknown[]) => {
      const [repoPath, relPath] = args as [string, string]
      const workspaceDir = workspaceDirRef.current
      if (workspaceDir && typeof repoPath === 'string' && !isInsideWorkspace(workspaceDir, repoPath)) return

      // T175 — l'analyse locale couvre tout le workspace (clé indexée sur le repo racine) : tout
      // changement d'élément/lien ou de ref dans n'importe quel repo la rend périmée.
      if (relPath === '*' || /^(requirements|tests|links)\//.test(relPath)) {
        inv({ queryKey: ['impact-analysis:local'] })
        // T173 — éléments marqués du workspace (même périmètre).
        inv({ queryKey: ['revalidation:flagged'] })
      }

      // GH105 — objets, liens et types de lien agrégés sur le workspace (clés indexées sur le repo
      // racine) : tout changement d'élément, de lien, de schéma ou de la liste des composants,
      // dans n'importe quel repo, les rend périmés.
      if (relPath === '*' || relPath === '.polenta/schema.yaml' || relPath === 'polenta-repo.yaml'
        || /^(requirements|tests|issues|links)\//.test(relPath)) {
        for (const key of WORKSPACE_LINK_QUERY_KEYS) inv({ queryKey: [key] })
        // Couverture calculée sur tout le workspace (clé indexée sur le repo affiché).
        inv({ queryKey: ['traceability-matrix'] })
        // GH206 — pré-contrôle des menus de statut : règles du schéma, champs et couverture.
        inv({ queryKey: ['transitions'] })
      }

      // GH65 / GH74 — résultats des widgets de la vue Suivi : clé indexée sur le repo RACINE, mais le
      // graphe agrège tout le workspace. Un changement de données (exécutions comprises), de ref
      // (avance rapide du pull automatique), de la bibliothèque projet ou d'un script de requête
      // (écrit hors de l'app, MCP) dans n'importe quel repo les rend périmés.
      if (relPath === '*' || /^(requirements|tests|test-runs|links|campaigns|versions|issues|validations|queries|dashboards\/lib)\//.test(relPath)) {
        inv({ queryKey: ['widget-query-result'] })
        inv({ queryKey: ['widget-drilldown'] }) // popup de détail ouverte (même dataset)
      }
      // GH201 — versions : arbre, pages et backlogs (clés `versions`, tous repos) — une version, un
      // élément, le schéma ou les dépendances changent la page, le backlog et le statut de design ;
      // GH245 : les liens changent l'analyse d'impact, les campagnes les tests à exécuter.
      if (relPath === '*' || relPath === '.polenta/schema.yaml' || relPath === 'polenta-repo.yaml'
        || /^(requirements|tests|versions|issues|links|campaigns)\//.test(relPath)) {
        inv({ queryKey: ['versions'] })
        inv({ queryKey: ['validations'] })
      }
      if (relPath === '*' || /^(versions|validations)\//.test(relPath)) inv({ queryKey: ['element-nav'] })
      // GH399 — liens d'exécution : ID du repo (index), et ligne d'une exécution (campagne, entrée,
      // marqueurs : suit aussi les campagnes).
      if (relPath.startsWith('test-runs/')) inv({ queryKey: ['element-nav', 'runs', repoPath] })
      if (relPath === '*' || /^(test-runs|campaigns)\//.test(relPath)) inv({ queryKey: ['execution-run', repoPath] })
      // GH210 — reflets Design et Validation : versions, validations, exigences, schéma.
      if (relPath === '*' || relPath === '.polenta/schema.yaml' || relPath === 'polenta-repo.yaml'
        || /^(requirements|versions|validations)\//.test(relPath)) {
        inv({ queryKey: ['reflections'] })
      }
      // GH197 — historique des exécutions : runs, campagnes, tests et liens (couverture d'une exigence).
      if (relPath === '*' || /^(tests|test-runs|links|campaigns)\//.test(relPath)) {
        inv({ queryKey: ['execution-history'] })
      }
      // Runs d'un test (consultation d'un run) : sans cela, un run écrit ailleurs restait introuvable
      // dans la liste en cache (« Non exécuté ») jusqu'au prochain rechargement.
      if (relPath === '*' || relPath.startsWith('test-runs/')) inv({ queryKey: ['test-runs'] })
      // GH74 — bandeau des mises à jour : requêtes des seeds (versions de modèle).
      if (relPath.startsWith('queries/')) inv({ queryKey: ['suivi-updates'] })
      // GH203 — vues d'équipe : pull, autre onglet, résolution de conflit.
      if (relPath === '*' || relPath.startsWith('.polenta/views/')) inv({ queryKey: ['saved-views'] })
      // GH490 — types lus dans le schéma d'un autre repo que la clé (composant) : catalogue des types
      // de la vue Suivi (clé du repo racine) et type d'un test (clé du repo du test).
      if (relPath === '*' || relPath === '.polenta/schema.yaml' || relPath === 'polenta-repo.yaml') {
        inv({ queryKey: ['suivi-object-types'] })
        inv({ queryKey: ['test-type-def'] })
      }

      if (relPath === '*') {
        inv({ predicate: (q) => q.queryKey[1] === repoPath })
        return
      }

      if (relPath === '.polenta/schema.yaml') {
        inv({ queryKey: ['schema', repoPath] })
        return
      }

      // GH18 — vue Suivi : requêtes/dashboards partagés écrits hors de l'app (tools MCP).
      // Clés `[<clé>, repoPath, username, …]` — match par préfixe, tout user. `dashboard` /
      // `print-dashboard` = dashboard ouvert (widgets), pas seulement la liste.
      if (relPath.startsWith('queries/')) {
        inv({ queryKey: ['queries', repoPath] })
        return
      }
      if (relPath.startsWith('dashboards/')) {
        for (const key of DASHBOARD_KEYS) inv({ queryKey: [key, repoPath] })
        return
      }
      // Requêtes/dashboards privés et ordres du panneau latéral vivent dans `.{user}.pref`.
      if (/^\.[^/]+\.pref$/.test(relPath)) {
        for (const key of ['queries', 'queries-order', 'dashboards-order', ...DASHBOARD_KEYS]) {
          inv({ queryKey: [key, repoPath] })
        }
        return
      }

      const treeMatch = /^\.polenta\/trees\/([^/]+)\/([^/]+)\.yaml$/.exec(relPath)
      if (treeMatch) {
        const [, nodeId, typeId] = treeMatch
        inv({ queryKey: ['tree', repoPath, nodeId, typeId] })
        inv({
          predicate: (q) =>
            q.queryKey[0] === 'objects' && q.queryKey[1] === repoPath &&
            q.queryKey[3] === nodeId && q.queryKey[4] === typeId,
        })
        return
      }

      // GH204 — validations : un fichier ou une exécution modifiés changent les pages ouvertes.
      if (/^(validations|test-runs)\//.test(relPath)) {
        inv({ queryKey: ['validations'] })
        if (relPath.startsWith('validations/')) return
      }

      // GH244 — issues : liste, fiche et vues.
      const issueMatch = /^issues\/([^/]+)\.yaml$/.exec(relPath)
      if (issueMatch) {
        inv({ queryKey: ['issues', repoPath] })
        inv({ queryKey: ['object', repoPath, 'issue', issueMatch[1]] })
        inv({
          predicate: (q) => q.queryKey[0] === 'objects' && q.queryKey[1] === repoPath && q.queryKey[2] === 'issue',
        })
        inv({ queryKey: ['tree', repoPath] })
        return
      }

      const objectMatch = /^(requirements|tests|campaigns)\/([^/]+)\.yaml$/.exec(relPath)
      if (objectMatch) {
        const [, dir, id] = objectMatch
        const category = dir === 'requirements' ? 'requirement' : dir === 'tests' ? 'test' : 'campaign'
        const singularKey = category
        const allKey = dir === 'requirements' ? 'requirements-all' : dir === 'tests' ? 'tests-all' : 'campaigns'
        inv({ queryKey: [singularKey, repoPath, id] })
        // GH342 — fiche de la vue Édition (SystemView, même clé que les issues ci-dessus) : une
        // modification faite ailleurs (autre fenêtre, MCP, pull) doit y arriver sans recharger.
        inv({ queryKey: ['object', repoPath, category, id] })
        inv({ queryKey: [allKey, repoPath] })
        inv({
          predicate: (q) => q.queryKey[0] === 'objects' && q.queryKey[1] === repoPath && q.queryKey[2] === category,
        })
        // GH490 — arbre du type (panneau latéral, vues Excel et Word) : il porte le titre des objets
        // et les objets non classés (GH180) ; un objet modifié ou créé hors app doit y apparaître.
        inv({ queryKey: ['tree', repoPath] })
      }
    })
    // GH44 — version web : connexion d'événements rétablie après une coupure, des changements ont
    // pu être manqués → tout relire (jamais émis sur le desktop).
    const unsubscribeReconnect = window.polenta.on(EVENTS_RECONNECTED, () => {
      batcher.dispose()
      void qc.invalidateQueries()
    })
    return () => {
      batcher.dispose()
      unsubscribe()
      unsubscribeReconnect()
    }
  }, [qc])
}
