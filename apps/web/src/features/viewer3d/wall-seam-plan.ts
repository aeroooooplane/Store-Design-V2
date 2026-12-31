import {
  advertisingScreenName,
  facadeWallSpace,
  fixtureOutline,
  fixtureOutlineFaces,
  itemMount,
  isDisplayPanel,
  itemElevation,
  LEGACY_PORTRAIT_SCREENS,
  obbCorners,
  ON_WALL_M,
  placedBox,
  SIGNAGE_OPTIONS,
  opaqueWallSpace,
  resolveDoors,
  wallSegments,
} from '@store/shared'
import type { Layout, LayoutItem, Point, ShopType, SiStyle, Space } from '@store/shared'
import { divideWall } from './wall-seam-rules.ts'
import type { Panel, Seam } from './wall-seam-rules.ts'

export interface SeamInput {
  space: Space
  shop: ShopType
  si: SiStyle
  layout: Layout
  facade: boolean
}
interface Face {
  a: Point
  tangent: Point
  normal: Point
  length: number
  height: number
  boundary: boolean
  fixtureId?: string
  label: string
}
export type DividedFace = Face & { cuts: Seam[]; review: boolean }
function facesOf({ space, shop, layout, facade }: SeamInput) {
  const source = facade && space.facade ? facadeWallSpace(space, shop) : space
  const faces: Face[] = []
  for (const { a, b, outward } of wallSegments(opaqueWallSpace(source), shop)) {
    const dx = b[0] - a[0],
      dz = b[1] - a[1],
      length = Math.hypot(dx, dz)
    faces.push({
      a,
      tangent: [dx / length, dz / length],
      normal: [-outward[0], -outward[1]],
      length,
      height: space.height,
      boundary: true,
      label: '原墙 ' + (faces.length + 1),
    })
  }
  layout.fixtures?.forEach((fixture, i) => {
    if (fixture.finish === 'matte_white_gypsum') return
    for (const { a, tangent, outward, length, index } of fixtureOutlineFaces(
      fixtureOutline(fixture),
    )) {
      faces.push({
        a,
        tangent,
        normal: outward,
        length,
        height: fixture.h,
        boundary: false,
        fixtureId: fixture.id,
        label: '基层 ' + (i + 1) + ' 边 ' + (index + 1),
      })
    }
  })
  return faces
}

function panelKind(item: LayoutItem): Panel['kind'] | undefined {
  if (item.led) return 'led'
  if (item.facadeMount) return
  // Freestanding side cabinets can snap to walls without setting panel joints.
  if (item.function === 'accessory_cabinet' && itemMount(item) === 'floor') return 'cabinet'
  if (item.mount !== 'wall' && item.mount !== 'embedded') return
  const id = item.assetId ?? ''
  const name = SIGNAGE_OPTIONS[id]?.domestic ?? item.name
  if (/[徕莱]卡/.test(name) || id === 'asset-36929204') return 'leica'
  if (
    isDisplayPanel(item) ||
    (item.function === 'screen' && /电视|TV/i.test(item.name)) ||
    advertisingScreenName(id) ||
    LEGACY_PORTRAIT_SCREENS.has(id)
  )
    return 'display'
  if (
    item.function === 'signage' &&
    !item.logoText &&
    /Insta360|影石|ANTIGRAVITY|形象墙/i.test(name)
  )
    return 'brand'
  return undefined
}

// LED 的包围盒还包含嵌入墙内的箱体和转角空区。只投影显示面，不能按整盒遮挡。
function ledMask(
  face: Face,
  led: NonNullable<LayoutItem['led']>,
  bottom: number,
  top: number,
): Panel | undefined {
  if ((face.fixtureId ?? null) !== led.host) return
  const {
    a,
    tangent: [tx, tz],
    normal: [nx, nz],
  } = face
  let start = Infinity,
    end = -Infinity
  for (let i = 1; i < led.path.length; i++) {
    const [x, z] = led.path[i - 1]!,
      [u, v] = led.path[i]!
    const dx = u - x,
      dz = v - z
    // ledBand 的正面法线是 (-dz, dx)，排除背面及相邻的垂直墙。
    const length = Math.hypot(dx, dz)
    if (!length || dx * nz - dz * nx < length * 0.99) continue
    const from = (x - a[0]) * tx + (z - a[1]) * tz
    const to = from + dx * tx + dz * tz
    const lo = Math.max(0, Math.min(from, to)),
      hi = Math.min(face.length, Math.max(from, to))
    if (hi <= lo) continue
    const gap =
      (x - a[0]) * nx +
      (z - a[1]) * nz +
      (((lo + hi) / 2 - from) * (dx * nx + dz * nz)) / (to - from)
    if (Math.abs(gap) > 0.005) continue
    start = Math.min(start, lo)
    end = Math.max(end, hi)
  }
  return end > start ? { kind: 'led', start, end, bottom, top } : undefined
}

