import { useEffect, useRef, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useNavigate } from '@tanstack/react-router'
import { useTranslation } from 'react-i18next'
import { ChevronDown, ChevronRight, ExternalLink } from 'lucide-react'
import type { PublishChangeFile } from '@polenta/api-client'
import { isAppMaintainedFile } from '@polenta/types'
import { api } from '../../api'
import { FileDiffView } from '../diff/FileDiffView'
import { useToPublish, type ToPublishRepo } from './useToPublish'

/** Au-delà, les fichiers sont repliés à l'ouverture (spec §5.3). */
const COLLAPSE_ABOVE = 50

/** GH480 — « À publier » : fichiers à gauche, diffs empilés à droite (spec §5.2–5.4). Le même composant sert
 *  la vue et la fenêtre Publier. */
export function ToPublishView({ projectId }: { projectId: string }) {
  const { t } = useTranslation()
  const repos = useToPublish(projectId)
  const withFiles = repos.filter(r => (r.changes?.files.length ?? 0) > 0)
  const total = withFiles.reduce((n, r) => n + (r.changes?.files.length ?? 0), 0)
  const added = withFiles.reduce((n, r) => n + sum(r.changes!.files.map(f => f.added)), 0)
  const removed = withFiles.reduce((n, r) => n + sum(r.changes!.files.map(f => f.removed)), 0)
  const loading = repos.some(r => r.loading && !r.changes)
  const defaultOpen = (f: PublishChangeFile) => total <= COLLAPSE_ABOVE && !isAppMaintainedFile(f.path)

  // Replis décidés à la main, par fichier ; sinon la valeur par défaut ci-dessus.
  const [overrides, setOverrides] = useState<Record<string, boolean>>({})
  const [current, setCurrent] = useState<string | null>(null)
  const scrollerRef = useRef<HTMLDivElement>(null)
  const sections = useRef(new Map<string, HTMLElement>())

  const isOpen = (key: string, f: PublishChangeFile) => overrides[key] ?? defaultOpen(f)
  const setAll = (open: boolean) => {
    const next: Record<string, boolean> = {}
    for (const r of withFiles) for (const f of r.changes!.files) next[keyOf(r, f)] = open
    setOverrides(next)
  }

  function jumpTo(key: string) {
    setOverrides(o => ({ ...o, [key]: true }))
    setCurrent(key)
    sections.current.get(key)?.scrollIntoView({ block: 'start' })
  }

  // Fichier courant = dernier en-tête remonté au-dessus du haut de la zone de défilement.
  function onScroll() {
    const top = scrollerRef.current?.getBoundingClientRect().top ?? 0
    let found: string | null = null
    for (const [key, el] of sections.current) {
      if (el.getBoundingClientRect().top <= top + 8) found = key
    }
    if (found !== current) setCurrent(found)
  }

  if (!loading && total === 0) {
    return <p className="p-6 text-sm text-ink-3 italic" data-testid="to-publish-empty">{t('topublish.nothing')}</p>
  }
  if (loading) return <p className="p-6 text-sm text-ink-3 italic">{t('common.loading')}</p>

  return (
    <div className="flex flex-col h-full min-h-0" data-testid="to-publish">
      <div className="px-4 py-1.5 border-b border-edge shrink-0 flex items-center gap-3 text-xs text-ink-2">
        <span data-testid="to-publish-count">{t('topublish.fileCount', { count: total })}</span>
        <span className="text-status-success">+{added}</span>
        <span className="text-status-danger">−{removed}</span>
        <div className="flex-1" />
        <button type="button" className="btn-secondary-sm" onClick={() => setAll(true)}>{t('topublish.expandAll')}</button>
        <button type="button" className="btn-secondary-sm" onClick={() => setAll(false)}>{t('topublish.collapseAll')}</button>
      </div>
      <div className="flex flex-1 min-h-0">
        <nav className="w-72 shrink-0 border-r border-edge overflow-y-auto py-1" data-testid="to-publish-list">
          {withFiles.map(r => (
            <RepoGroup key={r.repo.repoPath} entry={r} multi={withFiles.length > 1} current={current} onPick={jumpTo} />
          ))}
        </nav>
        <div ref={scrollerRef} onScroll={onScroll} className="flex-1 min-w-0 overflow-y-auto" data-testid="to-publish-diffs">
          {withFiles.map(r => (
            <div key={r.repo.repoPath}>
              {withFiles.length > 1 && <p className="px-4 py-1 text-xs font-medium text-ink-2 bg-canvas sticky top-0 z-10">{r.repo.label ?? r.repo.name}</p>}
              {orderedFiles(r.changes!.files).map(f => (
                <FileSection key={keyOf(r, f)} projectId={projectId} entry={r} file={f} rowKey={keyOf(r, f)} open={isOpen(keyOf(r, f), f)}
                  rootRef={scrollerRef}
                  onToggle={() => setOverrides(o => ({ ...o, [keyOf(r, f)]: !isOpen(keyOf(r, f), f) }))}
                  register={el => { if (el) sections.current.set(keyOf(r, f), el); else sections.current.delete(keyOf(r, f)) }} />
              ))}
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}

function RepoGroup({ entry, multi, current, onPick }: {
  entry: ToPublishRepo; multi: boolean; current: string | null; onPick: (key: string) => void
}) {
  const { t } = useTranslation()
  const files = entry.changes!.files
  const app = files.filter(f => isAppMaintainedFile(f.path))
  const own = files.filter(f => !isAppMaintainedFile(f.path))
  return (
    <div className="mb-2">
      {multi && <p className="px-3 py-1 text-xs font-medium text-ink-2">{entry.repo.label ?? entry.repo.name}</p>}
      {[...own, ...app].map(f => {
        const key = keyOf(entry, f)
        const sub = isAppMaintainedFile(f.path) && app.length > 0 && f === app[0]
        return (
          <div key={key}>
            {sub && <p className="px-3 pt-2 pb-0.5 text-[11px] text-ink-3">{t('topublish.appFiles')}</p>}
            <button type="button" onClick={() => onPick(key)} data-testid="to-publish-row"
              className={`w-full flex items-center gap-2 px-3 py-0.5 text-left text-xs ${current === key ? 'bg-hover text-prim' : 'text-ink-2 hover:bg-hover'}`}>
              <Marker marker={f.marker} />
              <span className="flex-1 truncate font-mono" title={f.path}>{labelOf(f.path)}</span>
              <Counts added={f.added} removed={f.removed} />
            </button>
          </div>
        )
      })}
    </div>
  )
}

/** Un fichier : en-tête collant (repli, marqueur, chemin, compteurs, ouvrir), diff chargé au défilement. */
function FileSection({ projectId, entry, file, rowKey, open, rootRef, onToggle, register }: {
  projectId: string; entry: ToPublishRepo; file: PublishChangeFile; rowKey: string; open: boolean
  rootRef: { current: HTMLDivElement | null }; onToggle: () => void; register: (el: HTMLElement | null) => void
}) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const ref = useRef<HTMLDivElement | null>(null)
  const [near, setNear] = useState(false)
  useEffect(() => { if (ref.current) register(ref.current); return () => register(null) }, [rowKey]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const el = ref.current
    if (!el || near) return
    const io = new IntersectionObserver(([e]) => { if (e?.isIntersecting) setNear(true) }, { root: rootRef.current, rootMargin: '600px 0px' })
    io.observe(el)
    return () => io.disconnect()
  }, [rootRef, near])

  const repoPath = entry.repo.repoPath
  const base = entry.changes?.base ?? null
  const diff = useQuery({
    queryKey: ['sync:publish-diff', repoPath, file.path, base],
    queryFn: () => api.sync.diffElement(repoPath, file.path, base, null),
    enabled: open && near,
    refetchInterval: 3000,
  })

  return (
    <div ref={ref} data-testid="to-publish-section" data-file={file.path} className="border-b border-edge">
      <div className="sticky top-0 z-[5] flex items-center gap-2 px-3 py-1 bg-surface border-b border-edge-subtle text-xs">
        <button type="button" onClick={onToggle} className="text-ink-3" aria-expanded={open} data-testid="to-publish-toggle"
          aria-label={open ? t('topublish.collapse') : t('topublish.expand')}>
          {open ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
        </button>
        <Marker marker={file.marker} />
        <span className="font-mono truncate text-ink" title={file.path}>{labelOf(file.path)}</span>
        <span className="font-mono text-ink-3 truncate hidden md:inline">{file.path}</span>
        <div className="flex-1" />
        <Counts added={file.added} removed={file.removed} />
        <button type="button" className="flex items-center gap-1 text-prim hover:underline shrink-0"
          onClick={() => navigate({ to: '/diff', search: { projectId, repoPath, filepath: file.path, commitSha: undefined } })}>
          <ExternalLink size={12} />{t('topublish.open')}
        </button>
      </div>
      {open && (
        near
          ? <div className="h-[min(60vh,560px)]">
              <FileDiffView repoPath={repoPath} filepath={file.path} contents={diff.data} isLoading={diff.isLoading} showPath={false} />
            </div>
          : <div className="h-[120px]" />
      )}
    </div>
  )
}

function Marker({ marker }: { marker: PublishChangeFile['marker'] }) {
  const tone = marker === 'A' ? 'text-status-success' : marker === 'D' ? 'text-status-danger' : 'text-status-warning'
  return <span className={`font-mono font-semibold w-3 text-center ${tone}`}>{marker}</span>
}

function Counts({ added, removed }: { added: number | null; removed: number | null }) {
  if (added === null && removed === null) return <span className="text-ink-3 shrink-0">bin</span>
  return (
    <span className="shrink-0 font-mono">
      <span className="text-status-success">+{added ?? 0}</span>{' '}<span className="text-status-danger">−{removed ?? 0}</span>
    </span>
  )
}

const keyOf = (entry: ToPublishRepo, f: PublishChangeFile) => `${entry.repo.repoPath}\u0000${f.path}`
const sum = (xs: Array<number | null>) => xs.reduce<number>((n, x) => n + (x ?? 0), 0)
/** Fichiers propres d'abord, fichiers de l'application en fin de repo. */
const orderedFiles = (files: PublishChangeFile[]) => [
  ...files.filter(f => !isAppMaintainedFile(f.path)),
  ...files.filter(f => isAppMaintainedFile(f.path)),
]
/** Identifiant d'un objet (`requirements/SYS-0003.yaml` → `SYS-0003`), sinon le chemin. */
const labelOf = (p: string) => {
  const m = /^(?:requirements|tests)\/([^/]+)\.ya?ml$/i.exec(p)
  return m ? m[1]! : p
}
