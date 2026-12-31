import { distance, ledCount, ledMiddle, ledAt, ledWidth, makeLed, moduleSize } from '@store/shared'
import type { LedFace, LayoutItem, Point } from '@store/shared'

export type LedGrab = {
  start: Point
  point: Point
  ray?: { origin: Point; direction: Point; y: number; dy: number }
}
type Run = { face: LedFace; start: number }
const joins = (a: LedFace, b: LedFace) => distance(a.at(a.length), b.at(0)) < 0.002
// The pointer may only select occupied faces and their immediate neighbours.
// Additional faces are used only when the continuous screen wraps past an end.
function runsFor(active: LedFace, faces: LedFace[]): Run[] {
  const straight = faces.filter((f) => !f.corner)
  const runs: Run[] = []
  let start = 0
  for (const name of active.face.split('-')) {
    const face = straight.find((f) => f.host === active.host && f.face === name)
    if (!face) return []
    runs.push({ face, start })
    start += face.length
  }
  for (const face of straight) {
    if (
      runs.some((r) => r.face === face) ||
      (face.host !== active.host && !(face.arc || active.arc))
    )
      continue
    if (joins(face, active)) runs.push({ face, start: -face.length })
    else if (joins(active, face)) runs.push({ face, start: active.length })
  }
  return runs
}
// A 3D drag intersects the visible vertical faces, independent of the floor horizon.
function hit(run: Run, grab: LedGrab) {
  const { face, start } = run
  if (!grab.ray) {
    const p = ledAt(face, grab.point)
    return { u: start + p.at, gap: p.gap }
  }
  const {
    origin: [x, z],
    direction: [dx, dz],
    y,
    dy,
  } = grab.ray
  const n = face.arc ? 96 : 1
  let best = Infinity,
    u = 0
  let a = face.at(0)
  for (let i = 1; i <= n; i++) {
    const b = face.at((face.length * i) / n),
      tx = b[0] - a[0],
      tz = b[1] - a[1]
    const det = dx * tz - dz * tx
    if (det > 1e-8) {
      const t = ((a[0] - x) * tz - (a[1] - z) * tx) / det
      const k = ((a[0] - x) * dz - (a[1] - z) * dx) / det
      if (
        t > 0 &&
        t < best &&
        k >= -1e-6 &&
        k <= 1.000001 &&
        y + t * dy >= -0.1 &&
        y + t * dy <= face.height + 0.1
      ) {
        best = t
        u = start + (face.length * (i - 1 + k)) / n
      }
    }
    a = b
  }
  return { u, gap: best }
}

export function dragLed(original: LayoutItem, faces: LedFace[], grab: LedGrab) {
  const led = original.led
  if (!led || original.locked) return null
  const active = faces.find((f) => f.host === led.host && f.face === led.face)
  if (!active) return null
  const runs = runsFor(active, faces)
  const target = runs
    .map((run) => ({ run, ...hit(run, grab) }))
    .filter((h) => Number.isFinite(h.gap))
    .sort((a, b) => a.gap - b.gap)[0]
  if (!target) return null
  const step = moduleSize(led.horizontal)[0]
  const anchor = ledAt(active, grab.start).at
  const start = led.offset + target.u - anchor
  const place = (face: LedFace, offset: number, left = 0) => {
    const next = makeLed(
      face,
      original.id,
      { ...led, offset, left, bottom: original.elevation },
      original,
    )
    return next?.led?.columns === led.columns &&
      next.led.rows === led.rows &&
      next.led.left === left
      ? next
      : null
  }
  const ordered = [...runs].sort((a, b) => a.start - b.start)
  // Resolve the first occupied face, then spend the remaining columns in path order.
  let fallback: LayoutItem | null = null
  for (const a of ordered) {
    const joint = a.start + a.face.length
    const desired = Math.round((joint - start) / step)
    if (desired <= 0 || desired >= led.columns || desired > ledCount(a.face.length, step)) continue
    const paths = faces.filter(
      (f) => f.host === a.face.host && f.corner && f.face.startsWith(a.face.face + '-'),
    )
    for (const path of paths) {
      const last = path.folds?.at(-1) ?? path.corner
      const middle = ledMiddle(path, step).reduce((sum, m) => sum + m.columns, 0)
      const capacity = ledCount(path.length - last, step)
      const right = led.columns - desired - middle
      if (right < 1) continue
      if (right <= capacity) {
        const next = place(path, 0, desired)
        if (next) return next
      } else if (capacity > 0) {
        const edge = place(path, 0, led.columns - middle - capacity)
        if (edge) fallback = edge
      }
    }
  }
  if (fallback) return fallback
  const run = target.run
  return place(run.face, start - run.start) ?? (active.corner ? null : place(active, start))
}

export function stepLed(item: LayoutItem, faces: LedFace[], direction: -1 | 1) {
  const l = item.led
  if (!l) return null
  const active = faces.find((f) => f.host === l.host && f.face === l.face)
  if (!active) return null
  const width = ledWidth(l),
    step = moduleSize(l.horizontal)[0]
  const centre = l.offset + width / 2
  const next = dragLed(item, faces, {
    start: active.at(centre),
    point: active.at(Math.max(0, Math.min(active.length, centre + direction * step))),
  })
  if (
    !next?.led ||
    (next.led.host === l.host &&
      next.led.face === l.face &&
      Math.abs(next.led.offset - l.offset) < 0.0001)
  )
    return null
  return next
}

// Explicit extension fills the gap to the next corner. Unlike dragging it adds columns.
export function extendLed(item: LayoutItem, faces: LedFace[], direction: -1 | 1) {
  const l = item.led
  if (!l || item.locked) return null
  const active = faces.find((f) => f.host === l.host && f.face === l.face)
  if (!active || active.arc) return null
  const path = faces.find(
    (f) =>
      f.host === l.host &&
      f.face.split('-').length === l.face.split('-').length + 1 &&
      (direction === 1 ? f.face.startsWith(l.face + '-') : f.face.endsWith('-' + l.face)),
  )
  if (!path) return null
  const step = moduleSize(l.horizontal)[0]
  const fixed = (face: LedFace) => ledMiddle(face, step).reduce((sum, m) => sum + m.columns, 0)
  const first = direction === -1 ? 1 : l.left || ledCount(active.length - l.offset, step)
  const last =
    direction === 1
      ? 1
      : l.left
        ? l.columns - l.left - fixed(active)
        : ledCount(l.offset + ledWidth(l), step)
  const columns = first + fixed(path) + last
  const next = makeLed(path, item.id, { ...l, left: first, columns, bottom: item.elevation }, item)
  return next?.led?.columns === columns && next.led.left === first ? next : null
}
export function trimLed(item: LayoutItem, faces: LedFace[], direction: -1 | 1) {
  const l = item.led
  if (!l || !l.left || item.locked) return null
  const active = faces.find((f) => f.host === l.host && f.face === l.face)
  if (!active) return null
  const key = (direction === 1 ? l.face.split('-').slice(0, -1) : l.face.split('-').slice(1)).join(
    '-',
  )
  const face = faces.find((f) => f.host === l.host && f.face === key)
  if (!face) return null
  const step = moduleSize(l.horizontal)[0]
  const middle = ledMiddle(active, step)
  const right = l.columns - l.left - middle.reduce((sum, m) => sum + m.columns, 0)
  const left = direction === 1 ? l.left : ledCount(face.corner, step)
  const columns = direction === 1 ? l.columns - right : l.columns - l.left
  return makeLed(
    face,
    item.id,
    { ...l, left, columns, offset: direction === 1 ? l.offset : 0, bottom: item.elevation },
    item,
  )
}