function match(item: LayoutItem, kind: Panel['kind'], faces: Face[]) {
  const box = placedBox(item)
  const corners = obbCorners(box)
  const bottom = itemElevation(item),
    top = bottom + item.h
  const result = new Map<Face, Panel>()
  for (const face of faces) {
    if (bottom >= face.height) continue
    if (item.led) {
      const mask = ledMask(face, item.led, bottom, top)
      if (mask) result.set(face, mask)
      continue
    }
    const {
      a,
      tangent: [tx, tz],
      normal: [nx, nz],
    } = face
    let start = Infinity,
      end = -Infinity,
      near = Infinity,
      far = -Infinity
    for (const [x, z] of corners) {
      const u = (x - a[0]) * tx + (z - a[1]) * tz
      const v = (x - a[0]) * nx + (z - a[1]) * nz
      start = Math.min(start, u)
      end = Math.max(end, u)
      near = Math.min(near, v)
      far = Math.max(far, v)
    }
    // A narrow end or a rotated box merely grazing the wall is not a mounting surface.
    if (
      Math.abs(end - start - Math.max(item.w, item.d)) > 0.002 ||
      end <= 0.001 ||
      start >= face.length - 0.001
    )
      continue
    if (kind === 'cabinet') {
      if (near > ON_WALL_M || far < -ON_WALL_M) continue
    } else {
      if (Math.abs(item.mount === 'embedded' ? far : near) > ON_WALL_M) continue
      if (start < -ON_WALL_M || end > face.length + ON_WALL_M) continue
    }
    result.set(face, {
      kind,
      start: Math.max(0, start),
      end: Math.min(face.length, end),
      bottom,
      top,
    })
  }
  return result
}

// Project the opening onto each face of its own host. A through cut has a return
// on the far face; a service panel affects only the face it was placed on.
function doorPanels(input: SeamInput, faces: Face[]) {
  const panels = new Map<Face, Panel[]>()
  for (const { door, h, a, b, backing } of resolveDoors(input.space, input.layout)) {
    if (backing === 'glass' || backing === 'opening') continue
    for (const f of faces) {
      if ((f.fixtureId ?? null) !== door.fixtureId) continue
      const dot = (v: Point, w: Point) => v[0] * w[0] + v[1] * w[1]
      const facing = dot(f.normal, h.n)
      if (Math.abs(facing) < 0.99999) continue
      const depth = dot([a[0] - f.a[0], a[1] - f.a[1]], h.n)
      if (
        facing > 0
          ? Math.abs(depth) > 0.001
          : door.kind === 'access' || !door.fixtureId || depth < 0.001 || depth > h.depth + 0.001
      )
        continue
      const along = (p: Point) => dot([p[0] - f.a[0], p[1] - f.a[1]], f.tangent)
      const left = along(a),
        right = along(b),
        start = Math.max(0, Math.min(left, right)),
        end = Math.min(f.length, Math.max(left, right))
      if (end - start < 0.001) continue
      const list = panels.get(f) ?? []
      list.push({
        kind: 'door',
        start,
        end,
        bottom: door.sill,
        top: door.kind === 'glass' ? f.height : door.sill + door.height,
      })
      panels.set(f, list)
    }
  }
  return panels
}

/** Retain unchanged placements and divisions. Model drags never remesh a wall or a panel. */
export class SeamPlanner {
  private input: SeamInput | undefined
  private faces: Face[] = []
  private matches = new WeakMap<LayoutItem, Map<Face, Panel>>()
  private cache = new Map<Face, { panels: Panel[]; face: DividedFace }>()
  private previous: DividedFace[] = []
  private openings = new Map<Face, Panel[]>()
  plan(input: SeamInput, recheck = false) {
    const last = this.input
    if (
      recheck ||
      !last ||
      last.space !== input.space ||
      last.shop !== input.shop ||
      last.si !== input.si ||
      last.facade !== input.facade ||
      last.layout.fixtures !== input.layout.fixtures ||
      last.layout.doors !== input.layout.doors
    ) {
      this.faces = facesOf(input)
      this.openings = doorPanels(input, this.faces)
      this.matches = new WeakMap()
      this.cache.clear()
    } else if (last.layout.items === input.layout.items) return this.previous
    this.input = input
    const panels = new Map<Face, Panel[]>()
    for (const [face, list] of this.openings) panels.set(face, [...list])
    for (const item of input.layout.items) {
      let hits = this.matches.get(item)
      if (!hits) {
        const kind = panelKind(item)
        if (!kind) continue
        hits = match(item, kind, this.faces)
        this.matches.set(item, hits)
      }
      for (const [face, panel] of hits) {
        const list = panels.get(face)
        if (list) list.push(panel)
        else panels.set(face, [panel])
      }
    }
    let changed = this.previous.length !== this.faces.length
    const next = this.faces.map((face) => {
      const list = panels.get(face) ?? []
      const prior = this.cache.get(face)
      if (
        prior &&
        prior.panels.length === list.length &&
        list.every((p, i) => p === prior.panels[i])
      )
        return prior.face
      changed = true
      const divided = { ...face, ...divideWall(input.si, face.length, face.height, list) }
      this.cache.set(face, { panels: list, face: divided })
      return divided
    })
    if (changed) this.previous = next
    return this.previous
  }
}
