import { it, expect } from 'vitest'
import * as THREE from 'three'
import {
  LayoutSchema,
  accessMode,
  resizeDoorHeight,
  switchAccessHeight,
  isDoorClosed,
  validateLayout,
  glassPanes,
  doorClearance,
  resolveDoors,
  placeDoor,
  doorError,
  withDoorGaps,
  rectangleSpace,
} from '@store/shared'
import type { WallDoor, Space } from '@store/shared'
import { fixtureSceneMeshes } from './fixture-scene.ts'
import { doorMeshes, fitDoorGlass } from './door-scene.ts'
import { boundaryWallMesh } from './boundary-wall.ts'
import { editorReducer, initialEditorState } from '../workbench/editor-state.ts'
const space = rectangleSpace(6, 5, 3)
const base = { id: 'wall', kind: 'hollow_partition' as const, cx: 3, cz: 1, w: 4, d: 0.2, h: 3 }
const door: WallDoor = {
  id: 'door',
  fixtureId: 'wall',
  kind: 'fire',
  edge: 2,
  offset: 1.5,
  width: 1,
  height: 2.1,
  sill: 0,
  hinge: 'right',
  leaves: 1,
  swing: 'out',
  angle: 90,
}
const scene = (d: WallDoor) => resolveDoors(space, { fixtures: [base], doors: [d] })
const hits = (objs: THREE.Mesh[], x: number, y: number) =>
  new THREE.Raycaster(new THREE.Vector3(x, y, 2), new THREE.Vector3(0, 0, -1)).intersectObjects(
    objs,
  ).length
const mat = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide })
it('cuts a passage below a solid lintel, leaves the inspection substrate continuous', () => {
  for (const kind of ['fire', 'access'] as const) {
    const g = scene({ ...door, kind, closed: kind === 'access' })
    const walls = fixtureSceneMeshes([base], [], mat, g)
    expect(hits(walls, 3, 1) > 0).toBe(kind === 'access')
    expect(hits(walls, 3, 2.6)).toBeGreaterThan(0)
    expect(hits(walls, 2, 1)).toBeGreaterThan(0)
    const panels = doorMeshes(g, mat)
    expect(hits(panels, 3, 1) > 0).toBe(kind === 'access')
    if (kind === 'access')
      expect(new THREE.Box3().setFromObject(new THREE.Group().add(...panels)).max.z).toBeLessThan(
        1.105,
      )
  }
})
it('cuts only the chosen original wall, keeps the head above it and excludes entrances', () => {
  const original = { ...door, fixtureId: null, edge: 0, offset: 2.5 }
  const room = {
    ...space,
    entrances: [
      { a: [1, 0] as [number, number], b: [2, 0] as [number, number], kind: 'main' as const },
    ],
  }
  expect(doorError({ ...original, offset: 1 }, room, {})).toBeTruthy()
  const g = resolveDoors(room, { doors: [original] })
  const walls = boundaryWallMesh(withDoorGaps(room, g), 'side_hall', mat)!
  expect(hits([walls], 3, 1)).toBe(0)
  expect(hits([walls], 4, 1)).toBeGreaterThan(0)
  expect(hits(doorMeshes(g, mat), 3, 2.6)).toBeGreaterThan(0)
  expect(withDoorGaps(room, scene({ ...door, kind: 'access' }))).toBe(room)
})
it('locates a door on either host and rejects occupied or oversized spans', () => {
  expect(placeDoor('fire', [3, 1.1], space, { fixtures: [base] })?.fixtureId).toBe('wall')
  expect(placeDoor('access', [4, 0.01], space, {})?.fixtureId).toBeNull()
  expect(
    doorError({ ...door, id: 'other' }, space, { fixtures: [base], doors: [door] }),
  ).toBeTruthy()
  expect(doorError({ ...door, width: 5 }, space, { fixtures: [base] })).toBeTruthy()
  expect(doorError({ ...door, height: 4 }, space, { fixtures: [base] })).toBeTruthy()
})
it('mirrors arcs with real pivots and keeps both leaves half width', () => {
  for (const leaves of [1, 2] as const)
    for (const hinge of ['left', 'right'] as const)
      for (const swing of ['in', 'out'] as const) {
        const g = scene({ ...door, hinge, swing, leaves })[0]!
        expect(g.leaves).toHaveLength(leaves)
        expect(g.leaves.map((l) => l.pivot)).toEqual(
          leaves === 2 ? [0, 1] : [hinge === 'left' ? 0 : 1],
        )
        for (const l of g.leaves) expect(l.z).toBeCloseTo((swing === 'in' ? -1 : 1) / leaves)
      }
})
it('persists, follows a rotated host, deletes with the wall and restores with undo', () => {
  const initial = initialEditorState(
    LayoutSchema.parse({ schemaVersion: 3, items: [], fixtures: [base] }),
  )
  const placed = editorReducer(initial, { type: 'saveDoor', space, door })
  expect(placed.layout.items).toHaveLength(0)
  expect(LayoutSchema.parse(JSON.parse(JSON.stringify(placed.layout))).doors).toEqual([door])
  const moved = resolveDoors(space, { doors: [door], fixtures: [{ ...base, rotation: 90 }] })[0]!
  expect(moved.a[0]).toBeCloseTo(2.9)
  const removed = editorReducer(placed, { type: 'remove', id: 'wall' })
  expect(removed.layout.doors).toBeUndefined()
  expect(editorReducer(removed, { type: 'undo' }).layout.doors).toEqual([door])
})

