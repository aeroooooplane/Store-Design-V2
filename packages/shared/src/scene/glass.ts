import { distance, edges, isClockwise } from '../geometry/index.ts'
import type { Point } from '../geometry/index.ts'
import { openingPieces } from '../schemas/space.ts'
import type { Space } from '../schemas/space.ts'

type Span = [number, number]
function merge(spans: Span[]) {
  const result: Span[] = []
  for (const [s, e] of spans.sort((a, b) => a[0] - b[0])) {
    const last = result.at(-1)
    if (last && s <= last[1] + 1e-7) last[1] = Math.max(last[1], e)
    else result.push([s, e])
  }
  return result
}

// Resolve stored world coordinates against the current winding. Doorways always win.
export function glassPanes(space: Space) {
  if (!space.glassEdges?.length) return []
  const pieces = (segments: NonNullable<Space['glassEdges']>) =>
    segments.flatMap((s) => openingPieces(space, s) ?? [])
  const glass = pieces(space.glassEdges),
    gaps = pieces([...space.entrances, ...space.openEdges])
  const sign = isClockwise(space.boundary) ? 1 : -1
  return edges(space.boundary).flatMap(([a, b], edge) => {
    const size = distance(a, b)
    if (!size) return []
    const x = (b[0] - a[0]) / size,
      z = (b[1] - a[1]) / size
    const outward: Point = [sign * z, -sign * x]
    const at = (d: number): [number, number] => [a[0] + x * d, a[1] + z * d]
    const intervals = (list: typeof glass) =>
      merge(
        list
          .filter((p) => p.edge === edge)
          .map((p) => {
            const s = distance(a, p.a),
              e = distance(a, p.b)
            return [Math.min(s, e), Math.min(size, Math.max(s, e))]
          }),
      )
    let spans = intervals(glass)
    for (const [left, right] of intervals(gaps)) {
      spans = spans
        .flatMap(([s, e]): Span[] => [
          [s, Math.min(e, left)],
          [Math.max(s, right), e],
        ])
        .filter(([s, e]) => e > s)
    }
    return spans
      .filter(([s, e]) => e - s > 1e-6)
      .map(([start, end]) => ({ edge, start, end, a: at(start), b: at(end), outward }))
  })
}

// Drawing only. Keep the original solid envelope for circulation and snapping.
export function opaqueWallSpace(space: Space): Space {
  return space.glassEdges?.length
    ? {
        ...space,
        openEdges: [...space.openEdges, ...glassPanes(space).map(({ a, b }) => ({ a, b }))],
      }
    : space
}
