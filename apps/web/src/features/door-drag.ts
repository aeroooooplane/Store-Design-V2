import {
  doorHosts,
  doorError,
  doorClearance,
  placedBox,
  verticalRange,
  isDisplayPanel,
  itemMount,
  wallArtSize,
  roundM,
  turnPoint,
} from '@store/shared'
import type { DoorGeometry, Point, WallDoor, Space, Layout } from '@store/shared'

// Project displacement, not the cursor itself. Grabbing a leaf or its arc must not
// move the jamb to the cursor, or shift the door to the opposite partition face.
export function startDoorDrag({ door, h }: DoorGeometry, start: Point, group: string) {
  const max = Math.max(0, Math.floor((h.length - door.width) * 1000 + 1e-6))
  return (point: Point, fine: boolean) => {
    const delta = (point[0] - start[0]) * h.u[0] + (point[1] - start[1]) * h.u[1]
    const step = fine ? 1 : 10
    const mm = Math.round(door.offset * 1000) + Math.round((delta * 1000) / step) * step
    return { id: door.id, group, snap: !fine, offset: Math.min(max, Math.max(0, mm)) / 1000 }
  }
}

export type DoorMove = { id: string; group: string; offset: number; snap?: boolean }

export function doorConflict(door: WallDoor, space: Space, layout: Layout) {
  const blocks = doorClearance(space, { fixtures: layout.fixtures, doors: [door] })
  return layout.items.find((item) => {
    const [bottom, top] = verticalRange(item)
    return blocks(placedBox(item), top, bottom)
  })
}

// Use the actual mounted face in host coordinates. Matching world X alone
// would catch the opposite side of a partition or a perpendicular return.
export function snapAccessDoor(door: WallDoor, space: Space, layout: Layout): WallDoor {
  if (door.kind !== 'access') return door
  const host = doorHosts(space, layout.fixtures).find(
    (h) => h.fixtureId === door.fixtureId && h.edge === door.edge,
  )
  if (!host) return door
  const matches: number[] = []
  for (const item of layout.items) {
    const mount = itemMount(item)
    if (
      (mount !== 'wall' && mount !== 'embedded') ||
      (!isDisplayPanel(item) && item.function !== 'screen')
    )
      continue
    if (verticalRange(item)[0] + 1e-9 < door.sill + door.height) continue
    const front = turnPoint(0, 1, item.rotation)
    if (front[0] * host.n[0] + front[1] * host.n[1] < 0.999) continue
    const dx = item.cx - host.a[0],
      dz = item.cz - host.a[1]
    const size = wallArtSize(item)
    const depth = dx * host.n[0] + dz * host.n[1]
    if (Math.abs(depth - ((mount === 'embedded' ? -1 : 1) * size.d) / 2) > 0.011) continue
    const centre = dx * host.u[0] + dz * host.u[1]
    for (const edge of [centre - size.w / 2, centre + size.w / 2 - door.width]) {
      const offset = roundM(edge)
      if (Math.abs(offset - door.offset) <= 0.060001) matches.push(offset)
    }
  }
  for (const offset of matches.sort(
    (a, b) => Math.abs(a - door.offset) - Math.abs(b - door.offset),
  )) {
    const aligned = { ...door, offset }
    if (!doorError(aligned, space, layout) && !doorConflict(aligned, space, layout)) return aligned
  }
  return door
}
