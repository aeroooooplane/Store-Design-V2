import { useMemo, useState } from 'react'
import type { Asset, Layout, LayoutItem, Market, ShopType, SiStyle, Space } from '@store/shared'
import { useProject } from '../../projects/queries.ts'
import { pickableSections } from '../ModelPicker.tsx'
import { SimilarCasesPanel } from './SimilarCasesPanel.tsx'
import { caseQuery } from './case-matching.ts'
import type { CaseMatch } from './case-matching.ts'
import { planImage, transferFurniture } from './transfer-case-furniture.ts'
import type { PlanOverlay } from './transfer-case-furniture.ts'

export function DrawingUnderlay({
  overlay,
  onError,
}: {
  overlay: PlanOverlay
  onError: () => void
}) {
  const image = planImage(overlay.match)
  return image ? (
    <image
      {...image}
      pointerEvents="none"
      opacity={overlay.opacity}
      aria-label="案例叠图"
      onError={onError}
    />
  ) : null
}
interface Props {
  projectId: string
  space: Space
  shopType: ShopType
  si: SiStyle
  market?: Market | undefined
  assets: readonly Asset[]
  layout: Layout
  add: (items: LayoutItem[]) => void
  overlay: PlanOverlay | null
  show: (overlay: PlanOverlay | null) => void
  close: () => void
}
export function PlanCases(props: Props) {
  const { projectId, space, shopType, si, market, assets, layout, add, overlay, show, close } =
    props
  const project = useProject(projectId)
  const query = useMemo(() => caseQuery(space, shopType, si), [space, shopType, si])
  const models = useMemo(
    () => pickableSections(assets, si, market).flatMap((s) => s.assets),
    [assets, si, market],
  )
  const preview = useMemo(() => {
    const cache = new WeakMap<CaseMatch, ReturnType<typeof transferFurniture>>()
    return (match: CaseMatch) => {
      const hit = cache.get(match)
      if (hit) return hit
      const result = transferFurniture(match, space, layout, models)
      cache.set(match, result)
      return result
    }
  }, [space, layout, models])
  const [last, setLast] = useState<{ id: string; items: LayoutItem[]; skipped: number } | null>(
    null,
  )
  const appliedBatch = last?.items.every((i) => layout.items.includes(i)) ? last : null
  function display(match: CaseMatch | null, opacity = overlay?.opacity ?? 0.35) {
    show(match ? { match, opacity } : null)
  }
  return (
    <SimilarCasesPanel
      projectId={projectId}
      projectName={project.data?.name ?? ''}
      query={query}
      plan={{
        appliedId: appliedBatch?.id,
        overlay,
        show: display,
        close,
        available: (match) => preview(match).items.length,
        controls: (match, select) => {
          const { items, blocked, missing, placeholders } = preview(match)
          const applied = appliedBatch?.id === match.item.id ? appliedBatch : null
          const active = overlay?.match.item.id === match.item.id
          return (
            <div className="plan-case-actions">
              <div>
                <button
                  type="button"
                  aria-pressed={active}
                  onClick={() => {
                    select()
                    display(active ? null : match)
                  }}
                >
                  {active ? '隐藏叠图' : '叠图'}
                </button>
                <button
                  type="button"
                  className="primary"
                  disabled={!items.length}
                  onClick={() => {
                    select()
                    setLast({ id: match.item.id, items, skipped: missing + blocked })
                    add(items)
                  }}
                >
                  一键复刻软装
                </button>
              </div>
              {active && overlay && (
                <label>
                  透明度
                  <input
                    type="range"
                    aria-label="叠图透明度"
                    min={10}
                    max={95}
                    step={5}
                    value={Math.round((1 - overlay.opacity) * 100)}
                    onChange={(event) => display(match, 1 - Number(event.target.value) / 100)}
                  />
                  {Math.round((1 - overlay.opacity) * 100)}%
                </label>
              )}
              <p className="hint" role="status">
                {applied ? (
                  <>
                    已添加 {applied.items.length} 件，其中占位{' '}
                    {applied.items.filter((i) => i.placeholder).length} 件，跳过 {applied.skipped}{' '}
                    件。可一次撤销。
                  </>
                ) : !match.item.furniture?.length ? (
                  '暂无可复用的软装标注，可按原尺寸叠图。'
                ) : (
                  <>
                    可添加 {items.length} 件
                    {placeholders > 0 && '（含 ' + placeholders + ' 件等尺寸占位）'}。
                    {blocked > 0 && '越界、冲突或超限 ' + blocked + ' 件。'}
                    {missing > 0 && '缺尺寸且无适配模型 ' + missing + ' 件。'}
                  </>
                )}
              </p>
            </div>
          )
        },
      }}
    />
  )
}
