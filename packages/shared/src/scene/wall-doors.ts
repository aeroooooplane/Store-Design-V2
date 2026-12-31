import { glassPanes } from './glass.ts'
import { z } from 'zod'
import type { Point } from '../geometry/types.ts'
import { distance, edges, isClockwise } from '../geometry/polygon.ts'
import { fixtureOutline } from '../fixtures/outline.ts'
import { openingPieces } from '../schemas/space.ts'
import type { Space } from '../schemas/space.ts'
import type { Fixture } from '../schemas/layout.ts'
import { WALL_THICKNESS_M } from '../scene/walls.ts'

export const WallDoorSchema = z
  .object({
    id: z.string().min(1).max(64),
    kind: z.enum(['fire', 'access', 'glass']),
    closed: z.boolean().optional(),
    // Active size stays in height. Store just the other preset, per door, on first switch.
    accessProfile: z
      .object({
        mode: z.enum(['high', 'low']),
        otherHeight: z.number().positive().max(20),
      })
      .optional(),
    fixtureId: z.string().min(1).max(64).nullable(),
    edge: z.number().int().nonnegative(),
    offset: z.number().min(0),
    width: z.number().positive().max(20),
    height: z.number().positive().max(20),
    sill: z.number().min(0).max(20),
    leaves: z.union([z.literal(1), z.literal(2)]),
    hinge: z.enum(['left', 'right']),
    swing: z.enum(['out', 'in']),
    angle: z.number().min(1).max(90),
  })
  .refine((d) => d.kind === 'access' || d.sill === 0, '通行门洞必须落地')
export type WallDoor = z.infer<typeof WallDoorSchema>
// Older drawings had no explicit pose. Keep an explicit open choice, including during relocation.
export function isDoorClosed(door: WallDoor) {
  return door.closed ?? door.kind !== 'glass'
}
const accessDefaults = { high: 2.1, low: 0.9 }
export function accessMode(d: WallDoor) {
  // Classify older hand-sized doors without rewriting their measurements.
  return (
    d.accessProfile?.mode ??
    (d.height < (accessDefaults.high + accessDefaults.low) / 2 ? 'low' : 'high')
  )
}
export function resizeDoorHeight(d: WallDoor, height: number): WallDoor {
  if (d.kind !== 'access' || d.accessProfile) return { ...d, height }
  const mode = accessMode(d)
  return {
    ...d,
    height,
    accessProfile: {
      mode,
      otherHeight: mode === 'high' ? accessDefaults.low : accessDefaults.high,
    },
  }
}
export function switchAccessHeight(d: WallDoor, mode: 'high' | 'low'): WallDoor {
  if (d.kind !== 'access' || accessMode(d) === mode) return d
  return {
    ...d,
    height: d.accessProfile?.otherHeight ?? accessDefaults[mode],
    accessProfile: { mode, otherHeight: d.height },
  }
}

export const doorNames = { fire: '消防门', access: '强弱电箱检修门', glass: '玻璃门' }
export const doorKinds = ['fire', 'access', 'glass'] as const

type Host = {
  fixtureId: string | null
  edge: number
  a: Point
  u: Point
  n: Point
  length: number
  height: number
  depth: number
  glass: [number, number][]
  gaps: [number, number][]
}
const at = (p: Point, u: Point, k: number): Point => [p[0] + u[0] * k, p[1] + u[1] * k]
const projection = (p: Point, a: Point, u: Point) => (p[0] - a[0]) * u[0] + (p[1] - a[1]) * u[1]
const mm = (n: number) => Math.round(n * 1000) / 1000

// Geometry is measured from the left jamb as seen from the selected face.
// X points right, Z towards the observer. Store the edge, not a baked world transform.
export function doorHosts(space: Space, fixtures: readonly Fixture[] = []) {
  const hosts: Host[] = []
  const panes = glassPanes(space)
  function add(poly: Point[], f?: Fixture) {
    const forward = isClockwise(poly) !== !!f
    edges(poly).forEach(([p, q], edge) => {
      const a = forward ? p : q,
        b = forward ? q : p,
        length = distance(a, b)
      if (length < 0.05) return
      const u: Point = [(b[0] - a[0]) / length, (b[1] - a[1]) / length],
        n: Point = [-u[1], u[0]]
      const depth = f ? Math.max(...poly.map((v) => -projection(v, a, n))) : WALL_THICKNESS_M
      const gaps: [number, number][] = []
      if (!f)
        for (const open of [...space.openEdges, ...space.entrances]) {
          for (const piece of openingPieces(space, open) ?? []) {
            if (
              Math.abs(projection(piece.a, a, n)) > 0.001 ||
              Math.abs(projection(piece.b, a, n)) > 0.001
            )
              continue
            const x = projection(piece.a, a, u),
              y = projection(piece.b, a, u)
            gaps.push([Math.min(x, y), Math.max(x, y)])
          }
        }
      hosts.push({
        fixtureId: f?.id ?? null,
        edge,
        a,
        u,
        n,
        length,
        depth,
        height: f?.h ?? space.height,
        glass: f
          ? []
          : panes
              .filter((p) => p.edge === edge)
              .map((p) => {
                const left = projection(p.a, a, u),
                  right = projection(p.b, a, u)
                return [Math.min(left, right), Math.max(left, right)] as [number, number]
              }),
        gaps,
      })
    })
  }
  add(space.boundary)
  for (const f of fixtures) add(fixtureOutline(f), f)
  return hosts
}

type DoorLayout = {
  doors?: readonly WallDoor[] | undefined
  fixtures?: readonly Fixture[] | undefined
}
const matches = (h: Pick<Host, 'fixtureId' | 'edge'>, d: WallDoor) =>
  h.fixtureId === d.fixtureId && h.edge === d.edge

