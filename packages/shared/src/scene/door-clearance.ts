import { fixtureOutline } from '../fixtures/outline.ts'
import { obbBounds, polygonOverlapsObb } from '../geometry/obb.ts'
import type { Obb } from '../geometry/obb.ts'
import type { Point } from '../geometry/types.ts'
import type { Layout } from '../schemas/layout.ts'
import type { Space } from '../schemas/space.ts'
import { resolveDoors, doorNames } from './wall-doors.ts'

export type Architecture = Pick<Layout, 'doors' | 'fixtures'>

// Compile once per search. The polygons stay transient, in the same world frame as the plan arcs.
export function doorClearance(space: Space, layout: Architecture = {}, planning = false) {
  const zones: {
    points: Point[]
    minX: number
    maxX: number
    minZ: number
    maxZ: number
    bottom: number
    top: number
    name: string
  }[] = []
  function add(points: Point[], bottom: number, top: number, name: string) {
    const xs = points.map((p) => p[0]),
      zs = points.map((p) => p[1])
    zones.push({
      points,
      minX: Math.min(...xs),
      maxX: Math.max(...xs),
      minZ: Math.min(...zs),
      maxZ: Math.max(...zs),
      bottom,
      top,
      name,
    })
  }
  const doors = resolveDoors(space, layout)
  if (planning && doors.length !== (layout.doors?.length ?? 0))
    throw new Error('请先修正门的位置或尺寸。')
  if (planning) for (const f of layout.fixtures ?? []) add(fixtureOutline(f), 0, f.h, '墙面基层')
  for (const { a, h, door, leaves } of doors) {
    const point = (x: number, z: number): Point => [
      a[0] + h.u[0] * x + h.n[0] * z,
      a[1] + h.u[1] * x + h.n[1] * z,
    ]
    const zone = (points: Point[]) =>
      add(points, door.sill, door.sill + door.height, doorNames[door.kind])
    // Keep the jamb clear on both sides even when the entire swing faces away from the room.
    const passage = door.kind !== 'access'
    const front = passage ? 0.055 : 0.004,
      back = passage ? h.depth + front : front
    zone([point(0, front), point(door.width, front), point(door.width, -back), point(0, -back)])
    for (const { pivot, dx, angle } of leaves) {
      const radius = Math.abs(dx),
        sign = Math.sign(dx),
        side = Math.sign(angle) * sign
      const local = (x: number, z: number) => point(pivot + sign * x, side * z)
      const extent = Math.abs(angle)
      // Tangent intersections circumscribe the arc, including between sample angles.
      // Offset the two radial edges for panel and handle thickness.
      const steps = Math.ceil(extent / (Math.PI / 60)),
        step = extent / steps
      const r = Math.hypot(radius, front),
        outer = r / Math.cos(step / 2)
      const c = Math.cos(extent),
        s = Math.sin(extent)
      const points = [local(-front, -front), local(r, -front)]
      for (let i = 0; i < steps; i++) {
        const t = (i + 0.5) * step
        points.push(local(outer * Math.cos(t), outer * Math.sin(t)))
      }
      points.push(local(c * r - s * front, s * r + c * front), local(-s * front, c * front))
      zone(points)
    }
  }
  return (box: Obb, top: number, bottom = 0) => {
    if (!zones.length) return undefined
    const b = obbBounds(box)
    return zones.find(
      (z) =>
        bottom < z.top - 1e-9 &&
        top > z.bottom + 1e-9 &&
        b.minX < z.maxX &&
        b.maxX > z.minX &&
        b.minZ < z.maxZ &&
        b.maxZ > z.minZ &&
        polygonOverlapsObb(z.points, box),
    )?.name
  }
}
