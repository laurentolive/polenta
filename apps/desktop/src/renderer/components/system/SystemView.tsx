/**
 * SystemView — main document area for the System view.
 *
 * Per SPEC-SYSTEM-VIEW this component contains only:
 *   - A compact single-line toolbar
 *   - The document view (Excel / Word / Édition)
 *
 * Navigation state (selected node/type, filter, tree root) lives in
 * SystemViewContext and is driven by SystemPanel (sidebar).
 */

import { useState, useEffect, useMemo, useCallback, useRef } from 'react'
import { useRouterState } from '@tanstack/react-router'
import { useTranslation } from 'react-i18next'
import { StepsTable } from '../StepsTable'
import { LinkedReqValues } from '../parameters/LinkedReqValues'
import type { StepDraft } from '../StepsTable'
import { Grid3x3, FileText, Eye } from 'lucide-react'
import { CampaignListView } from './CampaignListView'
import { NoTypeForCategory } from './NoTypeForCategory'
import { useQuery, useMutation, useQueryClient, keepPreviousData } from '@tanstack/react-query'
import { useSystemView } from '../../contexts/SystemViewContext'
import { useSetTabTitle, useTabs } from '../../contexts/TabsContext'
import { treeFindNode, treeFlatten, computeSectionNumbers } from '../../hooks/useTreeState'
import { useSystemObjects } from '../../hooks/useSystemObjects'
import { useWorkspaceLinks, WorkspaceLinksProvider } from '../../hooks/useWorkspaceLinks'
import { ExcelView, type ExcelExportSource } from './ExcelView'
import { RowMaxHeightButton, ROW_MAX_LINES_ALL, readExcelRowMaxLines, writeExcelRowMaxLines } from './RowMaxHeightButton'
import { FoldAllButton } from './FoldAllButton'
import { useGridPrefs } from '../grid/useGridPrefs'
import { WordView } from './WordView'
import { EditView } from './EditView'
import { api } from '../../api'
import type { FieldVisibilityPatch } from '@polenta/api-client'
import { RichTextProvider } from '../../contexts/RichTextContext'
import { ParamRefProvider, useParamResolver } from '../../contexts/ParamRefContext'
import { useStableCallback } from '../../hooks/useStableCallback'
import { decodeProjectId } from '../../lib/projectId'
import { RichTextToolbar } from './RichTextToolbar'
import { ViewHeader } from '../layout/ViewHeader'
import { ExportButton } from '../export/ExportButton'
import { requirementsExportBaseName, testsExportBaseName } from '../export/exportFilenames'
import { buildDisplayedExportRows, buildExportOutline, buildExportRows, substituteExportParams, defaultVisibleFields, type ExportStep, type ExtraExportColumns } from '../../lib/exportColumns'
import type { SchemaFieldType } from '@polenta/types'
import { normalizeObject } from '../../lib/normalizeObject'
import type { ObjectLink, LinkTypeDefinition, Issue, Requirement, TestCase, TypeTreeNode, CoverageStatus, MatrixCell, SavedViewRef } from '@polenta/types'
import { flattenSystemNodes, isComputedColumnKey, fieldValueToText, statusValueLabels } from '@polenta/types'
import { useComputedColumns } from '../../hooks/useComputedColumns'
import { useOpenRowTarget } from '../../hooks/useOpenRowTarget'
import type { UpdateTestCaseDto } from '@polenta/zod-schemas'
import { FieldConfigModal, type ConfigTab } from './FieldConfigModal'
import { SavedViewsMenu } from './SavedViewsMenu'
import { layoutPatch, resolveLayout, sameLayout, type ViewLayout } from './savedViewSettings'
import { useElementNav } from '../../contexts/ElementNavContext'
import { isLinkColumn, normalizeLinkColumns } from './linkUtils'
import { firstVisibleNode, selectedRowNode, viewScroller } from './viewAnchor'
import { forgetViewScroll, viewScrollKey } from './viewScrollMemory'
import { TransitionScopeContext, transitionPreviewKey } from '../../hooks/useTransitionPreview'
import { notifyTransitionError, notifyTransitionResult } from '../../lib/transitionNotices'
import { REFLECTION_COLUMNS, reflectionText, type ReflectionsData } from './ReflectionCell'
import { registerEditFlusher } from '../../lib/pendingEdits'
import { useColumnFilters } from '../grid/useColumnFilters'
import type { ColumnFilters } from '../grid/columnFilters'
import { DocumentFieldFilterButton } from './DocumentFieldFilterButton'
import { DOCUMENT_HEADER_FIELDS, documentFilterFields, fieldFilterKeep } from './documentFieldFilters'
import { displayCellText, enumLabelFieldsOf } from './cellDisplayText'

/** Défaut des colonnes passé à `useGridPrefs` : la vue système calcule ses colonnes elle-même. */
const NO_COLUMNS: string[] = []
const SYSTEM_FIELDS_SET = new Set(['id', 'createdAt', 'updatedAt', 'author', 'objectTypeRef', 'version', 'status', 'originRuns'])

// ── Helper ────────────────────────────────────────────────────────────────────

function updateNodeObjectId(nodes: TypeTreeNode[], nodeId: string, objectId: string): TypeTreeNode[] {
  return nodes.map(n => {
    if (n.id === nodeId) return { ...n, objectId }
    if (n.children.length > 0) return { ...n, children: updateNodeObjectId(n.children, nodeId, objectId) }
    return n
  })
}

function renameNodeInTree(nodes: TypeTreeNode[], nodeId: string, name: string): TypeTreeNode[] {
  return nodes.map(n => {
    if (n.id === nodeId) return { ...n, name }
    if (n.children.length > 0) return { ...n, children: renameNodeInTree(n.children, nodeId, name) }
    return n
  })
}


// ── ViewLoading — attente des données des vues Tableau / Document ───────────

/** Zone vide pendant le chargement ; le libellé n'apparaît que si l'attente se prolonge, pour
 *  ne pas faire clignoter un « Chargement… » avant un affichage quasi immédiat. */
function ViewLoading() {
  const { t } = useTranslation()
  const [showLabel, setShowLabel] = useState(false)
  useEffect(() => {
    const timer = setTimeout(() => setShowLabel(true), 400)
    return () => clearTimeout(timer)
  }, [])
  return (
    <div className="flex-1 flex items-center justify-center text-ink-3 text-sm">
      {showLabel ? t('common.loading') : null}
    </div>
  )
}

// ── Main SystemView ───────────────────────────────────────────────────────────

