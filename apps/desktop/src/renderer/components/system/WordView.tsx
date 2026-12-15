import type { ComputedColumn, ComputedColumnResult } from '../../hooks/useComputedColumns'
import { memo, useState, useRef, useEffect, useCallback, useMemo, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { ElementLink } from '../element/ElementLink'
import { ElementRefText } from '../element/elementRefDelegation'
import { Pencil, ChevronDown, ChevronRight } from 'lucide-react'
import type { Candidate } from './LinkCombobox'
import { LinkTypeEditor, linkTypeVisibility } from './LinkTypeEditor'
import type { TypeTreeNode, ObjectTypeDefinition, LinkTypeDefinition, ObjectLink, Requirement, TestCase, SchemaField, CoverageStatus, MatrixCell } from '@polenta/types'
import { parseMultiEnumValue, serializeMultiEnumValue, resolveMultiEnumOptions } from '@polenta/types'
import { matchesRefs, getRelevantLinkTypes, isLinkTypeValid } from './linkUtils'
import { CoverageBadge } from './CoverageBadge'
import { RevalidationFlag } from './RevalidationFlag'
import { ParamRefText } from '../parameters/ParamRefText'
import { RichTextField } from '../RichTextField'
import { isInEditorOverlay } from '../../contexts/ParamRefContext'
import { StaticRichTextViewer } from '../../lib/staticRichText'
import { buildFilterRegex, NO_FILTER_OPTIONS, type FilterOptions } from '../../lib/textFilter'
import { MultiEnumPopover } from './MultiEnumPopover'
import { AnchoredPopover } from './AnchoredPopover'
import { useProjectSchema } from '../../hooks/useProjectSchema'
import { useScrollToNode } from '../../hooks/useScrollToNode'
import { useGotoFolderReveal } from '../../hooks/useGotoFolderReveal'
import { useViewScrollMemory } from './viewScrollMemory'
import { StepsTable } from '../StepsTable'
import type { StepDraft } from '../StepsTable'
import { LinkEditor } from '../links/LinkEditor'
import { LinkList } from '../links/LinkList'
import { TransitionStatusOptions } from '../transitions/TransitionStatusOptions'
import { REFLECTION_COLUMNS, ReflectionValue, type ReflectionsData } from './ReflectionCell'
import { NodeContextMenu } from '../../tiptap/NodeContextMenu'
import { useObjectCommitsDialog } from '../history/ObjectCommitsDialog'
import type { ObjectCommitKind } from '@polenta/types'

// ── Types ─────────────────────────────────────────────────────────────────────

/** T164 — contour persistant de la carte / section ciblée par un "goto" depuis l'arbre.
 *  Anneau bleu plein, distinct de la surbrillance de sélection (fond pâle). */
const GOTO_OUTLINE_CLASS = 'ring-2 ring-inset ring-status-info-solid rounded'

type AnyObject = Requirement | TestCase | Record<string, unknown>

interface ActiveLinkPopover {
  nodeId: string
  objectId: string
  typeName: string
  top: number
  /** GH401 — haut de la ligne cliquée : le popover s'ouvre au-dessus s'il ne tient pas dessous. */
  anchorTop: number
  left: number
  width: number
}

interface ActiveMultiEnumPopover {
  objectId: string
  field: string
  top: number
  anchorTop: number
  left: number
  width: number
}

interface Props {
  root: TypeTreeNode[]
  typeDef: ObjectTypeDefinition | undefined
  objects: AnyObject[]
  visibleFields: string[]
  /** T162 — masque les titres de section (H1–H6) : cartes à la suite, collapse ignoré. */
  foldersHidden?: boolean
  sectionNumbers?: Map<string, string>
  linkTypes?: LinkTypeDefinition[]
  linksByObjectId?: Map<string, ObjectLink[]>
  coverageByReqId?: Map<string, { coverageStatus: CoverageStatus; cells: MatrixCell[] }>
  /** GH210 — reflets Design et Validation (exigences), chargés si une colonne est visible. */
  reflections?: ReflectionsData
  /** GH83 — ids marqués `needsRevalidation` (T172) : ⚠ à côté du statut. Hors de `objects`,
   *  dont toutes les valeurs alimentent le filtre texte. */
  revalidationIds?: Set<string>
  testsById?: Map<string, TestCase>
  repoPath?: string
  candidateObjects?: Candidate[]
  onLinkChange?: () => void
  onInlineEdit?: (objectId: string, field: string, value: string) => void
  onRenameNode?: (nodeId: string, name: string) => void
  onEditOpen?: (nodeId: string) => void
  onNavigateToObject?: (peerId: string, opts?: { newTab?: boolean }) => void
  filter?: string
  /** GH499 — filtre par champ : IDs des éléments retenus (ET avec le filtre global) ; absent = aucun. */
  keepIds?: ReadonlySet<string>
  /** T166 — mode du filtre global (casse / mot entier / regex). Sans lui, le filtre document
   *  restait une sous-chaîne littérale insensible à la casse, incohérent avec l'arbre latéral. */
  filterOptions?: FilterOptions
  stepsByObjectId?: Map<string, { action: string; expectedResult: string }[]>
  onStepsChange?: (objectId: string, steps: StepDraft[]) => void
  /** T164 — nœud d'arbre (item ou folder) sur lequel se positionner (scroll + contour) ;
   *  `gotoSeq` s'incrémente à chaque requête pour re-scroller sur une cible identique. */
  gotoNodeId?: string | null
  gotoSeq?: number
  /** GH230 — nœud aligné en haut de la vue, sans contour (ancrage `top` de l'URL). */
  anchorNodeId?: string | null
  /** GH300 — clé de la mémoire de défilement (onglet + entrée d'historique + page), null en
   *  transition. */
  scrollMemoryKey?: string | null
  /** GH24 — dossiers repliés : détenus par SystemView (pref du type) pour survivre au
   *  démontage de la vue (changement de vue / de type). */
  collapsedFolders: string[]
  onCollapsedFoldersChange: (ids: string[]) => void
  /** GH70 — colonnes calculées affichables (clé `query::<ID>`) et résultats de leur script ; les
   *  valeurs sont déjà dans `objects`. Lecture seule. */
  computedColumns?: Map<string, { column: ComputedColumn; result?: ComputedColumnResult }>
  /** GH70 — clic sur une valeur calculée qui désigne une cible (`_ids` du script). */
  onOpenComputedTarget?: (target: string) => void
}

// ── Helpers ───────────────────────────────────────────────────────────────────

function getObjectId(obj: AnyObject): string {
  return (obj as Record<string, unknown>)['id'] as string ?? ''
}

function getFieldValue(obj: AnyObject, field: string): string {
  const val = (obj as Record<string, unknown>)[field]
  if (val === undefined || val === null) return ''
  return String(val)
}

function isSystemField(field: string): boolean {
  return ['section', 'id', 'createdAt', 'updatedAt', 'author', 'objectTypeRef', 'version', 'coverageStatus', 'designStatus', 'validationStatus'].includes(field)
}

// ── FolderHeadingName — inline-editable name inside a heading ─────────────────

function FolderHeadingName({
  node,
  onRename,
}: {
  node: TypeTreeNode
  onRename?: (nodeId: string, name: string) => void
}) {
  const { t } = useTranslation()
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState(node.name)
  const spanRef = useRef<HTMLSpanElement>(null)

  const commit = () => {
    const next = draft.trim() || node.name
    if (next !== node.name) onRename?.(node.id, next)
    setEditing(false)
  }

  if (editing) {
    return (
      <input
        autoFocus
        value={draft}
        onChange={e => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={e => {
          if (e.key === 'Enter') commit()
          if (e.key === 'Escape') { setDraft(node.name); setEditing(false) }
        }}
        className="bg-transparent outline-none font-semibold text-ink"
        style={{ fontSize: 'inherit', width: `${Math.max(draft.length, 4)}ch` }}
      />
    )
  }

  return (
    <span
      ref={spanRef}
      onClick={onRename ? () => { setDraft(node.name); setEditing(true) } : undefined}
      className={onRename ? 'cursor-text' : undefined}
      title={onRename ? t('system.wordView.clickToRename') : undefined}
    >
      {node.name}
    </span>
  )
}

// ── InlineCardName — editable name in item card header ────────────────────────

function InlineCardName({
  name,
  nodeId,
  onRename,
}: {
  name: string
  nodeId: string
  onRename?: (nodeId: string, name: string) => void
}) {
  const { t } = useTranslation()
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState(name)

  const commit = () => {
    const next = draft.trim() || name
    if (next !== name) onRename?.(nodeId, next)
    setEditing(false)
  }

  if (editing) {
    return (
      <input
        autoFocus
        value={draft}
        onChange={e => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={e => {
          if (e.key === 'Enter') commit()
          if (e.key === 'Escape') { setDraft(name); setEditing(false) }
        }}
        className="ml-2 text-sm font-semibold text-ink bg-transparent outline-none"
        style={{ width: `${Math.max(draft.length, 4)}ch` }}
      />
    )
  }

  return (
    <span
      className={['ml-2 text-sm font-semibold text-ink', onRename ? 'cursor-text hover:bg-hover px-0.5 rounded' : ''].join(' ')}
      onClick={onRename ? () => { setDraft(name); setEditing(true) } : undefined}
      title={onRename ? t('system.wordView.clickToRename') : undefined}
    >
      {name}
    </span>
  )
}

// ── RichTextInlineField ───────────────────────────────────────────────────────

function RichTextInlineField({
  label,
  value,
  objectId,
  field,
  onEdit,
  repoPath,
}: {
  label: string
  value: string
  objectId: string
  field: string
  onEdit?: (objectId: string, field: string, value: string) => void
  repoPath?: string
}) {
  const { t } = useTranslation()
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState(value)

  useEffect(() => { if (!editing) setDraft(value) }, [value, editing])

  const commit = () => {
    onEdit?.(objectId, field, draft)
    setEditing(false)
  }

  return (
    <div className="flex items-start gap-2 py-0.5">
      <span className="text-xs text-ink-3 w-28 shrink-0 mt-0.5">{label}</span>
      <div className="flex-1 min-w-0">
        {editing ? (
          <div onBlur={e => {
            // relatedTarget est null quand le focus quitte toute la fenêtre (ex.
            // ouverture d'un dialogue natif comme le sélecteur de fichier draw.io)
            // plutôt que déplacé vers un autre élément de la page — dans ce cas on
            // ne referme pas l'édition, sinon RichTextField (et sa toolbar) se
            // démonte au milieu d'un flux async qui dépend justement d'un tel
            // dialogue (même correctif que RichTextField.tsx).
            // GH494 — le focus qui part vers le sélecteur de paramètres (ou son dialogue de
            // création) ne referme pas l'édition : le choix s'insère dans cet éditeur, qui
            // reprend ensuite le focus.
            if (e.relatedTarget && !e.currentTarget.contains(e.relatedTarget as Node) && !isInEditorOverlay(e.relatedTarget)) {
              commit()
            }
          }}>
            <RichTextField
              value={draft}
              onChange={v => setDraft(v)}
              disabled={!onEdit}
              repoPath={repoPath}
              onSubmit={commit}
            />
          </div>
        ) : (
          <div
            className={['text-sm text-ink rounded px-1', onEdit ? 'cursor-text hover:bg-hover' : ''].join(' ')}
            onClick={onEdit ? () => setEditing(true) : undefined}
            title={onEdit ? t('system.shared.clickToEdit') : undefined}
          >
            {value ? (
              <StaticRichTextViewer value={value} repoPath={repoPath} />
            ) : (
              <span className="text-ink-3 italic text-xs">—</span>
            )}
          </div>
        )}
      </div>
    </div>
  )
}

// ── InlineField ───────────────────────────────────────────────────────────────

function InlineField({
  label,
  value,
  field,
  objectId,
  isSystem,
  fieldDef,
  onEdit,
  onMultiEnumEdit,
  paramRefs = false,
}: {
  label: string
  value: string
  field: string
  objectId: string
  isSystem: boolean
  fieldDef?: SchemaField
  onEdit?: (objectId: string, field: string, value: string) => void
  onMultiEnumEdit?: (objectId: string, field: string, rect: DOMRect) => void
  /** T171 — l'élément est une exigence : ses champs text/textarea portent des références. */
  paramRefs?: boolean
}) {
  const { t } = useTranslation()
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState(value)
  const isLink = fieldDef?.type === 'link'
  const commitLink = () => {
    if (onEdit && draft !== value) onEdit(objectId, field, draft)
    setEditing(false)
  }

  return (
    <div className="flex items-start gap-2 py-0.5">
      <span className="text-xs text-ink-3 w-28 shrink-0 mt-0.5">
        {label}
        {isSystem && ' '}
        {isSystem && <span className="text-ink-3/50">(sys)</span>}
      </span>
      {/* GH195 — champ `link` : liens cliquables ; édition en place, enregistrée à la sortie du champ. */}
      {isLink && (isSystem || !onEdit) ? (
        value ? <LinkList value={value} className="text-xs" /> : <span className="text-xs text-ink">—</span>
      ) : isLink && editing ? (
        <div
          className="flex-1"
          onBlur={e => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) commitLink() }}
          onKeyDown={e => { if (e.key === 'Escape') { e.stopPropagation(); setDraft(value); setEditing(false) } }}
        >
          <LinkEditor value={draft} onChange={setDraft} multiple={fieldDef?.multiple} autoFocus onSubmit={commitLink} />
        </div>
      ) : isLink ? (
        <span
          className="text-xs text-ink cursor-text hover:bg-hover px-1 rounded flex-1"
          onClick={() => { setDraft(value); setEditing(true) }}
          title={t('system.shared.clickToEdit')}
        >
          {value ? <LinkList value={value} /> : <span className="text-ink-3 italic">—</span>}
        </span>
      ) : isSystem || !onEdit ? (
        <span className={`text-xs ${isSystem ? 'text-ink-2' : 'text-ink'}`}>
          {value ? (paramRefs && isParamField(fieldDef, isSystem) ? <ParamRefText text={value} /> : isSystem ? value : <ElementRefText text={value} />) : '—'}
        </span>
      ) : editing ? (
        fieldDef?.type === 'enum' ? (
          <select
            autoFocus
            ref={el => { if (el) el.showPicker?.() }}
            value={draft}
            onChange={e => { onEdit(objectId, field, e.target.value); setEditing(false) }}
            onBlur={() => setEditing(false)}
            onKeyDown={e => { if (e.key === 'Escape') { setDraft(value); setEditing(false) } }}
            className="flex-1 text-xs text-ink bg-surface border border-edge rounded px-1 outline-none"
          >
            {/* GH165 — sans option vide, une valeur absente s'affiche comme la 1re valeur et ne peut pas être choisie. */}
            {(!fieldDef.required || !draft) && <option value="">—</option>}
            {(fieldDef.values ?? []).map(v => (
              <option key={v} value={v}>{v}</option>
            ))}
          </select>
        ) : (
          <input
            autoFocus
            value={draft}
            onChange={e => setDraft(e.target.value)}
            onBlur={() => { onEdit(objectId, field, draft); setEditing(false) }}
            onKeyDown={e => {
              if (e.key === 'Enter') { onEdit(objectId, field, draft); setEditing(false) }
              if (e.key === 'Escape') { setDraft(value); setEditing(false) }
            }}
            className="flex-1 text-xs text-ink bg-surface border border-edge rounded px-1 outline-none"
          />
        )
      ) : (
        <span
          {...(fieldDef?.type === 'multi_enum' ? { 'data-multi-enum-popover': true } : {})}
          className="text-xs text-ink cursor-text hover:bg-hover px-1 rounded flex-1"
          onClick={e => {
            if (fieldDef?.type === 'multi_enum' && onMultiEnumEdit) {
              onMultiEnumEdit(objectId, field, (e.currentTarget as HTMLElement).getBoundingClientRect())
              return
            }
            setDraft(value)
            setEditing(true)
          }}
          title={t('system.shared.clickToEdit')}
        >
          {value
            ? (paramRefs && isParamField(fieldDef, isSystem) ? <ParamRefText text={value} /> : <ElementRefText text={value} />)
            : <span className="text-ink-3 italic">—</span>}
        </span>
      )}
    </div>
  )
}

/** T171 §3 — champs texte non riches où une référence de paramètre est reconnue. */
function isParamField(fieldDef: SchemaField | undefined, isSystem: boolean): boolean {
  return !isSystem && (fieldDef?.type === 'text' || fieldDef?.type === 'textarea')
}

// ── Status badge ──────────────────────────────────────────────────────────────

function getStatusClass(status: string): string {
  switch (status) {
    case 'approved':   return 'bg-status-success-bg text-status-success'
    case 'review':     return 'bg-status-warning-bg text-status-warning'
    case 'obsolete':   return 'bg-status-danger-bg text-status-danger'
    default:           return 'bg-status-neutral-bg text-status-neutral'
  }
}

// ── ItemCard ──────────────────────────────────────────────────────────────────

/** GH70 — valeur d'une colonne calculée dans une carte : lecture seule, infobulle, cible cliquable. */
function ComputedField({
  label,
  headerTitle,
  value,
  fieldType,
  tooltip,
  onOpen,
  pending,
  repoPath,
}: {
  label: string
  /** Infobulle du libellé : « ID — titre », ou « groupe — libellé » (GH126). */
  headerTitle: string
  value: string
  fieldType: string
  tooltip?: string
  onOpen?: () => void
  pending: boolean
  repoPath?: string
}) {
  const content = pending
    ? <span className="text-ink-3">…</span>
    : !value
      ? '—'
      : fieldType === 'richtext'
        ? <StaticRichTextViewer value={value} repoPath={repoPath} variant="compact" />
        : value
  return (
    <div className="flex items-start gap-2 py-0.5" data-computed-field="">
      <span className="text-xs text-ink-3 w-28 shrink-0 mt-0.5" title={headerTitle}>
        {label} <span className="text-ink-3/50">(calc)</span>
      </span>
      {onOpen && value && !pending ? (
        <button type="button" onClick={onOpen} title={tooltip} className="text-xs text-ink-2 text-left hover:underline">
          {content}
        </button>
      ) : (
        <span className="text-xs text-ink-2" title={tooltip}>{content}</span>
      )}
    </div>
  )
}

function ItemCard({
  node,
  obj,
  typeDef,
  visibleFields,
  section,
  linkTypes,
  objectLinks,
  onInlineEdit,
  onRenameNode,
  onEditOpen,
  onLinkClick,
  activeLinkKey,
  steps,
  onStepsChange,
  onNavigateToObject,
  repoPath,
  onMultiEnumEdit,
  coverageByReqId,
  reflections,
  testsById,
  isGotoTarget,
  needsRevalidation = false,
  computedColumns,
  onOpenComputedTarget,
  onHistoryMenu,
}: {
  node: TypeTreeNode
  obj: AnyObject | null
  typeDef: ObjectTypeDefinition | undefined
  /** GH446 — clic droit sur la carte : menu « Historique » (absent : pas d'entrée). */
  onHistoryMenu?: (e: React.MouseEvent, node: TypeTreeNode) => void
  visibleFields: string[]
  section?: string
  linkTypes?: LinkTypeDefinition[]
  objectLinks?: ObjectLink[]
  onInlineEdit?: (objectId: string, field: string, value: string) => void
  onRenameNode?: (nodeId: string, name: string) => void
  onEditOpen?: (nodeId: string) => void
  coverageByReqId?: Map<string, { coverageStatus: CoverageStatus; cells: MatrixCell[] }>
  /** GH210 — reflets Design et Validation (exigences), chargés si une colonne est visible. */
  reflections?: ReflectionsData
  testsById?: Map<string, TestCase>
  onLinkClick?: (nodeId: string, objectId: string, typeName: string, rect: DOMRect) => void
  activeLinkKey?: string | null
  steps?: StepDraft[]
  onStepsChange?: (objectId: string, steps: StepDraft[]) => void
  onNavigateToObject?: (peerId: string, opts?: { newTab?: boolean }) => void
  repoPath?: string
  onMultiEnumEdit?: (objectId: string, field: string, rect: DOMRect) => void
  isGotoTarget?: boolean
  needsRevalidation?: boolean
  computedColumns?: Map<string, { column: ComputedColumn; result?: ComputedColumnResult }>
  onOpenComputedTarget?: (target: string) => void
}) {
  const { t } = useTranslation()
  // GH206 — pré-contrôle du menu de statut, chargé à sa première ouverture.
  const [statusMenuOpen, setStatusMenuOpen] = useState(false)
  const currentStatus = obj ? getFieldValue(obj, 'status') : ''
  const isLocked = !!typeDef?.statuses?.find(s => s.name === currentStatus)?.isApproval

  const [localSteps, setLocalSteps] = useState<StepDraft[]>(steps ?? [])
  // GH395 — réinitialisé au changement d'élément seulement : les pas en cours d'édition ne sont pas
  // écrasés par chaque nouvelle valeur de `steps`.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { setLocalSteps(steps ?? []) }, [node.id])

  const handleStepsChange = (newSteps: StepDraft[]) => {
    setLocalSteps(newSteps)
    if (node.objectId) onStepsChange?.(node.objectId, newSteps)
  }

  function getColumnLabel(col: string): string {
    if (col === 'section') return t('system.wordView.colSection')
    if (col === 'name') return t('system.wordView.colName')
    if (col === 'id') return t('system.wordView.colId')
    if (col === 'status') return t('system.wordView.colStatus')
    if (col === 'version') return t('system.wordView.colVersion')
    const field = typeDef?.fields.find(f => f.name === col)
    return field?.label ?? col
  }

  // section / id / status / version sont déjà affichés dans l'en-tête de la carte (cf. ci-dessus) —
  // ne pas les dupliquer dans le corps même s'ils sont cochés dans "Champs visibles". coverageStatus
  // (T138) suit le même chemin : rendu dans l'en-tête, à côté du badge de statut, pas dans le corps.
  // steps a sa propre section dédiée ("Étapes", cf. plus bas) : sans cette exclusion, getFieldValue
  // renvoie le tableau brut (toujours vide à l'affichage) sous une ligne de champ générique libellée
  // "steps" (pas de label déclaré dans typeDef.fields), dupliquant la vraie table Étapes juste en dessous.
  const fieldsAlreadyInHeader = new Set(['name', 'section', 'id', 'status', 'version', 'coverageStatus', 'designStatus', 'validationStatus', 'steps'])
  const fields = (visibleFields.length > 0 ? visibleFields : ['id', 'status'])
    .filter(f => !f.startsWith('link::') && !fieldsAlreadyInHeader.has(f))

  const currentObjectTypeRef = obj ? (obj as Record<string, unknown>)['objectTypeRef'] as string ?? '' : ''
  const currentCategory = typeDef?.category
  const relevantLinkTypes = getRelevantLinkTypes(linkTypes ?? [], currentObjectTypeRef, currentCategory).map(r => r.lt)
  const checkedLinkKeys = visibleFields.filter(f => f.startsWith('link::'))
  const activeLinkTypes = checkedLinkKeys.length > 0
    ? relevantLinkTypes.filter(lt => checkedLinkKeys.includes(`link::${lt.name}`))
    : relevantLinkTypes

  const editInline = isLocked ? undefined : onInlineEdit
  const editRename = isLocked ? undefined : onRenameNode
  const editOpen   = isLocked ? undefined : onEditOpen
  const editLinks  = isLocked ? undefined : onLinkClick
  const editSteps  = isLocked ? undefined : onStepsChange
  const editMultiEnum = isLocked ? undefined : onMultiEnumEdit

  return (
    <div
      data-node-id={node.id}
      onContextMenu={onHistoryMenu ? e => onHistoryMenu(e, node) : undefined}
      className={`border border-edge rounded p-2.5 bg-surface mb-2 group${isGotoTarget ? ` ${GOTO_OUTLINE_CLASS}` : ''}`}
    >
      <div className="flex items-start justify-between mb-1.5">
        <div className="flex items-center flex-wrap gap-x-1.5">
          {section && <span className="font-mono text-xs text-ink-3">{section}</span>}
          <span className="font-mono text-xs text-ink-3">{node.objectId ?? ''}</span>
          <InlineCardName name={node.name} nodeId={node.id} onRename={editRename} />
          {obj && (() => {
            const status = getFieldValue(obj, 'status')
            const version = getFieldValue(obj, 'version')
            const statusDef = typeDef?.statuses?.find(s => s.name === status)
            const badgeClass = `text-[10px] px-1.5 py-0.5 rounded-full font-medium shrink-0 ${getStatusClass(status)}`
            // GH243 — le statut reste éditable sur un élément verrouillé : c'est ainsi qu'on le rouvre.
            const canEditStatus = !!onInlineEdit && !!typeDef?.statuses?.length && !!node.objectId
            return (
              <>
                {status && (
                  canEditStatus ? (
                    <select
                      value={status}
                      onChange={e => onInlineEdit!(node.objectId!, 'status', e.target.value)}
                      // GH206 — pré-contrôle chargé seulement quand le menu reçoit le focus (document long).
                      onFocus={() => setStatusMenuOpen(true)}
                      onMouseDown={() => setStatusMenuOpen(true)}
                      className={`${badgeClass} appearance-none cursor-pointer hover:ring-1 hover:ring-current/40 outline-none`}
                      title={t('system.wordView.changeStatus')}
                    >
                      <TransitionStatusOptions
                        objectId={node.objectId}
                        current={status}
                        values={typeDef!.statuses!.map(s => s.name)}
                        labels={Object.fromEntries(typeDef!.statuses!.filter(s => s.label).map(s => [s.name, s.label!]))}
                        enabled={statusMenuOpen}
                      />
                    </select>
                  ) : (
                    <span className={badgeClass}>{statusDef?.label ?? status}</span>
                  )
                )}
                <RevalidationFlag show={needsRevalidation} />
                {version && (
                  <span className="text-[10px] font-mono text-ink-3 shrink-0">v{version}</span>
                )}
                {visibleFields.includes('coverageStatus') && typeDef?.category === 'requirement' && node.objectId && (
                  <CoverageBadge
                    coverage={coverageByReqId?.get(node.objectId)}
                    testsById={testsById ?? new Map()}
                  />
                )}
                {/* GH210 — reflets Design et Validation, dans l'en-tête comme la vérification. */}
                {typeDef?.category === 'requirement' && node.objectId && REFLECTION_COLUMNS.filter(c => visibleFields.includes(c)).map(c => (
                  <span key={c} className="text-[10px] text-ink-2 shrink-0">
                    {t(c === 'designStatus' ? 'system.fieldConfig.colDesign' : 'system.fieldConfig.colValidation')} :{' '}
                    <ReflectionValue col={c} objectId={node.objectId} data={reflections} />
                  </span>
                ))}
              </>
            )
          })()}
        </div>
        <div className="flex items-center gap-0.5 opacity-0 group-hover:opacity-100 transition-opacity shrink-0">
          {editOpen && (
            <button
              type="button"
              onClick={() => editOpen(node.id)}
              className="text-ink-3 hover:text-ink p-1"
              title={t('system.shared.editItem')}
            >
              <Pencil size={14} />
            </button>
          )}
        </div>
      </div>
      <div className="space-y-0.5">
        {fields.map(col => {
          const computed = computedColumns?.get(col)
          if (computed) {
            const cell = node.objectId ? computed.result?.values.get(node.objectId) : undefined
            const target = cell?.target
            return (
              <ComputedField
                key={col}
                label={computed.column.label}
                headerTitle={computed.column.headerTitle}
                value={obj ? getFieldValue(obj, col) : ''}
                fieldType={computed.column.fieldDef.type}
                tooltip={cell?.tooltip}
                onOpen={target && onOpenComputedTarget ? () => onOpenComputedTarget(target) : undefined}
                pending={!!computed.result?.pending}
                repoPath={repoPath}
              />
            )
          }
          const fieldDef: SchemaField | undefined = col === 'status'
            ? (typeDef?.statuses?.length
              ? { name: 'status', type: 'enum' as const, required: true, values: typeDef.statuses.map(s => s.name) }
              : undefined)
            : typeDef?.fields.find(f => f.name === col)
          const value = col === 'section'
            ? (section ?? '')
            : obj ? getFieldValue(obj, col) : (col === 'id' ? node.objectId ?? '' : '')
          if (fieldDef?.type === 'richtext') {
            return (
              <RichTextInlineField
                key={col}
                label={getColumnLabel(col)}
                value={value}
                objectId={node.objectId ?? ''}
                field={col}
                onEdit={editInline}
                repoPath={repoPath}
              />
            )
          }
          return (
            <InlineField
              key={col}
              label={getColumnLabel(col)}
              value={value}
              field={col}
              objectId={node.objectId ?? ''}
              isSystem={isSystemField(col)}
              fieldDef={fieldDef}
              onEdit={editInline}
              onMultiEnumEdit={editMultiEnum}
              paramRefs={typeDef?.category === 'requirement'}
            />
          )
        })}
      </div>

      {/* Steps (test cases) */}
      {steps !== undefined && (
        <div className="mt-3 pt-3 border-t border-edge">
          <p className="text-xs font-medium text-ink-2 mb-3">{t('system.wordView.stepsHeading')}</p>
          <StepsTable
            steps={localSteps}
            onChange={handleStepsChange}
            disabled={!editSteps}
            repoPath={repoPath}
          />
        </div>
      )}

      {/* Links */}
      {activeLinkTypes.length > 0 && (
        <div className="mt-3 pt-3 border-t border-edge space-y-1">
          {activeLinkTypes.filter(isLinkTypeValid).map(lt => {
            const links = objectLinks ?? []
            const outgoing = links.filter(l => l.type === lt.name && l.sourceId === node.objectId).map(l => l.targetId)
            const incoming = links.filter(l => l.type === lt.name && l.targetId === node.objectId).map(l => l.sourceId)
            const isOpenOut = activeLinkKey === `${node.id}::${lt.name}::out`
            const isOpenIn = activeLinkKey === `${node.id}::${lt.name}::in`
            const canBeSource = matchesRefs(currentObjectTypeRef, lt.sourceRefs, currentCategory)
            const canBeTarget = matchesRefs(currentObjectTypeRef, lt.targetRefs, currentCategory)
            // Toujours afficher les liens existants, même dans le sens non canonique pour le
            // schéma actuel — sinon un lien créé avant un changement de sourceRefs/targetRefs
            // devient invisible et impossible à délier. La création reste limitée au sens déclaré.
            const showOutgoing = canBeSource || outgoing.length > 0
            const showIncoming = canBeTarget || incoming.length > 0
            return (
              <div key={lt.name} className="space-y-0.5">
                {showOutgoing && (
                  <div
                    data-link-popover
                    className={[
                      'flex items-baseline gap-2 px-1 py-0.5 rounded cursor-pointer',
                      editLinks ? 'hover:bg-hover' : '',
                      isOpenOut ? 'bg-hover ring-1 ring-inset ring-status-info' : '',
                    ].join(' ')}
                    onClick={editLinks ? e => {
                      const rect = (e.currentTarget as HTMLElement).getBoundingClientRect()
                      editLinks(node.id, node.objectId ?? '', lt.name + '::out', rect)
                    } : undefined}
                    title={editLinks ? t('system.wordView.clickToEditLinks') : undefined}
                  >
                    <span className="text-xs text-ink-3 w-28 shrink-0">{lt.labelSourceToTarget}</span>
                    <span className="text-xs text-ink font-mono">
                      {outgoing.length > 0
                        ? outgoing.map((id, i) => (
                            <span key={id}>
                              {i > 0 && ', '}
                              {/* GH229 — lien d'élément : navigation, nouvel onglet, popup d'aperçu. */}
                              <ElementLink id={id} onFollow={onNavigateToObject} />
                            </span>
                          ))
                        : <span className="text-ink-3 italic">—</span>}
                    </span>
                  </div>
                )}
                {showIncoming && (
                  <div
                    data-link-popover
                    className={[
                      'flex items-baseline gap-2 px-1 py-0.5 rounded cursor-pointer',
                      editLinks ? 'hover:bg-hover' : '',
                      isOpenIn ? 'bg-hover ring-1 ring-inset ring-status-info' : '',
                    ].join(' ')}
                    onClick={editLinks ? e => {
                      const rect = (e.currentTarget as HTMLElement).getBoundingClientRect()
                      editLinks(node.id, node.objectId ?? '', lt.name + '::in', rect)
                    } : undefined}
                    title={editLinks ? t('system.wordView.clickToEditLinks') : undefined}
                  >
                    <span className="text-xs text-ink-3 w-28 shrink-0">{lt.labelTargetToSource}</span>
                    <span className="text-xs text-ink font-mono">
                      {incoming.length > 0
                        ? incoming.map((id, i) => (
                            <span key={id}>
                              {i > 0 && ', '}
                              {/* GH229 — lien d'élément : navigation, nouvel onglet, popup d'aperçu. */}
                              <ElementLink id={id} onFollow={onNavigateToObject} />
                            </span>
                          ))
                        : <span className="text-ink-3 italic">—</span>}
                    </span>
                  </div>
                )}
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}

// ── Main component ────────────────────────────────────────────────────────────

// GH170 — mémoïsé : un re-rendu de SystemView sans changement de props (refetch en arrière-plan)
// ne refait plus tout le document.
export const WordView = memo(function WordView({
  root,
  typeDef,
  objects,
  visibleFields,
  foldersHidden = false,
  sectionNumbers,
  linkTypes = [],
  linksByObjectId,
  coverageByReqId,
  reflections,
  revalidationIds,
  testsById,
  repoPath,
  candidateObjects = [],
  onLinkChange,
  onInlineEdit,
  onRenameNode,
  onEditOpen,
  onNavigateToObject,
  filter,
  filterOptions,
  keepIds,
  stepsByObjectId,
  onStepsChange,
  gotoNodeId,
  gotoSeq,
  anchorNodeId,
  scrollMemoryKey,
  collapsedFolders: collapsedFolderIds,
  onCollapsedFoldersChange,
  computedColumns,
  onOpenComputedTarget,
}: Props) {
  const { t } = useTranslation()
  // T126 sprint 2 — catalogue de rôles du repo courant, pour le champ multi_enum nommé `roles`.
  // useProjectSchema (staleTime: Infinity) plutôt qu'une useQuery locale — même clé de cache que
  // SystemViewContext, aucune requête réseau dupliquée.
  const { data: currentSchema } = useProjectSchema(repoPath ?? '')
  const interfaceRoles = currentSchema?.roles?.map(r => r.name)
  const [activeLinkPopover, setActiveLinkPopover] = useState<ActiveLinkPopover | null>(null)
  const [activeMultiEnumPopover, setActiveMultiEnumPopover] = useState<ActiveMultiEnumPopover | null>(null)
  // GH446 — clic droit sur une carte d'objet : « Historique » (popup des commits de son fichier).
  const commitsHistory = useObjectCommitsDialog(repoPath ?? '')
  const [historyMenu, setHistoryMenu] = useState<{ x: number; y: number; objectId: string; name: string } | null>(null)
  const historyKind: ObjectCommitKind | undefined = typeDef?.category === 'requirement' ? 'requirement'
    : typeDef?.category === 'test' ? 'test'
    : typeDef?.category === 'campaign' ? 'campaign'
    : typeDef?.category === 'issue' ? 'issue'
    : undefined
  const onHistoryMenu = historyKind && repoPath
    ? (e: React.MouseEvent, node: TypeTreeNode) => {
      if (!node.objectId) return
      e.preventDefault()
      setHistoryMenu({ x: e.clientX, y: e.clientY, objectId: node.objectId, name: node.name })
    }
    : undefined
  const collapsedFolders = useMemo(() => new Set(collapsedFolderIds), [collapsedFolderIds])

  // T164 — "goto" : défiler jusqu'à la carte / l'en-tête portant data-node-id.
  const containerRef = useRef<HTMLDivElement>(null)
  // GH300 — retour sur une page déjà vue (onglet, Précédent, passage par une autre vue) : sa
  // position l'emporte sur l'ancrage et la cible goto rejouée.
  const scrollMemory = useViewScrollMemory(containerRef, scrollMemoryKey, { gotoNodeId, gotoSeq })
  // GH476 — cible goto dans un dossier replié : ses dossiers parents sont dépliés, et le défilement
  // attend que la carte soit rendue (sinon il viserait l'en-tête du dossier replié).
  const gotoInCollapsedFolder = useGotoFolderReveal({
    root, gotoNodeId, gotoSeq, foldersHidden, collapsedFolders: collapsedFolderIds, onCollapsedFoldersChange,
  })
  useScrollToNode(containerRef, scrollMemory.blocksGoto ? null : gotoNodeId, gotoSeq, { root, ready: !gotoInCollapsedFolder })
  // GH230 — ancrage `top` : nœud aligné en haut, sans contour.
  useScrollToNode(containerRef, scrollMemory.restoring ? null : anchorNodeId, undefined, { root })

  // Ref plutôt que dépendances : garde `toggleFolder` stable (passé aux lignes mémoïsées).
  const collapsedFoldersRef = useRef({ set: collapsedFolders, onChange: onCollapsedFoldersChange })
  collapsedFoldersRef.current = { set: collapsedFolders, onChange: onCollapsedFoldersChange }
  const toggleFolder = useCallback((id: string) => {
    const { set, onChange } = collapsedFoldersRef.current
    const next = new Set(set)
    next.has(id) ? next.delete(id) : next.add(id)
    onChange([...next])
  }, [])

  useEffect(() => {
    if (!activeLinkPopover) return
    const handler = (e: MouseEvent) => {
      if (!(e.target as HTMLElement).closest('[data-link-popover]')) setActiveLinkPopover(null)
    }
    document.addEventListener('mousedown', handler)
    return () => document.removeEventListener('mousedown', handler)
  }, [activeLinkPopover])

  useEffect(() => {
    if (!activeMultiEnumPopover) return
    const handler = (e: MouseEvent) => {
      if (!(e.target as HTMLElement).closest('[data-multi-enum-popover]')) setActiveMultiEnumPopover(null)
    }
    document.addEventListener('mousedown', handler)
    return () => document.removeEventListener('mousedown', handler)
  }, [activeMultiEnumPopover])

  // Build object map
  const objectMap = new Map<string, AnyObject>()
  for (const obj of objects) {
    objectMap.set(getObjectId(obj), obj)
  }

  // T166 — honore le mode du filtre global (casse / mot entier / regex), comme l'arbre latéral
  // et le filtre par colonne (T51). buildFilterRegex renvoie null si le filtre est vide OU si
  // l'expression regex est invalide → dans les deux cas on n'exclut aucune ligne.
  const filterRe = buildFilterRegex(filter ?? '', filterOptions ?? NO_FILTER_OPTIONS)

  const hasFilter = !!filterRe || !!keepIds

  function itemMatchesFilter(node: TypeTreeNode, obj: AnyObject | null): boolean {
    if (keepIds && (!node.objectId || !keepIds.has(node.objectId))) return false
    if (!filterRe) return true
    // Périmètre : nom de nœud + objectId + toutes les valeurs de champs (champs masqués inclus),
    // testés un par un — pas de haystack joint, pour qu'une regex ne matche pas à cheval sur
    // deux champs.
    if (filterRe.test(node.name)) return true
    if (node.objectId && filterRe.test(node.objectId)) return true
    if (obj) {
      for (const v of Object.values(obj as Record<string, unknown>)) {
        if (filterRe.test(String(v))) return true
      }
    }
    return false
  }

  // Un dossier/section ne doit s'afficher, quand un filtre est actif, que s'il contient au
  // moins un élément descendant qui matche — sinon on se retrouve avec des sections vides
  // affichées parmi des résultats filtrés, ce qui est trompeur (la section n'a rien à montrer).
  function folderHasMatchingDescendant(node: TypeTreeNode): boolean {
    return node.children.some(child => {
      if (child.kind === 'folder') return folderHasMatchingDescendant(child)
      const obj = child.objectId ? (objectMap.get(child.objectId) ?? null) : null
      return itemMatchesFilter(child, obj)
    })
  }

  function handleLinkClick(nodeId: string, objectId: string, typeKey: string, rect: DOMRect) {
    const key = `${nodeId}::${typeKey}`
    if (activeLinkPopover && `${activeLinkPopover.nodeId}::${activeLinkPopover.typeName}` === key) {
      setActiveLinkPopover(null)
      return
    }
    setActiveLinkPopover({
      nodeId,
      objectId,
      typeName: typeKey,
      top: rect.bottom + 4,
      anchorTop: rect.top,
      left: rect.left,
      width: Math.max(rect.width, 320),
    })
  }

  function handleMultiEnumClick(objectId: string, field: string, rect: DOMRect) {
    if (activeMultiEnumPopover?.objectId === objectId && activeMultiEnumPopover.field === field) {
      setActiveMultiEnumPopover(null)
      return
    }
    setActiveMultiEnumPopover({ objectId, field, top: rect.bottom + 4, anchorTop: rect.top, left: rect.left, width: rect.width })
  }

  function renderNodes(nodes: TypeTreeNode[], depth: number): ReactNode[] {
    const result: ReactNode[] = []

    for (const node of nodes) {
      if (node.kind === 'folder') {
        if (hasFilter && !folderHasMatchingDescendant(node)) continue

        // T162 — titres masqués : pas de <Hn>, collapse ignoré, on descend toujours dans
        // les enfants (liste plate de cartes, numéro de section conservé sur chaque carte).
        if (foldersHidden) {
          result.push(...renderNodes(node.children, depth + 1))
          continue
        }

        const section = sectionNumbers?.get(node.id)
        const HeadingTag = (['h1', 'h2', 'h3', 'h4', 'h5', 'h6'] as const)[Math.min(depth, 5)]
        const headingClass = [
          'flex items-center gap-1 font-semibold text-ink mt-4 mb-2',
          depth === 0 ? 'text-xl border-b border-edge pb-1' :
          depth === 1 ? 'text-lg' :
          depth === 2 ? 'text-base' :
          depth === 3 ? 'text-sm' :
          'text-xs',
          gotoNodeId === node.id ? GOTO_OUTLINE_CLASS : '',
        ].join(' ')
        const isCollapsed = collapsedFolders.has(node.id)

        result.push(
          <HeadingTag key={node.id} data-node-id={node.id} className={headingClass} style={depth > 5 ? { marginLeft: `${(depth - 5) * 16}px` } : undefined}>
            <button
              type="button"
              onClick={() => toggleFolder(node.id)}
              className="text-ink-3 hover:text-ink shrink-0"
            >
              {isCollapsed ? <ChevronRight size={14} /> : <ChevronDown size={14} />}
            </button>
            {section && <span className="font-mono font-normal text-ink-3 mr-2">{section}</span>}
            <FolderHeadingName node={node} onRename={onRenameNode} />
          </HeadingTag>
        )
        if (!isCollapsed) {
          result.push(...renderNodes(node.children, depth + 1))
        }
      } else {
        const obj = node.objectId ? (objectMap.get(node.objectId) ?? null) : null

        if (!itemMatchesFilter(node, obj)) continue

        const activeLinkKey = activeLinkPopover?.nodeId === node.id
          ? `${node.id}::${activeLinkPopover.typeName}`
          : null

        result.push(
          <ItemCard
            key={node.id}
            node={node}
            obj={obj}
            typeDef={typeDef}
            visibleFields={visibleFields}
            section={sectionNumbers?.get(node.id)}
            linkTypes={linkTypes}
            objectLinks={node.objectId ? (linksByObjectId?.get(node.objectId) ?? []) : []}
            coverageByReqId={coverageByReqId}
            reflections={reflections}
            needsRevalidation={!!node.objectId && !!revalidationIds?.has(node.objectId)}
            testsById={testsById}
            onInlineEdit={onInlineEdit}
            onRenameNode={onRenameNode}
            onEditOpen={onEditOpen}
            onHistoryMenu={onHistoryMenu}
            onLinkClick={repoPath ? handleLinkClick : undefined}
            activeLinkKey={activeLinkKey}
            steps={stepsByObjectId !== undefined && node.objectId ? (stepsByObjectId.get(node.objectId) ?? []) : undefined}
            onStepsChange={onStepsChange}
            onNavigateToObject={onNavigateToObject}
            repoPath={repoPath}
            onMultiEnumEdit={repoPath ? handleMultiEnumClick : undefined}
            isGotoTarget={gotoNodeId === node.id}
            computedColumns={computedColumns}
            onOpenComputedTarget={onOpenComputedTarget}
          />
        )
      }
    }

    return result
  }

  // Resolve the active link popover's link type (strips ::out / ::in suffix)
  const activeLinkTypeName = activeLinkPopover?.typeName.replace(/::(?:out|in)$/, '')
  const activeLinkDirection = activeLinkPopover?.typeName.endsWith('::in') ? 'in' : 'out'
  const activeLt = linkTypes.find(l => l.name === activeLinkTypeName)

  return (
    <div ref={containerRef} className="flex-1 overflow-auto" data-view-scroll>
      {historyMenu && historyKind && (
        <NodeContextMenu
          x={historyMenu.x} y={historyMenu.y}
          items={[{ id: 'history', label: t('history.commits.menu'), onSelect: () => commitsHistory.open(historyKind, historyMenu.objectId, historyMenu.name) }]}
          onClose={() => setHistoryMenu(null)}
        />
      )}
      {commitsHistory.dialog}
      <div className="px-6 py-2">
        {(() => {
          // GH499 — filtre qui ne retient rien : même message qu'un type vide.
          const rendered = root.length === 0 ? [] : renderNodes(root, 0)
          return rendered.length === 0
            ? <p className="text-ink-3 text-sm italic" data-testid="word-view-empty">{t('common.noElements')}</p>
            : rendered
        })()}
      </div>

      {/* Multi-enum popover — fixed to escape overflow clipping */}
      {activeMultiEnumPopover && (() => {
        const popoverObj = objectMap.get(activeMultiEnumPopover.objectId)
        const popoverValue = popoverObj ? getFieldValue(popoverObj, activeMultiEnumPopover.field) : ''
        const fieldDef = typeDef?.fields.find(f => f.name === activeMultiEnumPopover.field)
        const options = fieldDef ? resolveMultiEnumOptions(fieldDef, interfaceRoles) : []
        const selected = parseMultiEnumValue(popoverValue)
        return (
          <MultiEnumPopover
            options={options}
            selected={selected}
            onToggle={v => {
              const next = selected.includes(v) ? selected.filter(s => s !== v) : [...selected, v]
              onInlineEdit?.(activeMultiEnumPopover.objectId, activeMultiEnumPopover.field, serializeMultiEnumValue(next))
            }}
            onClose={() => setActiveMultiEnumPopover(null)}
            top={activeMultiEnumPopover.top}
            anchorTop={activeMultiEnumPopover.anchorTop}
            style={{ left: activeMultiEnumPopover.left, minWidth: activeMultiEnumPopover.width }}
          />
        )
      })()}

      {/* Link popover — fixed to escape overflow clipping */}
      {activeLinkPopover && activeLt && (() => {
        const { objectId } = activeLinkPopover
        const cellLinks = linksByObjectId?.get(objectId)?.filter(l => l.type === activeLinkTypeName) ?? []
        const currentObjectTypeRef = (objectMap.get(objectId) as Record<string, string>)?.objectTypeRef ?? ''
        const currentCategory = typeDef?.category
        const v = linkTypeVisibility(activeLt, objectId, currentObjectTypeRef, currentCategory, cellLinks)
        if (activeLinkDirection === 'out' ? !v.showOutgoing : !v.showIncoming) return null

        return (
          <AnchoredPopover
            data-link-popover
            data-floating-menu className="fixed z-50 bg-surface border border-edge rounded-lg shadow-xl p-3"
            top={activeLinkPopover.top}
            anchorTop={activeLinkPopover.anchorTop}
            left={activeLinkPopover.left}
            width={activeLinkPopover.width}
            onClick={e => e.stopPropagation()}
          >
            <LinkTypeEditor
              lt={activeLt}
              objectId={objectId}
              objectTypeRef={currentObjectTypeRef}
              category={currentCategory}
              objectLinks={cellLinks}
              repoPath={repoPath}
              candidates={candidateObjects}
              direction={activeLinkDirection === 'out' ? 'out' : 'in'}
              onLinkChange={onLinkChange}
            />
          </AnchoredPopover>
        )
      })()}
    </div>
  )
})