it.each(['fire', 'glass'] as const)('关闭 %s 后门板复位且保留 65° 开启空间', (kind) => {
  const d = { ...door, kind, angle: 65, closed: true }
  const g = scene(d)
  expect(hits(doorMeshes(g, mat), 3, 1)).toBeGreaterThan(0)
  expect(hits(doorMeshes(scene({ ...d, closed: false }), mat), 3, 1)).toBe(0)
  const box = { cx: 3, cz: 1.55, w: 0.05, d: 0.05, angle: 0 }
  expect(doorClearance(space, { fixtures: [base], doors: [d] }, true)(box, 1)).toBeTruthy()
  expect(
    LayoutSchema.parse({ schemaVersion: 3, items: [], fixtures: [base], doors: [d] }).doors?.[0],
  ).toMatchObject({ angle: 65, closed: true })
})
it('玻璃墙只在门宽内断开，保留玻璃上亮，移位和删除后释放原位置', () => {
  const wallSpace = {
    ...space,
    glassEdges: [{ a: [0, 0] as [number, number], b: [6, 0] as [number, number] }],
  }
  const d = placeDoor('glass', [3, 0], wallSpace, {})!
  const g = resolveDoors(wallSpace, { doors: [d] })
  expect(g[0]?.backing).toBe('glass')
  const glass = doorMeshes(g, mat).filter((m) => m.userData['doorGlass'])
  expect(glass).toHaveLength(2)
  expect(hits(glass, 3, 2.6)).toBeGreaterThan(0)
  expect(hits(glass, 3, 1)).toBe(0)
  expect(glassPanes(withDoorGaps(wallSpace, g)).map((p) => [p.start, p.end])).toEqual([
    [0, expect.closeTo(2.55, 5)],
    [expect.closeTo(3.45, 5), 6],
  ])
  const moved = placeDoor('glass', [1, 0], wallSpace, { doors: [d] }, d)!
  expect(
    glassPanes(withDoorGaps(wallSpace, resolveDoors(wallSpace, { doors: [moved] })))[1]!.start,
  ).toBeCloseTo(1.45)
  expect(glassPanes(withDoorGaps(wallSpace, []))).toHaveLength(1)
  expect(doorError({ ...d, sill: 0.1 }, wallSpace, {})).toBeTruthy()
})
it('两侧玻璃间已有入口允许玻璃双扇门，不改入口、不重复开洞', () => {
  const room = {
    ...space,
    entrances: [
      { kind: 'main' as const, a: [2, 0] as [number, number], b: [4, 0] as [number, number] },
    ],
    glassEdges: [{ a: [0, 0] as [number, number], b: [6, 0] as [number, number] }],
  }
  const d = placeDoor('glass', [2.2, 0], room, {})!
  expect(d).toMatchObject({ offset: 2, width: 2, leaves: 2 })
  expect(withDoorGaps(room, resolveDoors(room, { doors: [d] }))).toBe(room)
  expect(doorError({ ...d, offset: 1.8 }, room, {})).toBeTruthy()
  expect(doorError({ ...d, kind: 'fire' }, room, {})).toBeTruthy()
})