export function SystemView() {
  const { t } = useTranslation()
  const qc = useQueryClient()
  const { activeTab, attemptHistoryNav } = useTabs()
  const {
    currentProjectId,
    category,
    repoPath,
    schemaLoading,
    nodes,
    linkTypes: schemaLinkTypes,
    effectiveNode,
    effectiveType,
    effectiveTypeId,
    effectiveNodeId,
    objectTypes,
    root,
    rootKey,
    setRoot,
    obsoleteObjects,
    canUndo,
    canRedo,
    undo,
    redo,
    readOnly,
    filter,
    filterOptions,
    handleInlineEdit,
    pendingEdits,
    clearPendingEditsFor,
    editingNodeId,
    setEditingNodeId,
    generateId,
    viewMode,
    storedViewMode,
    showView,
    switchView,
    createItemObject,
    gotoNodeId,
    gotoSeq,
    filtersResetSeq,
    anchorNodeId,
    clearGoto,
  } = useSystemView()

  // GH105 — objets, liens et types de lien de tout le workspace (candidats, pastilles, écriture
  // côté source) ; les types du schéma courant servent tant que ceux du workspace ne sont pas reçus.
  const ws = useWorkspaceLinks(currentProjectId)
  const linkTypes: LinkTypeDefinition[] = ws.typesLoaded ? ws.linkTypes : schemaLinkTypes

  // T171 — résolution des paramètres pour les exports (le ParamRefProvider est monté plus bas).
  const paramResolver = useParamResolver(repoPath, currentProjectId ? decodeProjectId(currentProjectId) : '')

  // T135 — `candidateObjects` (dropdown "ajouter un lien") ne se reconstruit que si ces deux
  // requêtes sont invalidées : sans ça, un titre modifié après le chargement initial (y compris
  // le "Sans titre" posé à la création) reste figé dans la liste de candidats indéfiniment, alors
  // que le titre réel de l'objet est bien à jour partout ailleurs (ex: en rouvrant l'objet).
  const invalidateCandidateObjects = useCallback(() => {
    qc.invalidateQueries({ queryKey: ['requirements-all', repoPath] })
    qc.invalidateQueries({ queryKey: ['tests-all', repoPath] })
    qc.invalidateQueries({ queryKey: ['links-objects'] }) // GH105 — candidats du workspace
    // GH180 — le nom d'un élément d'arbre est le titre de son objet, lu au chargement de l'arbre.
    qc.invalidateQueries({ queryKey: ['tree', repoPath] })
  }, [qc, repoPath])

  // T172 — un élément qui quitte l'approbation marque `needsRevalidation` ses éléments liés,
  // qui peuvent être d'un autre type/nœud que la vue courante : invalidation par préfixe.
  const invalidateImpactedObjects = useCallback(() => {
    qc.invalidateQueries({ queryKey: ['objects', repoPath] })
    qc.invalidateQueries({ queryKey: ['object', repoPath] })
    qc.invalidateQueries({ queryKey: ['traceability-matrix'] })
    invalidateCandidateObjects()
  }, [qc, repoPath, invalidateCandidateObjects])


  // Hauteur max des lignes de la vue tableau (en lignes de texte) — préférence d'affichage
  // de l'utilisateur, persistée en localStorage, commune à tous les projets et à toutes les grilles (GH389).
  const [excelRowMaxLines, setExcelRowMaxLines] = useState<number>(readExcelRowMaxLines)
  const changeExcelRowMaxLines = useCallback((value: number) => {
    setExcelRowMaxLines(value)
    writeExcelRowMaxLines(value)
  }, [])

  // GH228 — the edit mode itself comes from the URL (SystemViewContext).
  useEffect(() => {
    if (editingNodeId !== null) {
      // T164 — entrer en Vue Édition efface toute cible "goto" (le clic simple qui précède
      // un double-clic en a posé une). `SystemPanel.handleGoto` ignore ensuite toute requête
      // tant que `editingNodeId !== null`, donc aucune cible ne peut réapparaître avant la
      // sortie d'Édition.
      clearGoto()
    }
  }, [editingNodeId, clearGoto])


  const sectionNumbers = useMemo(() => computeSectionNumbers(root), [root])

  // ── Object loading for Edit view ──────────────────────────────────────────

  const editingTreeNode = useMemo(
    () => (editingNodeId ? treeFindNode(root, editingNodeId) : null),
    [editingNodeId, root],
  )
  const editingObjectId = editingTreeNode?.kind === 'item' ? (editingTreeNode.objectId ?? null) : null

  const { data: loadedObject, isLoading: loadedObjectLoading } = useQuery({
    queryKey: ['object', repoPath, effectiveType?.category, editingObjectId],
    queryFn: async () => {
      if (!editingObjectId || !effectiveType?.category || !repoPath) return null
      if (effectiveType.category === 'requirement') {
        return api.requirements.get(repoPath, editingObjectId)
      }
      if (effectiveType.category === 'test') {
        return api.tests.get(repoPath, editingObjectId)
      }
      if (effectiveType.category === 'issue') {
        return api.issues.get(repoPath, editingObjectId)
      }
      return null
    },
    enabled: !!editingObjectId && !!effectiveType?.category && !!repoPath,
    // GH170 — gardé en cache (était `gcTime: 0`) : au remontage de la vue (retour sur un onglet),
    // la fiche s'affiche aussitôt au lieu de « Chargement… ». Relue quand même à chaque montage
    // pour ne jamais rester sur une version périmée (modifiée entre-temps dans un autre onglet) ;
    // EditView adopte ce refetch sans écraser une saisie en cours (cf. son effet [objectData]).
    refetchOnMount: 'always',
  })

  const objectData = useMemo((): Record<string, string> | null => {
    if (!loadedObject) return null
    const cat = effectiveType?.category
    if (cat === 'requirement') {
      const req = loadedObject as Requirement
      return {
        id: req.id,
        title: req.title ?? '',
        status: req.status ?? '',
        needsRevalidation: req.needsRevalidation ? 'true' : '',
        createdAt: req.createdAt ?? '',
        updatedAt: req.updatedAt ?? '',
        author: req.createdBy ?? '',
        objectTypeRef: req.objectTypeRef ?? '',
        ...Object.fromEntries(
          Object.entries(req.fields ?? {}).map(([k, v]) => [k, fieldValueToText(v)]),
        ),
      }
    }
    if (cat === 'test') {
      const tc = loadedObject as TestCase
      return {
        id: tc.id,
        title: tc.title ?? '',
        status: tc.status ?? '',
        needsRevalidation: tc.needsRevalidation ? 'true' : '',
        createdAt: tc.createdAt ?? '',
        updatedAt: tc.updatedAt ?? '',
        author: tc.createdBy ?? '',
        objectTypeRef: tc.objectTypeRef ?? '',
        ...Object.fromEntries(
          Object.entries(tc.fields ?? {}).map(([k, v]) => [k, fieldValueToText(v)]),
        ),
      }
    }
    if (cat === 'issue') {
      const issue = loadedObject as Issue
      return {
        id: issue.id,
        title: issue.title ?? '',
        status: issue.status ?? '',
        createdAt: issue.createdAt ?? '',
        updatedAt: issue.updatedAt ?? '',
        author: issue.createdBy ?? '',
        objectTypeRef: issue.objectTypeRef ?? '',
        originRuns: issue.origin?.runs?.join(', ') ?? '',
        ...Object.fromEntries(
          Object.entries(issue.fields ?? {}).map(([k, v]) => [k, fieldValueToText(v)]),
        ),
      }
    }
    return null
  }, [loadedObject, effectiveType?.category])

  const [, setIsCreating] = useState(false)

  // ── Test steps state (edit view only) ────────────────────────────────────
  const [testSteps, setTestSteps] = useState<StepDraft[]>([])
  const testStepsRef = useRef<StepDraft[]>([])

  // True if the object currently in edit mode is a test case (regardless of schema cache)
  const isEditingTestCase =
    effectiveType?.category === 'test' ||
    (loadedObject != null && 'steps' in (loadedObject as unknown as Record<string, unknown>))

  useEffect(() => {
    testStepsRef.current = testSteps
  }, [testSteps])

  // Sync steps when the loaded test case changes
  useEffect(() => {
    if (loadedObject != null && 'steps' in (loadedObject as unknown as Record<string, unknown>)) {
      const tc = loadedObject as TestCase
      const sorted = (tc.steps ?? [])
        .slice()
        .sort((a, b) => a.order - b.order)
        .map(s => ({ action: s.action, expectedResult: s.expectedResult }))
      setTestSteps(sorted.length > 0 ? sorted : [{ action: '', expectedResult: '' }])
    }
  }, [loadedObject])

  // Auto-save steps with debounce
  useEffect(() => {
    if (!editingObjectId || !repoPath || !isEditingTestCase) return
    const timer = setTimeout(() => {
      api.tests.update(repoPath, editingObjectId, {
        steps: testStepsRef.current.map((s, i) => ({
          order: i + 1,
          action: s.action,
          expectedResult: s.expectedResult,
          notes: null,
        })),
      } as UpdateTestCaseDto)
    }, 800)
    return () => clearTimeout(timer)
  }, [testSteps, editingObjectId, repoPath, isEditingTestCase])

  // ── Object loading for Excel / Word views ────────────────────────────────

  const { data: rawObjects = [], isPending: objectsPending } = useSystemObjects(
    repoPath,
    effectiveType?.category,
    effectiveNodeId,
    effectiveTypeId,
  )

  const objects = useMemo(
    () => (rawObjects as (Requirement | TestCase)[]).map(o => {
      const normalized = normalizeObject(o)
      const edits = pendingEdits[normalized.id]
      if (!edits) return normalized
      return { ...normalized, ...edits }
    }),
    [rawObjects, pendingEdits]
  )

  const stepsByObjectId = useMemo((): Map<string, ExportStep[]> | undefined => {
    if (effectiveType?.category !== 'test') return undefined
    const map = new Map<string, ExportStep[]>()
    for (const obj of rawObjects as TestCase[]) {
      if (obj.id) {
        map.set(obj.id, (obj.steps ?? []).slice().sort((a, b) => a.order - b.order).map(s => ({
          order: s.order, action: s.action, expectedResult: s.expectedResult, notes: s.notes ?? '',
        })))
      }
    }
    return map
  }, [rawObjects, effectiveType?.category])

  // Payload des exports Excel/Word du cahier d'exigences ou de tests (T43) — `templated` (GH34) :
  // gabarit client choisi, on joint l'arbre complet (dossiers, étapes détaillées) que le rendu
  // Standard n'utilise pas.
  const buildDocumentExportPayload = (format: 'xlsx' | 'docx', templated: boolean) => {
    // GH389 (spec §1.10) — export Tableau depuis la Vue Excel : ce qui est affiché (filtres de
    // colonne et global avec ses options, dossiers, colonnes de lien et Vérification en texte).
    const excelShown = format === 'xlsx' && viewMode === 'excel' ? excelExportRef.current : null
    const fields = excelShown ? excelShown.fields : format === 'docx' ? shownFieldsWord : shownFieldsExcel
    // GH70 — une colonne calculée encore en cours de calcul s'exporterait vide.
    if (computed.pending && fields.some(isComputedColumnKey)) throw new Error(t('system.computed.exportPending'))
    // GH499 — depuis la Vue Document : les éléments retenus par le filtre par champ.
    const docKeep = viewMode === 'word' ? documentFilterKeep : undefined
    const shownObjects = docKeep ? displayObjects.filter(o => docKeep.has(o.id)) : displayObjects
    // GH210 — reflets exportés avec le texte affiché.
    const exportObjects = reflections
      ? shownObjects.map(o => ({
        ...o,
        designStatus: reflectionText('designStatus', reflections.byId.get(o.id)),
        validationStatus: reflectionText('validationStatus', reflections.byId.get(o.id)),
      }))
      : shownObjects
    const extra: ExtraExportColumns = new Map<string, { label: string; type?: SchemaFieldType }>([...computed.exportColumns,
      ['designStatus', { label: t('system.fieldConfig.colDesign') }], ['validationStatus', { label: t('system.fieldConfig.colValidation') }]])
    const shownRows = excelShown?.rows
    const { columns, rows } = excelShown && shownRows
      ? buildDisplayedExportRows(fields, shownRows, excelShown.text, excelShown.label, effectiveType, sectionNumbers, extra)
      : buildExportRows(fields, root, exportObjects, sectionNumbers, stepsByObjectId, effectiveType, filter, extra)
    // T171 §10 — mêmes valeurs de paramètres qu'à l'écran.
    const substitute = (values: Record<string, string>[]) => substituteExportParams(values, effectiveType, paramResolver.substitute)
    const payload = { componentLabel: effectiveNode?.label || effectiveNodeId || '', columns, rows: substitute(rows) }
    if (!templated) return payload
    // GH34 — gabarit : arbre et colonnes du gabarit inchangés ; depuis la Vue Excel, les éléments affichés.
    const keep = shownRows ? new Set(shownRows.flatMap(r => (r.kind === 'item' && r.objectId ? [r.objectId] : []))) : undefined
    const outline = buildExportOutline(fields, root, exportObjects, sectionNumbers, stepsByObjectId, filter, effectiveType, keep)
    const values = substitute(outline.map(e => e.values))
    return { ...payload, outline: outline.map((e, i) => ({ ...e, values: values[i] })) }
  }

  // ── Steps editing from Word/Excel views ──────────────────────────────────
  const stepsTimers = useRef(new Map<string, ReturnType<typeof setTimeout>>())

  const handleWordViewStepsChange = useCallback((objectId: string, steps: StepDraft[]) => {
    const existing = stepsTimers.current.get(objectId)
    if (existing) clearTimeout(existing)
    const timer = setTimeout(async () => {
      if (!repoPath) return
      try {
        await api.tests.update(repoPath, objectId, {
          steps: steps.map((s, i) => ({ order: i + 1, action: s.action, expectedResult: s.expectedResult, notes: null })),
        } as UpdateTestCaseDto)
        qc.invalidateQueries({ queryKey: ['objects', repoPath, effectiveType?.category, effectiveNodeId, effectiveTypeId] })
      } catch (err) {
        console.error('[WordView steps] update error:', err)
      }
      stepsTimers.current.delete(objectId)
    }, 800)
    stepsTimers.current.set(objectId, timer)
  }, [repoPath, qc, effectiveType?.category, effectiveNodeId, effectiveTypeId])

  // GH389 — ce qu'affiche la Vue Excel montée (export Tableau).
  const excelExportRef = useRef<ExcelExportSource | null>(null)

  // Field config
  const [showFieldConfig, setShowFieldConfig] = useState(false)
  const [visibleFieldsExcel, setVisibleFieldsExcel] = useState<string[]>(['section', 'name', 'id', 'status'])
  const [visibleFieldsWord, setVisibleFieldsWord] = useState<string[]>(['section', 'name', 'id', 'status'])
  const [, setVisibleFieldsEdit] = useState<string[]>(['section', 'name', 'id', 'status'])
  // GH229 — champs de la popup d'aperçu (onglet « Popup » du panneau ⚙️) ; défaut : aucun.
  const [visibleFieldsPopup, setVisibleFieldsPopup] = useState<string[]>([])
  // T162 — titres de dossiers affichés dans les vues Tableau / Document (par type, persisté avec les colonnes)
  const [showFoldersExcel, setShowFoldersExcel] = useState(true)
  const [showFoldersWord, setShowFoldersWord] = useState(true)
  // GH24 — dossiers repliés (Tableau / Document) et colonnes figées (Tableau), par type et
  // persistés avec les colonnes : vivaient en état local des vues, perdus à chaque démontage.
  const [collapsedFoldersExcel, setCollapsedFoldersExcel] = useState<string[]>([])
  const [collapsedFoldersWord, setCollapsedFoldersWord] = useState<string[]>([])
  // T162 — miroir synchrone de l'objet de pref complet, pour éviter qu'un enregistrement
  // n'écrase un champ voisin avec une valeur d'état périmée (closures) quand deux réglages
  // changent coup sur coup (ex. « Réinitialiser » = colonnes + titres en deux appels).

  const { data: identityLogin, isPending: identityPending } = useQuery({
    queryKey: ['project-username', repoPath],
    queryFn: () => api.auth.projectUsername(repoPath),
    enabled: !!repoPath,
    retry: false,
  })
  const username = identityLogin ?? 'local'

  // ── GH499 — filtre par champ de la Vue Document ──────────────────────────────
  // Propre au Document (pas partagé avec les filtres de colonne du Tableau), tenu ici pour survivre
  // au passage Tableau ↔ Document ; remis à zéro au changement de type et d'onglet (plus bas).
  const [documentFilters, setDocumentFilters] = useState<ColumnFilters>({})
  // Champs filtrés : une colonne calculée, la couverture ou un reflet non affichés doivent être
  // calculés quand même — en Vue Document seulement (ailleurs, ces filtres ne servent pas).
  const documentFiltersApply = viewMode === 'word'
  const documentFilterKeys = useMemo(
    () => documentFiltersApply ? Object.entries(documentFilters).filter(([, f]) => f.text.trim() !== '').map(([key]) => key) : [],
    [documentFilters, documentFiltersApply],
  )

  // ── GH70 — colonnes calculées définies par le projet ─────────────────────────
  // Exécutées si visibles dans l'onglet Tableau ou Document (les exports suivent l'un ou l'autre).
  const workspaceDirForComputed = currentProjectId ? decodeProjectId(currentProjectId) : ''
  const computed = useComputedColumns({
    workspaceDir: workspaceDirForComputed,
    category: effectiveType?.category,
    objectTypeRef: effectiveNodeId && effectiveTypeId ? `${effectiveNodeId}::${effectiveTypeId}` : undefined,
    visibleKeys: useMemo(() => [...visibleFieldsExcel, ...visibleFieldsWord, ...documentFilterKeys], [visibleFieldsExcel, visibleFieldsWord, documentFilterKeys]),
    enabled: effectiveType?.category === 'requirement' || effectiveType?.category === 'test',
    // GH126 — panneau ⚙️ ouvert : exécuter les colonnes éclatées pour lister leurs sous-colonnes.
    discover: showFieldConfig,
  })
  const computedColumnsMap = computed.columnsMap
  // Clé d'une colonne dont la requête n'existe plus / n'est plus partagée / ne s'applique plus :
  // ignorée à l'affichage, jamais réécrite dans les préférences.
  const filterComputed = computed.filterFields
  // GH137 — colonnes de lien ramenées au schéma courant (`link::` d'un type « deux sens » → ses deux
  // colonnes de sens) : affichage et panneau « Champs visibles » ; la préférence n'est réécrite qu'à
  // la prochaine modification par l'utilisateur.
  const viewTypeRef = effectiveNodeId && effectiveTypeId ? `${effectiveNodeId}::${effectiveTypeId}` : undefined
  const excelFields = useMemo(
    () => normalizeLinkColumns(visibleFieldsExcel, linkTypes, viewTypeRef, effectiveType?.category),
    [visibleFieldsExcel, linkTypes, viewTypeRef, effectiveType?.category],
  )
  const shownFieldsExcel = useMemo(() => filterComputed(excelFields), [excelFields, filterComputed])
  const shownFieldsWord = useMemo(() => filterComputed(visibleFieldsWord), [visibleFieldsWord, filterComputed])
  const mergeComputed = computed.merge
  const displayObjects = useMemo(() => mergeComputed(objects), [mergeComputed, objects])
  const { open: openComputedTarget, message: computedOpenMessage } = useOpenRowTarget(computed.projectRepoPath, workspaceDirForComputed)

  // GH105 — liens de tous les links.yaml du workspace (un objet affiche ceux dont il est la source
  // ou la cible, quel que soit le repo qui les stocke).
  const linksPending = ws.linksPending

  const { data: allRequirements = [] } = useQuery({
    queryKey: ['requirements-all', repoPath],
    queryFn: () => api.requirements.list(repoPath, {}),
    enabled: !!repoPath,
  })

  const { data: allTests = [] } = useQuery({
    queryKey: ['tests-all', repoPath],
    queryFn: () => api.tests.list(repoPath),
    enabled: !!repoPath,
  })

  const refToCategory = useMemo(() => {
    const map = new Map<string, string>()
    for (const { node } of flattenSystemNodes(nodes)) {
      for (const ot of node.objectTypes ?? []) {
        map.set(`${node.name}::${ot.name}`, ot.category)
      }
    }
    return map
  }, [nodes])

  const candidateObjects = useMemo(() => [
    ...allRequirements.map(r => ({ id: r.id, title: r.title, objectTypeRef: r.objectTypeRef, category: refToCategory.get(r.objectTypeRef) })),
    ...(allTests as TestCase[]).map(t => ({ id: t.id, title: t.title, objectTypeRef: t.objectTypeRef, category: refToCategory.get(t.objectTypeRef) })),
  ], [allRequirements, allTests, refToCategory])

  const linksByObjectId: Map<string, ObjectLink[]> = ws.linksByObjectId

  // ── Couverture de test (T138) ────────────────────────────────────────────────
  // Champ système optionnel `coverageStatus` — désactivé par défaut dans Excel/Word (coché via le
  // panneau ⚙️), toujours affiché dans Édition (cf. specs/T138-design.md, pas d'onglet "Édition"
  // dans FieldConfigModal aujourd'hui). `enabled` évite d'appeler `traceability:matrix` (qui
  // recalcule la couverture de tout le repo) tant qu'aucune des 3 vues n'en a besoin.
  const coverageNeeded = visibleFieldsExcel.includes('coverageStatus')
    || visibleFieldsWord.includes('coverageStatus')
    || documentFilterKeys.includes('coverageStatus')
    || (viewMode === 'edit' && effectiveType?.category === 'requirement')

  // GH105 — couverture calculée sur les liens et tests de tout le workspace.
  const { data: matrix, isPending: matrixPending } = useQuery({
    queryKey: ['traceability-matrix', repoPath, ws.workspaceDir],
    queryFn: () => api.traceability.matrix(repoPath, {}, ws.workspaceDir),
    enabled: !!repoPath && coverageNeeded,
  })

  // GH83 — ⚠ « Impact à vérifier » des vues Excel/Word : `objects` est normalisé (chaînes des
  // champs affichables) et ne porte pas le flag T172.
  const revalidationIds = useMemo(
    () => new Set((rawObjects as (Requirement | TestCase)[]).filter(o => o.needsRevalidation).map(o => o.id)),
    [rawObjects],
  )

  const coverageByReqId = useMemo(() => {
    const map = new Map<string, { coverageStatus: CoverageStatus; cells: MatrixCell[] }>()
    for (const row of matrix?.requirements ?? []) {
      map.set(row.requirement.id, { coverageStatus: row.coverageStatus, cells: row.cells })
    }
    return map
  }, [matrix])

  const testsById = useMemo(() => {
    const map = new Map<string, TestCase>()
    // GH105 — tests des autres repos (couverture par des liens inter-repos) : titre seul.
    for (const o of ws.objects) if (o.category === 'test') map.set(o.id, { id: o.id, title: o.title } as TestCase)
    for (const tc of allTests as TestCase[]) map.set(tc.id, tc)
    return map
  }, [allTests, ws.objects])

  // ── Link navigation callbacks (T37) — after candidateObjects + editingObjectId ──

  // GH229 — un lien suivi depuis la vue (colonnes et sections de liens, fiche Édition) passe par
  // la navigation commune des ID d'élément : page de la cible dans le mode courant (Tableau,
  // Document ou Édition), nouvel onglet sur la même page (plus la fiche /req ou /test — #236).
  const elementNav = useElementNav()
  const navigateToObject = useCallback((peerId: string, opts?: { newTab?: boolean }) => {
    elementNav?.follow(peerId, opts)
  }, [elementNav])

  // Leaving the Edit view (Escape). GH228 — no "Retour" button any more (the tab's Précédent does
  // the same); Escape goes to the previous page of the tab when it is
  // still the system view (the table / document the element was opened from, the object a link
  // was followed from — T37, GH105); otherwise the remembered Tableau / Document mode, positioned
  // on the element just edited.
  const prevHistoryEntry = activeTab.history[activeTab.historyIndex - 1]
  const backInHistory = prevHistoryEntry?.pathname === activeTab.pathname
  const handleEditBack = useCallback(() => {
    if (backInHistory) attemptHistoryNav(activeTab.historyIndex - 1)
    else showView(storedViewMode, editingObjectId)
  }, [backInHistory, attemptHistoryNav, activeTab.historyIndex, showView, storedViewMode, editingObjectId])

  // GH300 — clé de la mémoire de défilement des vues : onglet, page et mode affiché.
  // L'onglet enregistre la nouvelle URL un rendu après le routeur : tant que les deux diffèrent
  // (transition), pas de clé, donc ni restauration ni mémorisation sous la page quittée.
  const { pathname: urlPathname, searchStr: urlSearchStr } = useRouterState({ select: s => ({ pathname: s.location.pathname, searchStr: s.location.searchStr }) })
  const urlSearch = useMemo(() => Object.fromEntries(new URLSearchParams(urlSearchStr ?? '')), [urlSearchStr])
  const scrollKeyFor = useCallback(
    (mode: string) => viewScrollKey(activeTab.id, mode, urlPathname, urlSearch),
    [activeTab.id, urlPathname, urlSearch],
  )
  const scrollMemoryKey = useMemo(() => {
    const fromUrl = scrollKeyFor(viewMode)
    const fromTab = viewScrollKey(activeTab.id, viewMode, activeTab.pathname, activeTab.searchParams)
    return fromUrl === fromTab ? fromUrl : null
  }, [scrollKeyFor, viewMode, activeTab.id, activeTab.pathname, activeTab.searchParams])

  // GH230 — bascule Tableau ↔ Document : l'élément de référence est lu dans le DOM de la vue
  // courante (ligne sélectionnée du Tableau, premier élément portant un objet en haut de la vue).
  const viewAreaRef = useRef<HTMLDivElement>(null)
  const handleSwitchView = useCallback((mode: 'excel' | 'word') => {
    const scope = viewAreaRef.current
    const scroller = viewScroller(scope)
    const objectIds = new Map(treeFlatten(root).filter(n => n.objectId).map(n => [n.id, n.objectId!]))
    const firstVisible = scroller ? firstVisibleNode(scroller, id => objectIds.has(id)) : null
    // GH300 — la bascule s'ouvre sur l'élément de GH230, pas sur la position d'une visite antérieure.
    if (mode !== viewMode) forgetViewScroll(scrollKeyFor(mode))
    switchView(mode, {
      selectedNodeId: selectedRowNode(scope),
      firstVisibleObjectId: firstVisible ? objectIds.get(firstVisible)! : null,
    })
  }, [switchView, root, viewMode, scrollKeyFor])

  // GH228 — titre de l'onglet et de l'entrée d'historique (menu Précédent / Suivant) : l'élément
  // édité, sinon le composant / type affiché.
  const editedTitle = viewMode === 'edit' && objectData?.['id'] ? `${objectData['id']} — ${objectData['title'] ?? ''}` : ''
  useSetTabTitle(editedTitle || [effectiveNode?.label || effectiveNodeId, effectiveType?.label || effectiveTypeId].filter(Boolean).join(' / ') || null)

  const typeKey = effectiveNodeId && effectiveTypeId ? `${effectiveNodeId}::${effectiveTypeId}` : null

  // GH210 — reflets Design et Validation : calculés seulement si une des deux colonnes est visible.
  const reflectionsNeeded = effectiveType?.category === 'requirement' && !!typeKey
    && (viewMode === 'edit' || REFLECTION_COLUMNS.some(c => visibleFieldsExcel.includes(c) || visibleFieldsWord.includes(c) || documentFilterKeys.includes(c)))
  const { data: reflectionsList } = useQuery({
    queryKey: ['reflections', repoPath, typeKey, ws.workspaceDir],
    queryFn: () => api.reflections.list(repoPath, typeKey!, ws.workspaceDir),
    enabled: !!repoPath && reflectionsNeeded,
  })
  const reflections = useMemo((): ReflectionsData | undefined => reflectionsList && {
    repoPath: reflectionsList.repoPath,
    projectId: currentProjectId ?? '',
    byId: new Map(Object.entries(reflectionsList.requirements)),
  }, [reflectionsList, currentProjectId])

  // ── GH499 — filtre par champ de la Vue Document : champs proposés, état, éléments retenus ──
  const documentFilterFieldList = useMemo(() => {
    const systemLabels: Record<string, string> = {
      section: t('system.fieldConfig.colSection'), name: t('schema.editor.colLabel'), id: t('system.wordView.colId'),
      status: t('system.wordView.colStatus'), version: t('system.wordView.colVersion'),
      createdAt: t('system.fieldConfig.colCreatedAt'), author: t('system.fieldConfig.colAuthor'),
      coverageStatus: t('system.fieldConfig.colCoverage'),
      designStatus: t('system.fieldConfig.colDesign'), validationStatus: t('system.fieldConfig.colValidation'),
    }
    return documentFilterFields({
      typeDef: effectiveType, linkTypes, objectTypeRef: typeKey ?? undefined,
      computed: computed.available, systemLabel: key => systemLabels[key] ?? key,
    })
  }, [effectiveType, linkTypes, typeKey, computed.available, t])
  const documentFilterCandidateKeys = useMemo(() => documentFilterFieldList.map(f => f.key), [documentFilterFieldList])
  const documentColFilters = useColumnFilters(
    documentFilterCandidateKeys, undefined,
    useMemo(() => ({ value: documentFilters, onChange: setDocumentFilters }), [documentFilters]),
  )
  // Mode contrôlé : la remise à zéro (autre repo / type / onglet, GH479) revient à l'écran.
  useEffect(() => {
    setDocumentFilters(prev => (Object.keys(prev).length === 0 ? prev : {}))
  }, [repoPath, typeKey, activeTab.id])
  // GH463 — création révélée (« + Nouvel élément ») : filtres effacés, la nouvelle carte doit être
  // visible (même règle que les filtres de colonne du Tableau).
  const documentFiltersResetSeen = useRef(filtersResetSeq)
  useEffect(() => {
    if (filtersResetSeq === documentFiltersResetSeen.current) return
    documentFiltersResetSeen.current = filtersResetSeq
    setDocumentFilters(prev => (Object.keys(prev).length === 0 ? prev : {}))
  }, [filtersResetSeq])
  const documentShownKeys = useMemo(
    () => new Set<string>([...DOCUMENT_HEADER_FIELDS, ...shownFieldsWord]),
    [shownFieldsWord],
  )
  // Texte comparé : celui du filtre de colonne de la Vue Tableau (`cellDisplayText.ts`).
  const documentFilterKeep = useMemo(() => {
    const active = documentColFilters.active
    if (!documentFiltersApply || active.length === 0) return undefined
    const ctx = {
      sectionNumbers,
      linksByObjectId,
      coverageLabel: (objectId: string) => {
        const coverage = coverageByReqId.get(objectId)
        return coverage ? t(`system.coverage.status.${coverage.coverageStatus}`) : ''
      },
      reflections,
      statusLabels: effectiveType?.statuses?.length ? statusValueLabels(effectiveType.statuses) : undefined,
      enumLabelFields: enumLabelFieldsOf(effectiveType),
    }
    const byId = new Map(displayObjects.map(o => [o.id, o]))
    return fieldFilterKeep(root, byId, active, (node, obj, key) => displayCellText(node, obj, key, ctx))
  }, [documentFiltersApply, documentColFilters.active, sectionNumbers, linksByObjectId, coverageByReqId, reflections, effectiveType, displayObjects, root, t])
  // GH139 — colonnes par défaut d'une vue : défaut du schéma (`defaultVisible`), liens compris.
  const schemaDefaultFields = useCallback((view: 'excel' | 'word') =>
    defaultVisibleFields(effectiveType, { linkTypes, objectTypeRef: typeKey ?? undefined, view }), [effectiveType, linkTypes, typeKey])
  const { data: savedPrefs, isPlaceholderData: isPrefsPlaceholder, isPending: prefsPending } = useQuery({
    queryKey: ['pref-visibility', repoPath, username, typeKey],
    queryFn: async () => {
      if (!repoPath || !username || !typeKey) return null
      return api.pref.getFieldVisibility(repoPath, username, typeKey)
    },
    // Attendre l'identité : lancée avec le repli `local` puis relancée avec le vrai login, la
    // requête appliquait deux jeux de colonnes successifs (glitch à l'ouverture de la vue).
    enabled: !!repoPath && !!username && !!typeKey && !identityPending,
    // Garde les prefs du type précédent affichées pendant le fetch du nouveau type plutôt que
    // de repasser par `undefined` : sans ça, changer de type retombait un instant sur le
    // `fallback` (peu de colonnes) avant de recevoir les vraies prefs, d'où le "flash" de
    // colonnes en moins puis en plus.
    placeholderData: keepPreviousData,
  })

  // Prefs (et type) dont dérivent les colonnes visibles actuelles.
  // GH170 — appliquées pendant le rendu, pas dans un effet : un effet laissait committer (et
  // peindre) un premier rendu sans prefs appliquées, donc la zone vide de `viewReady`, à chaque
  // remontage de la vue — même avec les prefs en cache (retour sur un onglet).
  const [appliedPrefs, setAppliedPrefs] = useState<{ prefs: typeof savedPrefs; key: string | null; linkCount: number } | null>(null)
  // Tant que les prefs affichées sont celles de l'ancien type (placeholder en attendant le
  // fetch du nouveau), ne pas re-dériver les colonnes visibles — sinon on écrase l'affichage
  // courant par le fallback avant que les vraies prefs du nouveau type n'arrivent.
  // GH139 — défaut du schéma, recalculé aussi quand les types de lien arrivent.
  if (!isPrefsPlaceholder && !prefsPending && (!appliedPrefs || appliedPrefs.prefs !== savedPrefs || appliedPrefs.key !== typeKey || appliedPrefs.linkCount !== linkTypes.length)) {
    setAppliedPrefs({ prefs: savedPrefs, key: typeKey, linkCount: linkTypes.length })
    const excel = savedPrefs?.excel ?? schemaDefaultFields('excel')
    const word = savedPrefs?.word ?? schemaDefaultFields('word')
    const edit = savedPrefs?.edit ?? schemaDefaultFields('word')
    // T162 — absent d'une pref écrite avant ce ticket ⇒ titres affichés (défaut)
    const showFoldersExcelNext = savedPrefs?.showFoldersExcel ?? true
    const showFoldersWordNext = savedPrefs?.showFoldersWord ?? true
    setVisibleFieldsExcel(excel)
    setVisibleFieldsWord(word)
    setVisibleFieldsEdit(edit)
    setVisibleFieldsPopup(savedPrefs?.popup ?? [])
    setShowFoldersExcel(showFoldersExcelNext)
    setShowFoldersWord(showFoldersWordNext)
    const collapsedFoldersExcelNext = savedPrefs?.collapsedFoldersExcel ?? []
    const collapsedFoldersWordNext = savedPrefs?.collapsedFoldersWord ?? []
    setCollapsedFoldersExcel(collapsedFoldersExcelNext)
    setCollapsedFoldersWord(collapsedFoldersWordNext)
  }

  const autoSaveMutation = useMutation({
    // GH163 — `comment` : commentaire de modification d'un changement de statut (formulaire).
    mutationFn: async ({ objectId, field, value, comment }: { objectId: string; field: string; value: string; comment?: string }) => {
      const cat = effectiveType?.category
      if (!cat || !repoPath || !objectId) return
      if (field === 'status') {
        // GH243 — changer le statut rouvre un élément approuvé (version + 1 côté main), partout.
        // GH206 — `workspaceDir` : la couverture d'une contrainte de transition se lit sur tout le workspace.
        const result = cat === 'requirement' ? await api.requirements.transition(repoPath, objectId, { toStatus: value, comment }, ws.workspaceDir)
          : cat === 'test' ? await api.tests.update(repoPath, objectId, { status: value, modificationComment: comment } as UpdateTestCaseDto, ws.workspaceDir)
            : cat === 'issue' ? await api.issues.update(repoPath, objectId, { status: value, modificationComment: comment }, ws.workspaceDir)
              : undefined
        notifyTransitionResult(result, objectId)
        return result
      }
      if (SYSTEM_FIELDS_SET.has(field)) return
      const dto = field === 'title'
        ? { title: value }
        : { fields: { [field]: value } }
      if (cat === 'requirement') return api.requirements.update(repoPath, objectId, dto)
      if (cat === 'test') return api.tests.update(repoPath, objectId, dto as UpdateTestCaseDto)
      if (cat === 'issue') return api.issues.update(repoPath, objectId, dto)
    },
    onSuccess: async (_, variables) => {
      // Awaited (not fire-and-forget): `invalidateQueries` resolves once its refetch lands.
      // clearPendingEditsFor must not run before that — otherwise `objects` briefly falls
      // back to the pre-save `rawObjects` snapshot still sitting in the query cache (no
      // pendingEdits override left to mask it), and RichTextField's external-resync effect
      // sees that stale rollback as a genuine value change: it replaces the live document
      // with it, which for a richtext field just edited (e.g. a new empty list line) means
      // the just-typed trailing content visibly vanishes and the caret jumps.
      await Promise.all([
        qc.invalidateQueries({ queryKey: ['objects', repoPath, effectiveType?.category, effectiveNodeId, effectiveTypeId] }),
        qc.invalidateQueries({ queryKey: ['object', repoPath, effectiveType?.category, variables.objectId] }),
      ])
      if (variables.field === 'title') invalidateCandidateObjects()
      if (variables.field === 'status') invalidateImpactedObjects()
      clearPendingEditsFor(variables.objectId, variables.field, variables.value)
      void qc.invalidateQueries({ queryKey: transitionPreviewKey(repoPath) })
    },
    onError: (err, variables) => {
      // GH206 — transition refusée : motifs notifiés, saisie optimiste annulée (retour au statut réel).
      if (notifyTransitionError(err, variables.objectId)) {
        clearPendingEditsFor(variables.objectId, variables.field, variables.value)
        void qc.invalidateQueries({ queryKey: transitionPreviewKey(repoPath) })
        return
      }
      console.error('[EditView] Erreur sauvegarde champ:', err)
    },
  })

  // Debounced per objectId+field — mirrors handleWordViewStepsChange/stepsTimers below.
  // Saving on every keystroke (as this used to) let an older save's response land after
  // a newer keystroke; its onSuccess unconditionally cleared the optimistic pendingEdit
  // and the refetched (stale, pre-latest-keystroke) value flowed back into RichTextField,
  // whose external-resync effect then reset the live editor — wiping whatever had just
  // been typed (most visibly, a space between two words, since it's the fastest keystroke).
  // GH342 — `run` gardé avec la minuterie : la fermeture de la fenêtre lance tout de suite les
  // enregistrements en attente (pendingEdits).
  const inlineEditTimers = useRef(new Map<string, { timer: ReturnType<typeof setTimeout>; run: () => void }>())

  const handleAutoInlineEdit = useCallback((objectId: string, field: string, value: string) => {
    handleInlineEdit(objectId, field, value)
    if (!objectId) return
    const key = `${objectId}:${field}`
    const existing = inlineEditTimers.current.get(key)
    if (existing) clearTimeout(existing.timer)
    const run = () => {
      inlineEditTimers.current.delete(key)
      autoSaveMutation.mutate({ objectId, field, value })
    }
    inlineEditTimers.current.set(key, { timer: setTimeout(run, 800), run })
  }, [handleInlineEdit, autoSaveMutation])

  useEffect(() => registerEditFlusher(() => {
    for (const { timer, run } of [...inlineEditTimers.current.values()]) {
      clearTimeout(timer)
      run()
    }
  }), [])

  const handleRenameNode = useCallback((nodeId: string, name: string) => {
    if (!repoPath || !effectiveNodeId || !effectiveTypeId) return
    const newRoot = renameNodeInTree(root, nodeId, name)
    setRoot(newRoot)
    api.tree.save(repoPath, { nodeId: effectiveNodeId, typeId: effectiveTypeId, root: newRoot })
      .then(() => qc.invalidateQueries({ queryKey: ['tree', repoPath, effectiveNodeId, effectiveTypeId] }))
      .catch(err => console.error('[RenameNode] Erreur save tree:', err))

    // T136 — le "Nom" affiché partout dans la Vue Système (arbre, colonne Label, en-tête
    // Word/Édition) EST le nom du nœud d'arbre, mais c'est le champ `title` de l'objet
    // (jamais mis à jour par ce renommage tant que ceci n'existait pas) qui alimente la
    // liste de candidats du sélecteur de lien (LinkCombobox) : sans cette synchro, le titre
    // d'un objet renommé restait figé (ex: sur "Sans titre") dans ce sélecteur pour toujours.
    const cat = effectiveType?.category
    const node = treeFindNode(root, nodeId)
    const objectId = node?.kind === 'item' ? node.objectId : undefined
    if (objectId && cat === 'requirement') {
      api.requirements.update(repoPath, objectId, { title: name })
        .then(() => invalidateCandidateObjects())
        .catch(err => console.error('[RenameNode] Erreur sync titre requirement:', err))
    } else if (objectId && cat === 'test') {
      api.tests.update(repoPath, objectId, { title: name } as UpdateTestCaseDto)
        .then(() => invalidateCandidateObjects())
        .catch(err => console.error('[RenameNode] Erreur sync titre test:', err))
    } else if (objectId && cat === 'issue') {
      api.issues.update(repoPath, objectId, { title: name })
        .then(() => invalidateCandidateObjects())
        .catch(err => console.error('[RenameNode] Erreur sync titre issue:', err))
    }
  }, [repoPath, effectiveNodeId, effectiveTypeId, effectiveType?.category, root, setRoot, qc, invalidateCandidateObjects])

  const handleRootChangeDnd = useCallback((newRoot: TypeTreeNode[]) => {
    if (!repoPath || !effectiveNodeId || !effectiveTypeId) return
    setRoot(newRoot)
    api.tree.save(repoPath, { nodeId: effectiveNodeId, typeId: effectiveTypeId, root: newRoot })
      .then(() => qc.invalidateQueries({ queryKey: ['tree', repoPath, effectiveNodeId, effectiveTypeId] }))
      .catch(err => console.error('[DndRow] Erreur save tree:', err))
  }, [repoPath, effectiveNodeId, effectiveTypeId, setRoot, qc])

  const handleEditBlurField = useCallback(async (field: string, value: string, comment?: string) => {
    if (field === 'name' && editingNodeId && value.trim()) {
      handleRenameNode(editingNodeId, value.trim())
      return
    }
    if (editingObjectId) {
      autoSaveMutation.mutate({ objectId: editingObjectId, field, value, comment })
    } else if (field === 'title' && value.trim() && editingNodeId && effectiveType && repoPath) {
      const objectTypeRef = `${effectiveNodeId}::${effectiveTypeId}`
      setIsCreating(true)
      try {
        let createdId: string
        if (effectiveType.category === 'requirement') {
          const req = await api.requirements.create(repoPath, { objectTypeRef, title: value.trim(), fields: {} })
          createdId = req.id
        } else if (effectiveType.category === 'test') {
          const tc = await api.tests.create(repoPath, { objectTypeRef, title: value.trim(), steps: [], fields: {} })
          createdId = tc.id
        } else if (effectiveType.category === 'issue') {
          createdId = (await api.issues.create(repoPath, { objectTypeRef, title: value.trim(), fields: {} })).id
        } else {
          return
        }
        const updatedRoot = updateNodeObjectId(root, editingNodeId, createdId)
        setRoot(updatedRoot)
        await api.tree.save(repoPath, { nodeId: effectiveNodeId, typeId: effectiveTypeId, root: updatedRoot })
        qc.invalidateQueries({ queryKey: ['tree', repoPath, effectiveNodeId, effectiveTypeId] })
        qc.invalidateQueries({ queryKey: ['objects', repoPath, effectiveType.category, effectiveNodeId, effectiveTypeId] })
        invalidateCandidateObjects()
      } catch (err) {
        console.error('Erreur création objet:', err)
      } finally {
        setIsCreating(false)
      }
    }
  }, [editingObjectId, editingNodeId, effectiveType, effectiveNodeId, effectiveTypeId, repoPath, autoSaveMutation, root, setRoot, qc, handleRenameNode, invalidateCandidateObjects])

  // Appelé par EditView au moment de la navigation (onBack) — sauvegarde tous les champs modifiés en une seule requête
  // Si editingObjectId est null (nouveau nœud sans objet), crée l'objet avec les valeurs remplies
  //
  // T159 — `target` (optionnel) : cible explicitement un objet + sa baseline serveur, au lieu
  // de l'objet couramment édité. Utilisé par EditView quand il faut persister l'objet SORTANT
  // après un changement d'`editingNodeId` à EditView monté (double-clic dans l'arbre, nav vers
  // un objet lié) — à ce moment `editingObjectId`/`objectData` désignent déjà le nouvel objet.
  // Aussi utilisé par l'autosave debouncé du richtext. Une seule requête `update` par appel,
  // jamais deux writes concurrents sur le même fichier (read-modify-write non sérialisé côté
  // main). Pas de création d'objet quand `target` est fourni.
  const handleFlushEditValues = useCallback(async (
    localValues: Record<string, string>,
    target?: { objectId: string; category: string; baseline: Record<string, string> },
  ): Promise<boolean> => {
    // `|| ` not `??` — an empty-string category from EditView must still fall back.
    const cat = target?.category || effectiveType?.category
    if (!cat || !repoPath) return true
    const objectId = target?.objectId ?? editingObjectId
    if (!target && !editingNodeId) return true

    if (objectId) {
      // Objet existant — sauvegarder les champs modifiés
      const baseline = target?.baseline ?? objectData ?? {}
      const changedFields: Record<string, string> = {}
      let newTitle: string | undefined
      for (const [field, value] of Object.entries(localValues)) {
        if (field === 'section' || field === 'name') continue
        if (SYSTEM_FIELDS_SET.has(field)) continue
        if (field === 'status') continue
        const serverValue = baseline[field] ?? ''
        if (value === serverValue) continue
        if (field === 'title') { newTitle = value.trim() || undefined }
        else { changedFields[field] = value }
      }
      if (!newTitle && Object.keys(changedFields).length === 0) return true
      const dto = {
        ...(newTitle ? { title: newTitle } : {}),
        ...(Object.keys(changedFields).length > 0 ? { fields: changedFields } : {}),
      }
      // Retourne false si l'écriture a échoué → EditView ré-arme son flag `dirty` et
      // retentera (prochaine frappe / switch / démontage) au lieu de perdre l'édition.
      try {
        if (cat === 'requirement') {
          await api.requirements.update(repoPath, objectId, dto)
        } else if (cat === 'test') {
          await api.tests.update(repoPath, objectId, dto as UpdateTestCaseDto)
        } else if (cat === 'issue') {
          await api.issues.update(repoPath, objectId, dto)
        } else {
          return true
        }
      } catch (err) {
        console.error('[FlushEdit] Erreur update:', err)
        return false
      }
      qc.invalidateQueries({ queryKey: ['objects', repoPath, cat, effectiveNodeId, effectiveTypeId] })
      qc.invalidateQueries({ queryKey: ['object', repoPath, cat, objectId] })
      if (newTitle) invalidateCandidateObjects()
      return true
    } else if (!target && editingNodeId) {
      // Nouvel objet — créer avec les valeurs remplies
      const title = localValues['title']?.trim() || editingTreeNode?.name?.trim() || t('system.systemView.untitled')
      const customFields: Record<string, string> = {}
      for (const [field, value] of Object.entries(localValues)) {
        if (field === 'section' || field === 'name' || SYSTEM_FIELDS_SET.has(field) || field === 'status' || field === 'title') continue
        if (value !== '') customFields[field] = value
      }
      // Ne créer que si au moins un champ est rempli (hors titre issu du nom du nœud)
      if (Object.keys(customFields).length === 0 && !localValues['title']?.trim()) return true

      const objectTypeRef = `${effectiveNodeId}::${effectiveTypeId}`
      const afterCreate = (newId: string) => {
        const updatedRoot = updateNodeObjectId(root, editingNodeId, newId)
        setRoot(updatedRoot)
        api.tree.save(repoPath, { nodeId: effectiveNodeId, typeId: effectiveTypeId, root: updatedRoot })
          .then(() => {
            qc.invalidateQueries({ queryKey: ['tree', repoPath, effectiveNodeId, effectiveTypeId] })
            qc.invalidateQueries({ queryKey: ['objects', repoPath, cat, effectiveNodeId, effectiveTypeId] })
            invalidateCandidateObjects()
          })
          .catch(err => console.error('[FlushEdit] Erreur save tree après création:', err))
      }
      if (cat === 'requirement') {
        api.requirements.create(repoPath, { objectTypeRef, title, fields: customFields })
          .then(req => afterCreate(req.id))
          .catch(err => console.error('[FlushEdit] Erreur création requirement:', err))
      } else if (cat === 'test') {
        api.tests.create(repoPath, { objectTypeRef, title, steps: [], fields: customFields })
          .then(tc => afterCreate(tc.id))
          .catch(err => console.error('[FlushEdit] Erreur création test:', err))
      } else if (cat === 'issue') {
        api.issues.create(repoPath, { objectTypeRef, title, fields: customFields })
          .then(i => afterCreate(i.id))
          .catch(err => console.error('[FlushEdit] Erreur création issue:', err))
      }
    }
    return true
  }, [editingObjectId, editingNodeId, editingTreeNode, effectiveType, repoPath, objectData, effectiveNodeId, effectiveTypeId, qc, root, setRoot, invalidateCandidateObjects, t])

  // GH389 — écriture des préférences du type par la brique commune (`useGridPrefs`) : écriture
  // partielle, appliquée d'abord à l'entrée en cache (partagée avec le sélecteur de tests GH176) puis
  // relue — sans quoi un aller-retour de vue rejouerait l'ancienne valeur. Largeurs (GH288) et colonnes
  // figées (T151) de la vue Tableau sont lues dans cette entrée (clés `colWidthsExcel`,
  // `freezeColCountExcel`).
  const typeGridPrefs = useGridPrefs(useMemo(() => ({ repoPath, prefKey: typeKey ?? '', view: 'excel', defaults: NO_COLUMNS }), [repoPath, typeKey]))
  const { patch: savePrefsAsync, widths: colWidthsExcel, freezeCount: freezeColCountExcel } = typeGridPrefs

  // T162 — un seul objet de pref porte les colonnes des 3 vues + les booléens « titres de
  // dossiers ». GH176 — chaque handler n'envoie que sa clé : le main fusionne dans l'entrée
  // (plus besoin de renvoyer l'objet complet, qui effaçait les clés écrites ailleurs).
  const persistPrefs = useCallback((override: FieldVisibilityPatch) => {
    void savePrefsAsync(override)
  }, [savePrefsAsync])

  const handleChangeExcel = useCallback((fields: string[]) => {
    setVisibleFieldsExcel(fields)
    persistPrefs({ excel: fields })
  }, [persistPrefs])

  const handleChangeWord = useCallback((fields: string[]) => {
    setVisibleFieldsWord(fields)
    persistPrefs({ word: fields })
  }, [persistPrefs])

  const handleChangePopup = useCallback((fields: string[]) => {
    setVisibleFieldsPopup(fields)
    persistPrefs({ popup: fields })
  }, [persistPrefs])

  const handleChangeShowFoldersExcel = useCallback((show: boolean) => {
    setShowFoldersExcel(show)
    persistPrefs({ showFoldersExcel: show })
  }, [persistPrefs])

  const handleChangeShowFoldersWord = useCallback((show: boolean) => {
    setShowFoldersWord(show)
    persistPrefs({ showFoldersWord: show })
  }, [persistPrefs])

  // GH139 — « Réinitialiser » retire le choix personnel de la vue (au lieu d'écrire un défaut codé
  // en dur) : la vue retombe sur le défaut du schéma, et le suivra s'il évolue.
  const handleResetView = useCallback((tab: ConfigTab) => {
    if (tab === 'popup') {
      // GH229 — popup : aucun champ par défaut.
      setVisibleFieldsPopup([])
      persistPrefs({ popup: null })
    } else if (tab === 'excel') {
      setVisibleFieldsExcel(schemaDefaultFields('excel'))
      setShowFoldersExcel(true)
      persistPrefs({ excel: null, showFoldersExcel: null })
    } else {
      setVisibleFieldsWord(schemaDefaultFields('word'))
      setShowFoldersWord(true)
      persistPrefs({ word: null, showFoldersWord: null })
    }
  }, [persistPrefs, schemaDefaultFields])

  const handleCollapsedFoldersExcelChange = useCallback((ids: string[]) => {
    setCollapsedFoldersExcel(ids)
    persistPrefs({ collapsedFoldersExcel: ids })
  }, [persistPrefs])

  const handleCollapsedFoldersWordChange = useCallback((ids: string[]) => {
    setCollapsedFoldersWord(ids)
    persistPrefs({ collapsedFoldersWord: ids })
  }, [persistPrefs])

  const { setFreezeCount: handleFreezeColCountExcelChange } = typeGridPrefs
  // GH288 — hors des vues enregistrées (GH203) : redimensionner ne marque pas la vue « modifiée ».
  const { setWidths: handleColWidthsExcelChange } = typeGridPrefs

  // GH203 — vues enregistrées : la mise en page courante, copiée depuis ou vers une vue.
  const currentLayout = useMemo<ViewLayout>(() => ({
    excel: visibleFieldsExcel, word: visibleFieldsWord, popup: visibleFieldsPopup,
    showFoldersExcel, showFoldersWord, freezeColCountExcel,
  }), [visibleFieldsExcel, visibleFieldsWord, visibleFieldsPopup, showFoldersExcel, showFoldersWord, freezeColCountExcel])
  const resolveSavedLayout = useCallback((settings: Record<string, unknown>) =>
    resolveLayout(settings, { excel: schemaDefaultFields('excel'), word: schemaDefaultFields('word') }), [schemaDefaultFields])
  const applySavedSettings = useCallback((settings: Record<string, unknown>, activeView: SavedViewRef | null) => {
    const layout = resolveSavedLayout(settings)
    setVisibleFieldsExcel(layout.excel)
    setVisibleFieldsWord(layout.word)
    setVisibleFieldsPopup(layout.popup)
    setShowFoldersExcel(layout.showFoldersExcel)
    setShowFoldersWord(layout.showFoldersWord)
    // Colonnes figées : lues dans l'entrée en cache, mise à jour par l'écriture ci-dessous.
    persistPrefs({ ...layoutPatch(settings), activeView })
  }, [resolveSavedLayout, persistPrefs])
  const isSavedViewModified = useCallback((settings: Record<string, unknown>) =>
    !sameLayout(currentLayout, resolveSavedLayout(settings)), [currentLayout, resolveSavedLayout])
  const handleActiveViewChange = useCallback(async (activeView: SavedViewRef | null) => {
    await savePrefsAsync({ activeView })
  }, [savePrefsAsync])

  // Vues Tableau / Document affichées seulement quand tout ce qui détermine leur rendu est là :
  // colonnes visibles du type (prefs), arbre du type, objets, liens et couverture s'ils sont
  // affichés. Sans ça, la vue se peignait 3 à 4 fois à l'ouverture (colonnes par défaut et
  // cellules vides, puis données, puis vraies colonnes) — autant de glitches, et autant de
  // rendus complets du tableau qui retardaient l'affichage final.
  const shownFields = viewMode === 'word' ? visibleFieldsWord : visibleFieldsExcel
  const viewReady = appliedPrefs?.key === typeKey
    && rootKey === `${effectiveNodeId}|${effectiveTypeId}`
    && !objectsPending
    && !(linksPending && shownFields.some(isLinkColumn))
    && !(matrixPending && shownFields.includes('coverageStatus'))

  // GH170 — callbacks des vues Tableau / Document à identité stable : recréés à chaque rendu, ils
  // re-rendaient toutes les cellules (mémoïsées) à chaque re-rendu de la vue, refetch compris.
  const stableOpenComputedTarget = useStableCallback(openComputedTarget)
  const stableLinkChange = useStableCallback(ws.invalidate)
  const stableInlineEdit = useStableCallback(handleAutoInlineEdit)
  const stableRenameNode = useStableCallback(handleRenameNode)
  const stableRootChangeDnd = useStableCallback(handleRootChangeDnd)
  const stableChangeExcel = useStableCallback(handleChangeExcel)
  const stableStepsChange = useStableCallback(handleWordViewStepsChange)
  const stableEditOpen = useStableCallback((nodeId: string) => {
    setEditingNodeId(nodeId)
  })
  const stableNavigateToObject = useStableCallback(navigateToObject)
  const stableCreateItemObject = useStableCallback(createItemObject)
  const stableCollapsedFoldersExcelChange = useStableCallback(handleCollapsedFoldersExcelChange)
  const stableCollapsedFoldersWordChange = useStableCallback(handleCollapsedFoldersWordChange)
  const stableFreezeColCountExcelChange = useStableCallback(handleFreezeColCountExcelChange)
  const stableColWidthsExcelChange = useStableCallback(handleColWidthsExcelChange)

  // ── Empty / loading states ────────────────────────────────────────────────

  // GH206 — pré-contrôle des menus de statut des vues Tableau, Document et Édition.
  const transitionScope = useMemo(
    () => ({ repoPath, category: effectiveType?.category, workspaceDir: ws.workspaceDir }),
    [repoPath, effectiveType?.category, ws.workspaceDir],
  )

  if (schemaLoading) {
    return (
      <div className="flex-1 flex items-center justify-center text-ink-3 text-sm">
        Chargement…
      </div>
    )
  }

  if (nodes.length === 0 || !effectiveNode) {
    return (
      <div className="flex-1 flex items-center justify-center text-ink-3 text-sm">
        {t('sidebar.system.noComponentConfiguredBody')} {t('sidebar.system.goToDataModel')}
      </div>
    )
  }

  if (objectTypes.length === 0) {
    return (
      <div className="flex-1 flex items-center justify-center text-ink-3 text-sm">
        {t('sidebar.system.noElementConfigured')}
      </div>
    )
  }

  if (!effectiveType) {
    return (
      <NoTypeForCategory category={category} repoPath={repoPath} projectId={currentProjectId ?? ''} className="flex-1 text-sm" />
    )
  }

  // ── Compact toolbar ───────────────────────────────────────────────────────

  const titleLabel = [
    effectiveNode.label || effectiveNodeId,
    effectiveType ? (effectiveType.label || effectiveTypeId) : '',
  ]
    .filter(Boolean)
    .join(' / ')

  return (
    <WorkspaceLinksProvider value={ws}>
    <TransitionScopeContext.Provider value={transitionScope}>
    <ParamRefProvider repoPath={repoPath} workspaceDir={currentProjectId ? decodeProjectId(currentProjectId) : ''} projectId={currentProjectId ?? ''}>
    <RichTextProvider>
    <div className="flex flex-col h-full overflow-hidden">
      <ViewHeader
        currentProjectId={currentProjectId}
        title={
          viewMode === 'edit' && objectData?.['id'] ? (
            <>
              {titleLabel}
              <span className="ml-2 text-xs font-mono text-ink-3 font-normal">{objectData['id']}</span>
            </>
          ) : titleLabel
        }
        actions={
          <>
            {/* Richtext toolbar — apparaît contextuellement quand un champ richtext est actif */}
            <RichTextToolbar repoPath={repoPath} />

            {/* Undo / Redo */}
            <button
              type="button"
              onClick={undo}
              disabled={!canUndo}
              title={t('system.systemView.undo')}
              className="text-xs text-ink-3 hover:text-ink disabled:opacity-30 px-1"
            >
              ↩
            </button>
            <button
              type="button"
              onClick={redo}
              disabled={!canRedo}
              title={t('system.systemView.redo')}
              className="text-xs text-ink-3 hover:text-ink disabled:opacity-30 px-1"
            >
              ↪
            </button>

            {/* Export (T43) — cahier d'exigences (sprint 1) et cahier de test (sprint 2), hors
                édition d'un élément unique. Campagnes : cf. campaign.$campaignId.tsx (sprint 2). */}
            {effectiveType?.category === 'requirement' && viewMode !== 'edit' && effectiveNodeId && effectiveTypeId && (
              <ExportButton
                kind="requirements"
                formats={['xlsx', 'docx', 'pdf']}
                repoPath={repoPath}
                getSuggestedBaseName={async () => {
                  const headSha = await api.git.headSha(repoPath)
                  return requirementsExportBaseName(effectiveNode?.label || effectiveNodeId, headSha)
                }}
                getPayload={(format, { templated }) => buildDocumentExportPayload(format, templated)}
                getPrintParams={() => ({
                  repoPath,
                  username,
                  filter,
                  objectTypeRef: `${effectiveNodeId}::${effectiveTypeId}`,
                  componentLabel: effectiveNode?.label || effectiveNodeId,
                  workspaceDir: currentProjectId ? decodeProjectId(currentProjectId) : '',
                })}
              />
            )}
            {effectiveType?.category === 'test' && viewMode !== 'edit' && effectiveNodeId && effectiveTypeId && (
              <ExportButton
                kind="tests"
                formats={['xlsx', 'docx', 'pdf']}
                repoPath={repoPath}
                getSuggestedBaseName={async () => {
                  const headSha = await api.git.headSha(repoPath)
                  return testsExportBaseName(effectiveNode?.label || effectiveNodeId, headSha)
                }}
                getPayload={(format, { templated }) => buildDocumentExportPayload(format, templated)}
                getPrintParams={() => ({
                  repoPath,
                  username,
                  filter,
                  objectTypeRef: `${effectiveNodeId}::${effectiveTypeId}`,
                  componentLabel: effectiveNode?.label || effectiveNodeId,
                  workspaceDir: currentProjectId ? decodeProjectId(currentProjectId) : '',
                })}
              />
            )}

            {/* Field config — hidden for campaign types */}
            {effectiveType?.category !== 'campaign' && (
              <button
                type="button"
                onClick={() => setShowFieldConfig(v => !v)}
                title={t('system.fieldConfig.configureColumns')}
                className="text-ink-3 hover:text-ink p-1 rounded hover:bg-hover"
              >
                <Eye size={14} />
              </button>
            )}

            {/* GH499 — filtre par champ, Vue Document */}
            {effectiveType?.category !== 'campaign' && viewMode === 'word' && (
              <DocumentFieldFilterButton
                fields={documentFilterFieldList}
                shownKeys={documentShownKeys}
                filters={documentColFilters.filters}
                activeCount={documentColFilters.active.length}
                onSet={documentColFilters.setFilter}
                onRemove={documentColFilters.remove}
                onClear={documentColFilters.clear}
              />
            )}

            {/* GH203 — vues enregistrées du ⚙️ */}
            {effectiveType?.category !== 'campaign' && viewMode !== 'edit' && repoPath && username && typeKey && (
              <SavedViewsMenu
                repoPath={repoPath}
                username={username}
                typeKey={typeKey}
                workspaceDir={currentProjectId ? decodeProjectId(currentProjectId) : undefined}
                settings={currentLayout as unknown as Record<string, unknown>}
                active={isPrefsPlaceholder ? null : savedPrefs?.activeView ?? null}
                isModified={isSavedViewModified}
                onApply={view => applySavedSettings(view.settings, view.ref)}
                onActiveChange={handleActiveViewChange}
                onDefaults={() => applySavedSettings({}, null)}
              />
            )}

            {/* Hauteur max des lignes — vue tableau uniquement */}
            {effectiveType?.category !== 'campaign' && viewMode === 'excel' && (
              <RowMaxHeightButton value={excelRowMaxLines} onChange={changeExcelRowMaxLines} />
            )}

            {/* GH478 — tout déplier / tout replier ; GH501 — à la même place en Tableau et en Document,
                chaque vue gardant son propre état. Rien en liste plate (titres masqués, T162). */}
            {effectiveType?.category !== 'campaign' && viewMode === 'excel' && viewReady && showFoldersExcel && (
              <FoldAllButton root={root} collapsed={collapsedFoldersExcel} onChange={stableCollapsedFoldersExcelChange} />
            )}
            {effectiveType?.category !== 'campaign' && viewMode === 'word' && viewReady && showFoldersWord && (
              <FoldAllButton root={root} collapsed={collapsedFoldersWord} onChange={stableCollapsedFoldersWordChange} />
            )}

            {/* View mode selector — hidden for campaign types */}
            {effectiveType?.category !== 'campaign' && (
              <div className="flex border border-edge rounded overflow-hidden">
                {(
                  [
                    { mode: 'excel' as const, icon: <Grid3x3 size={13} />, title: t('system.systemView.tableView') },
                    { mode: 'word' as const, icon: <FileText size={13} />, title: t('system.systemView.documentView') },
                  ] as const
                ).map(({ mode, icon, title }) => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => handleSwitchView(mode)}
                    title={title}
                    className={[
                      'flex items-center justify-center w-7 h-6 transition-colors',
                      viewMode === mode
                        ? 'bg-ink text-prim-fg'
                        : 'text-ink-3 hover:text-ink hover:bg-hover',
                    ].join(' ')}
                  >
                    {icon}
                  </button>
                ))}
              </div>
            )}
          </>
        }
      />

      {computedOpenMessage && (
        <p className="px-4 py-1 text-xs text-status-warning" data-testid="computed-open-message">{computedOpenMessage}</p>
      )}

      {/* ── Field config popover ── */}
      {showFieldConfig && (
        <FieldConfigModal
          typeDef={effectiveType}
          objectTypeRef={effectiveNodeId && effectiveTypeId ? `${effectiveNodeId}::${effectiveTypeId}` : undefined}
          linkTypes={linkTypes}
          activeTab={viewMode === 'word' ? 'word' : 'excel'}
          visibleFieldsExcel={excelFields}
          visibleFieldsWord={visibleFieldsWord}
          onChangeExcel={handleChangeExcel}
          onChangeWord={handleChangeWord}
          showFoldersExcel={showFoldersExcel}
          showFoldersWord={showFoldersWord}
          onChangeShowFoldersExcel={handleChangeShowFoldersExcel}
          onChangeShowFoldersWord={handleChangeShowFoldersWord}
          tabs={effectiveType.category === 'campaign' ? ['excel', 'word'] : ['excel', 'word', 'popup']}
          visibleFieldsPopup={visibleFieldsPopup}
          onChangePopup={handleChangePopup}
          onClose={() => setShowFieldConfig(false)}
          onReset={handleResetView}
          computedColumns={computed.available}
          computedPanel={computed.panel}
        />
      )}

      {/* ── Document view ── */}
      <div ref={viewAreaRef} className="flex-1 overflow-hidden flex flex-col">
        {effectiveType?.category === 'campaign' && (
          <CampaignListView
            repoPath={repoPath}
            component={effectiveNodeId || undefined}
            level={effectiveTypeId || undefined}
          />
        )}
        {effectiveType?.category !== 'campaign' && viewMode !== 'edit' && !viewReady && <ViewLoading />}
        {effectiveType?.category !== 'campaign' && viewMode === 'excel' && viewReady && (
          <ExcelView
            key={typeKey ?? ''}
            root={root}
            typeDef={effectiveType}
            objects={displayObjects}
            visibleFields={shownFieldsExcel}
            computedColumns={computedColumnsMap}
            onOpenComputedTarget={stableOpenComputedTarget}
            foldersHidden={!showFoldersExcel}
            sectionNumbers={sectionNumbers}
            linkTypes={linkTypes}
            linksByObjectId={linksByObjectId}
            coverageByReqId={coverageByReqId}
            reflections={reflections}
            revalidationIds={revalidationIds}
            testsById={testsById}
            repoPath={repoPath}
            candidateObjects={candidateObjects}
            onLinkChange={stableLinkChange}
            onInlineEdit={readOnly ? undefined : stableInlineEdit}
            onRenameNode={readOnly ? undefined : stableRenameNode}
            onRootChange={readOnly ? undefined : stableRootChangeDnd}
            onObsoleteObjects={obsoleteObjects}
            onColumnsReorder={stableChangeExcel}
            generateId={generateId}
            stepsByObjectId={stepsByObjectId}
            onStepsChange={readOnly ? undefined : stableStepsChange}
            onEditOpen={stableEditOpen}
            onNavigateToObject={stableNavigateToObject}
            filter={filter}
            filterOptions={filterOptions}
            onItemNodeAdded={readOnly ? undefined : stableCreateItemObject}
            gotoNodeId={gotoNodeId}
            gotoSeq={gotoSeq}
            filtersResetSeq={filtersResetSeq}
            anchorNodeId={anchorNodeId}
            scrollMemoryKey={scrollMemoryKey}
            rowMaxLines={excelRowMaxLines >= ROW_MAX_LINES_ALL ? Infinity : excelRowMaxLines}
            collapsedFolders={collapsedFoldersExcel}
            onCollapsedFoldersChange={stableCollapsedFoldersExcelChange}
            freezeColCount={freezeColCountExcel}
            onFreezeColCountChange={stableFreezeColCountExcelChange}
            colWidths={colWidthsExcel}
            onColWidthsChange={stableColWidthsExcelChange}
            exportRef={excelExportRef}
          />
        )}
        {effectiveType?.category !== 'campaign' && viewMode === 'word' && viewReady && (
          <WordView
            key={typeKey ?? ''}
            root={root}
            typeDef={effectiveType}
            objects={displayObjects}
            visibleFields={shownFieldsWord}
            computedColumns={computedColumnsMap}
            onOpenComputedTarget={stableOpenComputedTarget}
            foldersHidden={!showFoldersWord}
            sectionNumbers={sectionNumbers}
            linkTypes={linkTypes}
            linksByObjectId={linksByObjectId}
            coverageByReqId={coverageByReqId}
            reflections={reflections}
            revalidationIds={revalidationIds}
            testsById={testsById}
            repoPath={repoPath}
            candidateObjects={candidateObjects}
            onLinkChange={stableLinkChange}
            onInlineEdit={readOnly ? undefined : stableInlineEdit}
            onRenameNode={readOnly ? undefined : stableRenameNode}
            stepsByObjectId={stepsByObjectId}
            onStepsChange={readOnly ? undefined : stableStepsChange}
            onEditOpen={stableEditOpen}
            onNavigateToObject={stableNavigateToObject}
            filter={filter}
            filterOptions={filterOptions}
            keepIds={documentFilterKeep}
            gotoNodeId={gotoNodeId}
            gotoSeq={gotoSeq}
            anchorNodeId={anchorNodeId}
            scrollMemoryKey={scrollMemoryKey}
            collapsedFolders={collapsedFoldersWord}
            onCollapsedFoldersChange={stableCollapsedFoldersWordChange}
          />
        )}
        {effectiveType?.category !== 'campaign' && viewMode === 'edit' && (
          <EditView
            nodeId={editingNodeId}
            projectId={currentProjectId}
            nodeName={editingTreeNode?.name}
            objectData={objectData}
            // `isLoading` (pas juste `!objectData`) : sur erreur de la query (objet
            // introuvable / entrée d'arbre orpheline) il repasse à false → EditView
            // affiche le formulaire vide au lieu de rester bloqué sur « Chargement… ».
            // #236 / GH229 — Édition sans nœud édité : l'élément de l'URL attend l'arbre de son type
            // (lien suivi vers un autre type) — chargement, pas un formulaire vide.
            objectLoading={editingNodeId === null || (!!editingObjectId && !objectData && loadedObjectLoading)}
            typeDef={effectiveType}
            visibleFields={[
              'section', 'name', 'id', 'status',
              ...(effectiveType?.fields.map(f => f.name) ?? []),
            ]}
            sectionNumbers={sectionNumbers}
            readOnly={readOnly}
            linkTypes={linkTypes}
            objectLinks={editingObjectId ? (linksByObjectId.get(editingObjectId) ?? []) : []}
            coverageByReqId={coverageByReqId}
            reflections={reflections}
            testsById={testsById}
            repoPath={repoPath}
            candidateObjects={candidateObjects}
            onLinkChange={ws.invalidate}
            onBlurField={handleEditBlurField}
            onFlushValues={handleFlushEditValues}
            onNavigateToObject={navigateToObject}
            onBack={handleEditBack}
          >
            {isEditingTestCase && (
              <div className="border-t border-edge pt-5">
                <p className="text-xs font-medium text-ink-2 mb-3">{t('system.wordView.stepsHeading')}</p>
                <LinkedReqValues
                  repoPath={repoPath}
                  testId={editingObjectId}
                  workspaceDir={currentProjectId ? decodeProjectId(currentProjectId) : ''}
                >
                  <StepsTable
                    steps={testSteps}
                    onChange={setTestSteps}
                    disabled={readOnly || !!effectiveType?.statuses?.find(st => st.name === objectData?.['status'])?.isApproval}
                    repoPath={repoPath}
                  />
                </LinkedReqValues>
              </div>
            )}
          </EditView>
        )}
      </div>
    </div>
    </RichTextProvider>
    </ParamRefProvider>
    </TransitionScopeContext.Provider>
    </WorkspaceLinksProvider>
  )
}
