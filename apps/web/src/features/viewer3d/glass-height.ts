import { distance, facadePlanSpans, glassPanes } from '@store/shared'
import type { Point, ShopType, Space } from '@store/shared'

// In plan order: face A, optional corner connectors, face B. A double
// frontage has one common lintel, even when interrupted in the middle.
function lintels(space: Space, shop: ShopType) {
  const config = space.facade
  if (!config || shop !== 'side_hall') return []
  const spans = facadePlanSpans(space, shop)
  return spans.map(({ a, b }, i) => {
    let top = space.height
    if (!('kind' in config)) top = config.clearHeight
    else if (config.kind === 'corner') {
      const [first, last] = config.faces
      top =
        i === 0
          ? first.clearHeight
          : i === spans.length - 1
            ? last.clearHeight
            : Math.max(first.clearHeight, last.clearHeight)
    } else if (config.kind === 'double')
      top = Math.max(...config.openings.map((o) => o.clearHeight))
    return { a, b, top: Math.min(space.height, top) }
  })
}

const EPS = 1e-6
function cuts(a: Point, b: Point, spans: ReturnType<typeof lintels>) {
  const length = distance(a, b)
  if (length < EPS) return []
  const dx = (b[0] - a[0]) / length,
    dz = (b[1] - a[1]) / length
  const project = (p: Point) => (p[0] - a[0]) * dx + (p[1] - a[1]) * dz
  const offset = (p: Point) => Math.abs((p[0] - a[0]) * dz - (p[1] - a[1]) * dx)
  return spans.flatMap((s) => {
    if (offset(s.a) > 0.001 || offset(s.b) > 0.001) return []
    const x = project(s.a),
      y = project(s.b)
    const start = Math.max(0, Math.min(x, y)),
      end = Math.min(length, Math.max(x, y))
    return end - start > EPS ? [{ start, end, top: s.top }] : []
  })
}

/** A single transom must clear the lowest lintel overlapping its width. */
export function glassTopAt(space: Space, shopType: ShopType, a: Point, b: Point): number {
  return cuts(a, b, lintels(space, shopType)).reduce((h, c) => Math.min(h, c.top), space.height)
}

export function roomGlassSections(space: Space, shopType: ShopType, visible: boolean) {
  const panes = glassPanes(space)
  const spans = visible && panes.length ? lintels(space, shopType) : []
  return panes.flatMap(({ a, b, outward }) => {
    const ranges = cuts(a, b, spans)
    if (!ranges.length) return [{ a, b, outward, top: space.height }]
    const length = distance(a, b)
    const point = (t: number): Point => [
      a[0] + ((b[0] - a[0]) * t) / length,
      a[1] + ((b[1] - a[1]) * t) / length,
    ]
    const stops = [0, length, ...ranges.flatMap((r) => [r.start, r.end])].sort((x, y) => x - y)
    return stops.slice(1).flatMap((end, i) => {
      const start = stops[i]!
      if (end - start < EPS) return []
      const mid = (start + end) / 2
      const top = ranges.reduce(
        (h, r) => (mid >= r.start && mid <= r.end ? Math.min(h, r.top) : h),
        space.height,
      )
      return [{ a: point(start), b: point(end), outward, top }]
    })
  })
}