it('新消防门默认关闭，旧门没有显式状态时齐平，明确开启及重新定位均保留状态', () => {
  const d = placeDoor('fire', [3, 1.1], space, { fixtures: [base] })!
  expect(d.closed).toBe(true)
  const moved = placeDoor('fire', [3.3, 1.1], space, { fixtures: [base] }, { ...d, closed: false })
  expect(moved?.closed).toBe(false)
  for (const swing of ['in', 'out'] as const)
    for (const leaves of [1, 2] as const) {
      const meshes = doorMeshes(scene({ ...door, swing, leaves }), mat)
      const slabs = meshes.filter((m) => m.userData['fireSlab'])
      expect(slabs).toHaveLength(leaves)
      for (const slab of slabs) {
        const bounds = new THREE.Box3().setFromObject(slab)
        expect(bounds.max.z).toBeCloseTo(1.1, 6)
        expect(bounds.min.z).toBeCloseTo(1.068, 6)
      }
    }
})
it('玻璃门上亮连通入口两旁，随门头预览改变高度，隐藏及恢复不累积缩放', () => {
  const s: Space = {
    ...space,
    glassEdges: [{ a: [0, 0], b: [6, 0] }],
    entrances: [{ a: [2, 0], b: [4, 0], kind: 'main' }],
  }
  const d = placeDoor('glass', [3, 0], s, {})!
  const geometry = resolveDoors(s, { doors: [d] })
  expect(geometry[0]?.backing).toEqual('opening')
  const root = new THREE.Group().add(...doorMeshes(geometry, mat))
  const pane = root.children.find((c) => c.userData['transom'])!
  const facade: NonNullable<Space['facade']> = {
    a: [0, 0],
    b: [6, 0],
    clearHeight: 2.6,
    openingWidth: 2,
    fasciaHeight: 0.4,
    screenInset: 0.05,
  }
  for (const [visible, clearHeight, top] of [
    [true, 2.6, 2.6],
    [true, 2.45, 2.45],
    [false, 2.45, 3],
    [true, 2.6, 2.6],
  ] as const) {
    fitDoorGlass(root, geometry, { ...s, facade: { ...facade, clearHeight } }, 'side_hall', visible)
    const bounds = new THREE.Box3().setFromObject(pane)
    expect(bounds.min.y).toBeCloseTo(d.height, 5)
    expect(bounds.max.y).toBeCloseTo(top, 5)
  }
  fitDoorGlass(root, geometry, { ...s, facade: { ...facade, clearHeight: 2 } }, 'side_hall', true)
  expect(pane.visible).toBe(false)
  fitDoorGlass(root, geometry, s, 'side_hall', true)
  expect(pane.visible).toBe(true)
  expect(new THREE.Box3().setFromObject(pane).max.y).toBeCloseTo(3)
})
it('实墙及基层的玻璃门用真实玻璃补至墙顶，不保留门上实心块', () => {
  for (const fixtureId of [null, 'wall']) {
    const d = { ...door, kind: 'glass' as const, fixtureId, edge: fixtureId ? 2 : 0 }
    const g = scene(d)
    const head = doorMeshes(g, mat).find((m) => m.userData['transom'])!
    const bounds = new THREE.Box3().setFromObject(head)
    expect(bounds.min.y).toBeCloseTo(2.1)
    expect(bounds.max.y).toBeCloseTo(3)
    if (fixtureId) expect(hits(fixtureSceneMeshes([base], [], mat, g), 3, 2.6)).toBe(0)
  }
})

