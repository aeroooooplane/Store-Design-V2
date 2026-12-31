import { useEffect, useRef, useState } from 'react'
import { SlidersHorizontal, X } from 'lucide-react'
import { useQuery } from '@tanstack/react-query'
import { LayoutSchema, MARKET_LABELS, SHOP_TYPE_LABELS, type Project } from '@store/shared'
import './history-filters.css'

export const initialFilters = { market: '', siStyle: '', shopType: '' }
const groups = [
  ['market', '地区', MARKET_LABELS],
  ['siStyle', 'SI', { 'SI1.0': 'SI1.0', 'SI2.0': 'SI2.0' }],
  ['shopType', '铺型', { side_hall: '边厅', island: '中岛', zone: '专区' }],
] as const
export function filterHistory(items: Project[], filters: typeof initialFilters) {
  return items.filter((p) => groups.every(([key]) => !filters[key] || filters[key] === p[key]))
}

export function HistoryFilters({
  value,
  onChange,
}: {
  value: typeof initialFilters
  onChange: (v: typeof initialFilters) => void
}) {
  const [open, setOpen] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const count = Object.values(value).filter(Boolean).length
  useEffect(() => {
    if (!open) return
    function outside(e: Event) {
      if (!root.current?.contains(e.target as Node)) setOpen(false)
    }
    function escape(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        setOpen(false)
        trigger.current?.focus()
      }
    }
    document.addEventListener('pointerdown', outside)
    document.addEventListener('focusin', outside)
    document.addEventListener('keydown', escape)
    return () => {
      document.removeEventListener('pointerdown', outside)
      document.removeEventListener('focusin', outside)
      document.removeEventListener('keydown', escape)
    }
  }, [open])
  return (
    <div className="history-filter" ref={root}>
      <button
        type="button"
        ref={trigger}
        className="with-icon history-trigger"
        aria-label="筛选"
        aria-expanded={open}
        data-active={!!count}
        onClick={() => setOpen(!open)}
      >
        <SlidersHorizontal size={15} />
        筛选{count > 0 && <b>{count}</b>}
      </button>
      {open && (
        <div className="history-popup" role="group" aria-label="历史项目筛选">
          <div className="history-popup-head">
            <button type="button" disabled={!count} onClick={() => onChange(initialFilters)}>
              重置
            </button>
            <button
              type="button"
              aria-label="收起筛选"
              onClick={() => {
                setOpen(false)
                trigger.current?.focus()
              }}
            >
              <X size={16} />
            </button>
          </div>
          {groups.map(([key, title, values]) => (
            <div key={key} role="group" aria-label={title} className="history-options">
              <strong>{title}</strong>
              {Object.entries({ '': '全部', ...values }).map(([k, label]) => (
                <button
                  type="button"
                  key={k}
                  aria-pressed={value[key] === k}
                  onClick={() => onChange({ ...value, [key]: k })}
                >
                  {label}
                </button>
              ))}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

type Snapshot = {
  nodes: { id: string; parentId: string | null; layout: unknown; hidden: boolean }[]
  draft: { baseNodeId: string; layout: unknown } | null
}
export function currentPlan({ nodes, draft }: Snapshot) {
  const hidden = new Set<string>()
  let last
  for (const n of nodes) {
    if (n.id === draft?.baseNodeId && n.layout && !n.hidden)
      return { id: n.id, layout: draft.layout }
    if (n.hidden || (n.parentId && hidden.has(n.parentId))) hidden.add(n.id)
    else if (n.layout) last = n
  }
  return last
}
export function confirmed(
  layout: unknown,
  records: { action: string; detail: { layout: unknown } }[],
) {
  const review = records.find((r) => r.action !== 'align')
  return (
    review?.action === 'confirm' &&
    JSON.stringify(LayoutSchema.parse(review.detail.layout)) ===
      JSON.stringify(LayoutSchema.parse(layout))
  )
}
export function useHistoryConfirmations(enabled: boolean) {
  return useQuery({
    queryKey: ['projects', 'history-confirmations'],
    enabled,
    staleTime: 0,
    refetchOnMount: 'always',
    retry: 1,
    queryFn: async ({ signal }) => {
      const url = new URL('/api/v1/projects/history/confirmations', window.location.origin)
      const res = await fetch(
        new Request(url, {
          signal,
          cache: 'no-store',
        }),
      )
      if (!res.ok) throw Error('无法读取确认状态')
      return (await res.json()) as string[]
    },
    select: (ids) => new Set(ids),
  })
}
export function HistoryTags({
  project,
  confirmed,
}: {
  project: Project
  confirmed: boolean | undefined
}) {
  return (
    <>
      <span className="tag">{SHOP_TYPE_LABELS[project.shopType].replace(/店$/, '')}</span>
      <span
        className={confirmed ? 'tag history-confirmed' : 'tag'}
        title="按当前方案与最近审核记录判断"
      >
        {confirmed === undefined ? '读取失败' : confirmed ? '已确认' : '未确认'}
      </span>
    </>
  )
}
