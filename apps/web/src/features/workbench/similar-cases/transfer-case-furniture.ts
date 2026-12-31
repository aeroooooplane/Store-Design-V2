import {
  itemsCollide,
  MAX_LAYOUT_ITEMS,
  normalizeRotation,
  obbInsidePolygon,
  placedBox,
  rotatedFootprint,
  roundM,
  validateLayout,
} from '@store/shared'
import type { Asset, Layout, LayoutItem, SimilarCase, Space } from '@store/shared'
import { nextItemId } from '../editor-state.ts'
import type { CaseMatch } from './case-matching.ts'

export type PlanOverlay = { match: CaseMatch; opacity: number }

/** The drawing pixels and the editable objects go through the same rigid alignment. */
export function planImage({ item, toCurrent }: CaseMatch) {
  const cal = item.plan.calibration
  if (!cal) return null
  const k = cal.mmPerPixel / 1000
  const [x, y] = toCurrent([0, 0])
  const [u, v] = toCurrent([1, 0])
  const [s, t] = toCurrent([0, 1])
  const origin = toCurrent([-cal.originPx[0] * k, -cal.originPx[1] * k])
  return {
    href: '/api/v1/files/' + item.plan.fileId,
    width: cal.imageSizePx[0],
    height: cal.imageSizePx[1],
    transform:
      'matrix(' + [(u - x) * k, (v - y) * k, (s - x) * k, (t - y) * k, ...origin].join(' ') + ')',
  }
}

type Furniture = NonNullable<SimilarCase['furniture']>[number]
function findModel(prop: Furniture, models: readonly Asset[]) {
  if (prop.modelId) {
    const asset = models.find((a) => a.id === prop.modelId)
    if (
      !asset?.placeable ||
      asset.retired ||
      asset.function !== prop.function ||
      (asset.category !== '软装道具' &&
        !(prop.function === 'screen' && asset.id === 'asset-2587726')) ||
      Math.abs(asset.footprint.w - prop.width) > 0.015 ||
      Math.abs(asset.footprint.d - prop.depth) > 0.015
    )
      return undefined
    return { asset, turn: 0, error: 0 }
  }
  if (prop.function === 'screen') return undefined
  let best: { asset: Asset; turn: number; error: number } | undefined
  for (const asset of models) {
    if (!asset.placeable || asset.function !== prop.function || asset.category !== '软装道具')
      continue
    // Cabinet heights describe the body. Table model heights may include display products.
    if (
      prop.height &&
      ['accessory_cabinet', 'side_cabinet', 'storage'].includes(prop.function) &&
      Math.abs(asset.footprint.h - prop.height) > 0.03
    )
      continue
    for (const turn of [0, 90]) {
      const { w, d } = rotatedFootprint(asset, turn)
      const error = Math.max(Math.abs(w - prop.width), Math.abs(d - prop.depth))
      if (error <= 0.015 && (!best || error < best.error)) best = { asset, turn, error }
    }
  }
  return best
}
export function transferFurniture(
  match: CaseMatch,
  space: Space,
  layout: Layout,
  models: readonly Asset[],
) {
  const items: LayoutItem[] = []
  let missing = 0,
    blocked = 0
  const { item, toCurrent } = match
  const available = new Map(models.map((a) => [a.id, a]))
  for (const prop of item.furniture ?? []) {
    const model = findModel(prop, models)
    if (!model && (prop.modelId || prop.function === 'screen')) {
      missing++
      continue
    }
    const height = model?.asset.footprint.h ?? prop.height
    if (!height) {
      missing++
      continue
    }
    const [x, y] = prop.center
    const [cx, cz] = toCurrent(prop.center)
    const [ax, ay] = toCurrent([x + Math.cos(prop.angle), y + Math.sin(prop.angle)])
    const rotation = normalizeRotation(
      (Math.atan2(ay - cz, ax - cx) * 180) / Math.PI + (model?.turn ?? 0),
    )
    const basis = model?.asset ?? { footprint: { w: prop.width, d: prop.depth, h: height } }
    const { w, d, h } = rotatedFootprint(basis, rotation)
    const next = { ...layout, items: [...layout.items, ...items] }
    const candidate: LayoutItem = {
      id: nextItemId(next, prop.function),
      function: prop.function,
      assetId: model?.asset.id ?? null,
      ...(prop.modelId && ['asset-2360478', 'asset-34320268'].includes(prop.modelId)
        ? { caseSymbolAssetId: prop.modelId }
        : {}),
      placeholder: !model,
      locked: false,
      name: (model?.asset.name ?? prop.name).slice(0, 100),
      cx: roundM(cx),
      cz: roundM(cz),
      rotation,
      w: roundM(w),
      d: roundM(d),
      h: roundM(h),
    }
    // A preview runs for every recommendation on each edit. Check only the new
    // furniture against the plan, without rechecking every pair of existing items.
    if (
      next.items.length >= MAX_LAYOUT_ITEMS ||
      !obbInsidePolygon(placedBox(candidate), space.boundary) ||
      next.items.some((other) => itemsCollide(candidate, other)) ||
      validateLayout(space, { ...layout, items: [candidate] }, available).some(
        (issue) => issue.severity === 'error' && issue.itemIds.includes(candidate.id),
      )
    ) {
      blocked++
      continue
    }
    items.push(candidate)
  }
  return { items, blocked, missing, placeholders: items.filter((i) => i.placeholder).length }
}
