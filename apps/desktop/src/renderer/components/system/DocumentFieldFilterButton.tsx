import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Filter } from 'lucide-react'
import { FilterOptionsToggle } from '../FilterOptionsToggle'
import { EMPTY_COLUMN_FILTER, type ColumnFilter, type ColumnFilters } from '../grid/columnFilters'
import type { DocumentFilterField } from './documentFieldFilters'

/**
 * GH499 — bouton « Filtrer par champ » de la Vue Document et sa popup : une case par champ (champs
 * affichés puis non affichés) ; case cochée = saisie + options casse / mot entier / regex, comme le
 * filtre de colonne de la Vue Tableau. Pastille = nombre de filtres actifs.
 */
export function DocumentFieldFilterButton({ fields, shownKeys, filters, activeCount, onSet, onRemove, onClear }: {
  fields: readonly DocumentFilterField[]
  /** Champs affichés dans le Document (en-tête de carte compris). */
  shownKeys: ReadonlySet<string>
  filters: ColumnFilters
  activeCount: number
  onSet: (key: string, next: ColumnFilter) => void
  onRemove: (key: string) => void
  onClear: () => void
}) {
  const { t } = useTranslation()
  const [open, setOpen] = useState(false)
  const [pos, setPos] = useState<{ top: number; right: number } | null>(null)
  const [focusKey, setFocusKey] = useState<string | null>(null)
  const buttonRef = useRef<HTMLButtonElement>(null)
  const popupRef = useRef<HTMLDivElement>(null)

  useLayoutEffect(() => {
    if (!open || !buttonRef.current) return
    const r = buttonRef.current.getBoundingClientRect()
    setPos({ top: r.bottom + 4, right: Math.max(8, window.innerWidth - r.right) })
  }, [open])

  // Clic à l'extérieur, ou `Échap` hors d'une saisie : fermeture, filtres gardés.
  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => {
      const target = e.target as Node
      if (popupRef.current?.contains(target) || buttonRef.current?.contains(target)) return
      setOpen(false)
    }
    // Consommé : sinon il atteint l'écouteur `window` de la vue, qui efface le filtre global.
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      e.preventDefault()
      e.stopPropagation()
      setOpen(false)
    }
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  const shown = fields.filter(f => shownKeys.has(f.key))
  const hidden = fields.filter(f => !shownKeys.has(f.key))
  const hasFilters = Object.keys(filters).length > 0

  const renderField = (f: DocumentFilterField) => {
    const current = filters[f.key]
    return (
      <div key={f.key} data-testid={`document-filter-field-${f.key}`}>
        <label className="flex items-center gap-2 text-xs text-ink cursor-pointer hover:bg-hover px-1 py-0.5 rounded">
          <input
            type="checkbox"
            checked={!!current}
            onChange={e => {
              if (e.target.checked) {
                onSet(f.key, EMPTY_COLUMN_FILTER)
                setFocusKey(f.key)
              } else onRemove(f.key)
            }}
            className="h-3 w-3 accent-ink"
          />
          <span>{f.label}</span>
        </label>
        {current && (
          <div className="pl-6 pr-1 pt-1 pb-1.5 space-y-1">
            <div className="flex items-center gap-1">
              <input
                autoFocus={focusKey === f.key}
                value={current.text}
                onChange={e => onSet(f.key, { ...current, text: e.target.value })}
                onKeyDown={e => {
                  if (e.key !== 'Escape') return
                  // Vide le texte sans fermer la popup ni une modale hôte (GH33).
                  e.preventDefault()
                  e.stopPropagation()
                  e.nativeEvent.stopImmediatePropagation()
                  onSet(f.key, { ...current, text: '' })
                }}
                placeholder={t('common.filterPlaceholder')}
                className="flex-1 min-w-0 text-xs bg-transparent text-ink border border-edge rounded px-2 py-1 outline-none"
                data-testid="document-filter-input"
              />
              {current.text && (
                <button type="button" onClick={() => onSet(f.key, { ...current, text: '' })} className="text-ink-3 hover:text-ink text-xs">
                  ✕
                </button>
              )}
            </div>
            <FilterOptionsToggle options={current.options} onChange={options => onSet(f.key, { ...current, options })} />
          </div>
        )}
      </div>
    )
  }

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        onClick={() => setOpen(v => !v)}
        title={t('system.fieldConfig.fieldFilterTitle')}
        data-testid="document-filter-button"
        data-active={activeCount > 0 ? '' : undefined}
        className={[
          'relative p-1 rounded hover:bg-hover',
          activeCount > 0 ? 'text-status-info' : 'text-ink-3 hover:text-ink',
        ].join(' ')}
      >
        <Filter size={14} />
        {activeCount > 0 && (
          <span
            className="absolute -top-1 -right-1 min-w-[14px] h-[14px] px-0.5 rounded-full bg-status-info-solid text-status-info-fg text-[9px] leading-[14px] text-center"
            data-testid="document-filter-count"
          >
            {activeCount}
          </span>
        )}
      </button>
      {open && pos && (
        <div
          ref={popupRef}
          data-testid="document-filter-popup"
          style={{ position: 'fixed', top: pos.top, right: pos.right, maxHeight: `calc(100vh - ${pos.top + 16}px)` }}
          className="z-50 w-72 flex flex-col bg-surface border border-edge rounded-lg shadow-xl p-3"
          // GH416 — composant flottant : ni `mousedown` ni `click` ne remontent aux menus ouverts.
          onMouseDown={e => e.stopPropagation()}
          onClick={e => e.stopPropagation()}
        >
          <p className="text-sm font-semibold text-ink mb-2">{t('system.fieldConfig.fieldFilterTitle')}</p>
          <div className="overflow-y-auto min-h-0 space-y-0.5">
            {shown.map(renderField)}
            {hidden.length > 0 && (
              <p className="text-xs text-ink-3 font-medium pt-2 mt-1 mb-1 border-t border-edge" data-testid="document-filter-hidden">
                {t('system.fieldConfig.fieldFilterHidden')}
              </p>
            )}
            {hidden.map(renderField)}
          </div>
          <div className="flex justify-end pt-2 mt-2 border-t border-edge">
            <button
              type="button"
              onClick={onClear}
              disabled={!hasFilters}
              className="text-xs px-2 py-1 rounded border border-edge text-ink hover:bg-hover disabled:opacity-40 disabled:cursor-default"
              data-testid="document-filter-clear"
            >
              {t('system.fieldConfig.fieldFilterClear')}
            </button>
          </div>
        </div>
      )}
    </>
  )
}
