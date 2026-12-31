import type { Fixture } from '../schemas/layout.ts'
import type { Point } from '../geometry/types.ts'
import { distance } from '../geometry/polygon.ts'
import { fixtureOutline, fixtureOutlineProblem } from './outline.ts'

export type ArcPoints = readonly [Point, Point, Point]
const tau = 2 * Math.PI
const positive = (a: number) => (a + tau) % tau
export function arcCircle([a, b, c]: ArcPoints):
  { error: string } | { center: Point; radius: number; start: number; via: number; sweep: number } {
  const x = b[0] - a[0],
    y = b[1] - a[1],
    u = c[0] - a[0],
    v = c[1] - a[1]
  const det = 2 * (x * v - y * u)
  if (Math.min(distance(a, b), distance(b, c), distance(a, c)) < 0.01)
    return { error: '三点不能重合或相距不足 10 mm。' } as const
  if (Math.abs(det) < 0.002 * distance(a, c)) return { error: '三点共线，请移动弧上点。' } as const
  const m = x * x + y * y,
    n = u * u + v * v
  const center: Point = [a[0] + (v * m - y * n) / det, a[1] + (x * n - u * m) / det]
  const radius = distance(center, a)
  if (!Number.isFinite(radius) || radius > 1000) return { error: '半径无效，请增大弧度。' } as const
  const angle = (p: Point) => Math.atan2(p[1] - center[1], p[0] - center[0])
  const start = angle(a),
    mid = positive(angle(b) - start),
    end = positive(angle(c) - start)
  return {
    center,
    radius,
    start,
    via: mid < end ? mid : mid - tau,
    sweep: mid < end ? end : end - tau,
  }
}

// Two matched concentric runs. Keeping the picked point at the middle
// index lets old layout readers render the same footprint without metadata.
export function buildArcFixture(
  seed: Fixture,
  points: ArcPoints,
  offset: number,
): { fixture: Fixture } | { error: string } {
  const circle = arcCircle(points)
  if ('error' in circle) return circle
  const { center, radius, start, via, sweep } = circle
  if (!Number.isFinite(offset) || Math.abs(offset) < 0.01)
    return { error: '偏移距离至少为 10 mm。' }
  const inner = Math.min(radius, radius + offset)
  if (inner <= 0.01) return { error: '向内偏移需小于圆弧半径。' }
  const count = Math.min(
    15,
    Math.floor((inner * Math.min(Math.abs(via), Math.abs(sweep - via))) / 0.011),
  )
  if (count < 2 || Math.max(Math.abs(via), Math.abs(sweep - via)) / count > 0.35)
    return { error: '弧段过短或半径过小，请调整弧上点或偏移距离。' }
  const run = (r: number) =>
    Array.from({ length: 2 * count + 1 }, (_, i): Point => {
      const t =
        start + (i <= count ? (via * i) / count : via + ((sweep - via) * (i - count)) / count)
      return [center[0] + r * Math.cos(t), center[1] + r * Math.sin(t)]
    })
  const ring = run(radius).concat(run(radius + offset).reverse())
  const error = fixtureOutlineProblem(ring)
  if (error) return { error }
  const xs = ring.map((p) => p[0]),
    ys = ring.map((p) => p[1])
  const w = Math.max(...xs) - Math.min(...xs),
    d = Math.max(...ys) - Math.min(...ys)
  if (Math.max(w, d) > 50) return { error: '圆弧超出 50 m 范围。' }
  const cx = Math.min(...xs) + w / 2,
    cz = Math.min(...ys) + d / 2
  const norm = (n: number) => Math.max(-0.5, Math.min(0.5, n))
  return {
    fixture: {
      ...seed,
      cx,
      cz,
      w,
      d,
      rotation: 0,
      outline: ring.map(([x, y]) => [norm((x - cx) / w), norm((y - cz) / d)]),
    },
  }
}

export function readArcFixture(f: Fixture) {
  const n = (f.outline?.length ?? 0) / 2
  if (n < 5 || n % 2 !== 1) return null
  const p = fixtureOutline(f)
  const points: ArcPoints = [p[0]!, p[(n - 1) / 2]!, p[n - 1]!]
  const c = arcCircle(points)
  if ('error' in c) return null
  const offset = distance(c.center, p.at(-1)!) - c.radius
  if (Math.abs(offset) < 0.00999) return null
  for (let i = 0; i < n; i++) {
    const a = p[i]!,
      b = p[p.length - i - 1]!
    if (
      Math.abs(distance(a, c.center) - c.radius) > 0.0001 ||
      Math.abs(distance(b, c.center) - c.radius - offset) > 0.0001 ||
      Math.abs(distance(a, b) - Math.abs(offset)) > 0.0001
    )
      return null
  }
  return { points, offset, ...c }
}