// A door belongs to the layout. The underlying wall, glass and existing entrances stay in the space.
function containsDoor([l, r]: [number, number], d: WallDoor) {
  return d.offset >= l - 0.0005 && d.offset + d.width <= r + 0.0005
}
export function doorBacking(h: Host, d: WallDoor) {
  if (h.fixtureId !== null) return 'fixture'
  if (h.gaps.some((span) => containsDoor(span, d))) return 'opening'
  if (h.glass.some((span) => containsDoor(span, d))) return 'glass'
  return 'wall'
}
export function doorError(d: WallDoor, space: Space, layout: DoorLayout) {
  if (!WallDoorSchema.safeParse(d).success) return '请检查门扇、离地和尺寸。'
  const h = doorHosts(space, layout.fixtures).find((x) => matches(x, d))
  if (!h) return '原墙段已不存在，请重新定位。'
  if (d.offset + d.width > h.length + 0.0005) return '净宽与偏移之和超出墙段。'
  if (d.sill + d.height > h.height + 0.0005) return '门顶超出墙高。'
  const overlaps = ([a, b]: [number, number]) =>
    d.offset < b - 0.0005 && d.offset + d.width > a + 0.0005
  if (d.kind === 'glass' && h.glass.some(overlaps) && doorBacking(h, d) !== 'glass')
    return '玻璃门不能跨越玻璃与实墙或入口的交界，请调整净宽或偏移。'
  if (h.gaps.some(overlaps) && !(d.kind === 'glass' && doorBacking(h, d) === 'opening'))
    return '请避开已有入口和开放边。'
  if (
    layout.doors?.some(
      (x) =>
        x.id !== d.id &&
        matches(x, d) &&
        d.offset < x.offset + x.width - 0.0005 &&
        x.offset < d.offset + d.width - 0.0005 &&
        d.sill < x.sill + x.height &&
        x.sill < d.sill + d.height,
    )
  )
    return '此处已有门，请调整偏移。'
  return null
}

export function placeDoor(
  kind: WallDoor['kind'],
  p: Point,
  space: Space,
  layout: DoorLayout,
  prior?: WallDoor,
) {
  const candidates = doorHosts(space, layout.fixtures)
    .map((h) => {
      const x = projection(p, h.a, h.u)
      return { h, x, dist: distance(p, at(h.a, h.u, Math.max(0, Math.min(x, h.length)))) }
    })
    .filter(({ h, dist }) => h.length >= 0.2 && dist <= 0.32)
    .sort((a, b) => a.dist - b.dist)
  const id = prior?.id ?? 'door-' + crypto.randomUUID()
  for (const { h, x } of candidates) {
    const span =
      kind === 'glass' ? [...h.gaps, ...h.glass].find(([a, b]) => x >= a && x <= b) : undefined
    const [lo, hi] = span ?? [0, h.length]
    const fillGap = span && h.gaps.includes(span) && hi - lo <= 2.4
    const width =
      prior?.width ?? (fillGap ? mm(hi - lo) : Math.min(mm(hi - lo), kind === 'access' ? 0.6 : 0.9))
    if (width < 0.2 || hi - lo < width - 0.0005) continue
    const d: WallDoor = {
      kind,
      id,
      width,
      height: Math.min(2.1, h.height),
      sill: 0,
      leaves: kind === 'glass' && width > 1.2 ? 2 : 1,
      hinge: 'right',
      swing: 'out',
      angle: kind === 'access' ? 30 : 90,
      ...(kind === 'fire' ? { closed: true } : {}),
      ...prior,
      fixtureId: h.fixtureId,
      edge: h.edge,
      offset: mm(Math.max(lo, Math.min(hi - width, x - width / 2))),
    }
    if (!doorError(d, space, layout)) return d
  }
  return null
}

export function resolveDoors(space: Space, layout?: DoorLayout) {
  if (!layout?.doors?.length) return []
  const hosts = doorHosts(space, layout.fixtures)
  return layout.doors.flatMap((door) => {
    const h = hosts.find((x) => matches(x, door))
    if (!h || doorError(door, space, layout)) return []
    const a = at(h.a, h.u, door.offset),
      b = at(a, h.u, door.width)
    const cut: Point[] = [a, b, at(b, h.n, -h.depth), at(a, h.n, -h.depth)]
    const yaw = Math.atan2(h.u[1], h.u[0])
    const sign = door.swing === 'out' ? 1 : -1
    const radius = door.width / door.leaves
    const leaves = Array.from({ length: door.leaves }, (_, i) => {
      const left = door.leaves === 1 ? door.hinge === 'left' : i === 0
      const pivot = left ? 0 : door.width,
        dx = left ? radius : -radius
      const angle = (sign * (left ? 1 : -1) * door.angle * Math.PI) / 180
      return { pivot, dx, angle, x: pivot + dx * Math.cos(angle), z: dx * Math.sin(angle) }
    })
    return [{ door, h, a, b, cut, yaw, leaves, backing: doorBacking(h, door) }]
  })
}
export type DoorGeometry = ReturnType<typeof resolveDoors>[number]
export function withDoorGaps(space: Space, doors: readonly DoorGeometry[]) {
  const gaps = doors
    .filter((g) => g.door.fixtureId === null && g.door.kind !== 'access' && g.backing !== 'opening')
    .map(({ a, b }) => ({ a: [...a] as [number, number], b: [...b] as [number, number] }))
  return gaps.length ? { ...space, openEdges: [...space.openEdges, ...gaps] } : space
}