it('同一检修门独立记住两种手动高度，切换不改变宿主、位置、开向或三维姿态', () => {
  const original: WallDoor = {
    ...door,
    kind: 'access',
    height: 2.075,
    closed: false,
    angle: 45,
    sill: 0.12,
  }
  const low = switchAccessHeight(original, 'low')
  expect(low).toEqual({
    ...original,
    height: 0.9,
    accessProfile: { mode: 'low', otherHeight: 2.075 },
  })
  const sized = resizeDoorHeight(low, 0.936)
  const reopened = LayoutSchema.parse({
    schemaVersion: 3,
    items: [],
    fixtures: [base],
    doors: [sized],
  }).doors![0]!
  const high = switchAccessHeight(reopened, 'high')
  expect(high.height).toBe(2.075)
  expect(switchAccessHeight(high, 'low')).toEqual(sized)
  expect(accessMode(resizeDoorHeight(original, 1.35))).toBe('high')
  expect(accessMode({ ...original, height: 0.96 })).toBe('low')
  expect(switchAccessHeight(door, 'low')).toBe(door)
  expect(switchAccessHeight(original, 'high')).toBe(original)
})
it('检修门的三维门扇旋转，背板连续，墙洞和门顶以上保持实体', () => {
  const hatch: WallDoor = { ...door, kind: 'access', height: 0.9, angle: 45, sill: 0.12 }
  expect(isDoorClosed(hatch)).toBe(true)
  for (const closed of [true, false]) {
    const g = scene({ ...hatch, closed })
    const walls = fixtureSceneMeshes([base], [], mat, g)
    for (const y of [0.05, 0.5, 1.1]) expect(hits(walls, 3, y)).toBeGreaterThan(0)
    const panels = doorMeshes(g, mat)
    const bounds = new THREE.Box3().setFromObject(new THREE.Group().add(...panels))
    expect(bounds.max.z).toBeCloseTo(closed ? 1.1 : 1.1 + Math.SQRT1_2, 2)
    expect(bounds.max.y).toBeCloseTo(1.02, 2)
    expect(hits(panels, 3, 1.1)).toBe(0)
  }
})
it('灯箱与单扇检修门的高度错开或相切可用，重叠 1 mm 报错，开关不影响碰撞', () => {
  for (const closed of [true, false]) {
    const hatch: WallDoor = {
      ...door,
      kind: 'access',
      width: 0.592,
      angle: 45,
      height: 0.9,
      closed,
    }
    const check = (height: number, sill = 0) =>
      validateLayout(
        space,
        LayoutSchema.parse({
          schemaVersion: 3,
          fixtures: [base],
          doors: [{ ...hatch, height, sill }],
          items: [
            {
              id: 'panel',
              assetId: 'asset-90000003',
              function: 'signage',
              name: '灯箱',
              cx: 3,
              cz: 1.06,
              w: 1.7,
              d: 0.08,
              h: 0.98,
              rotation: 0,
              mount: 'embedded',
              elevation: 1.02,
              placeholder: false,
              locked: false,
            },
          ],
        }),
      )
        .filter((i) => i.severity === 'error')
        .map((i) => i.code)
    expect(check(0.9)).toEqual([])
    expect(check(0.9, 0.12)).toEqual([])
    expect(check(0.9, 0.121)).toEqual(['item_blocks_entrance'])
    expect(check(2.1)).toEqual(['item_blocks_entrance'])
  }
})
