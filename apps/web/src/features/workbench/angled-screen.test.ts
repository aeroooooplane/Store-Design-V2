import { expect, it } from 'vitest'
import {
  assetFitProblem,
  customLogoAsset,
  fixtureOutline,
  fixtureOutlineFaces,
  LayoutSchema,
  mountedFixture,
  rectangleSpace,
  turnPoint,
  validateLayout,
  wallArtSize,
  type Asset,
  type Fixture,
  type LayoutItem,
  type Point,
} from '@store/shared'
import {
  catalogItem,
  editorReducer,
  initialEditorState,
  placeCatalogItem,
  screenOrientationChange,
} from './editor-state.ts'

const space = rectangleSpace(10, 10, 3.2)
const screen: Asset = {
  ...customLogoAsset(),
  id: 'asset-11479197',
  name: '75寸广告机',
  function: 'screen',
  installation: 'embedded',
  front: '+Z',
  placeable: true,
  footprint: { w: 1.69, d: 0.05, h: 0.958 },
  extent: null,
}
const small: Asset = {
  ...screen,
  id: 'asset-2597250',
  name: '55寸竖屏广告机',
  footprint: { w: 0.717, d: 0.071, h: 1.235 },
}
const wall = (rotation: number, d = 0.24): Fixture => ({
  id: 'rotated',
  kind: 'hollow_partition',
  cx: 5,
  cz: 5,
  w: 4.5,
  d,
  h: 3.2,
  rotation,
})
function setup(fixture: Fixture, edge = 2) {
  const layout = LayoutSchema.parse({ schemaVersion: 3, items: [], fixtures: [fixture] })
  const face = fixtureOutlineFaces(fixtureOutline(fixture))[edge]!
  const point = (along = 0, normal = 0): Point => [
    (face.a[0] + face.b[0]) / 2 + face.tangent[0] * along + face.outward[0] * normal,
    (face.a[1] + face.b[1]) / 2 + face.tangent[1] * along + face.outward[1] * normal,
  ]
  const pending = catalogItem(layout, screen, 0, 0)
  const place = (from3d: boolean, along = 0) =>
    placeCatalogItem(
      pending,
      layout,
      space,
      { point: point(along), ...(from3d ? { normal: face.outward, fixtureId: fixture.id } : {}) },
      screen,
    )
  function check(item: LayoutItem, asset: Asset = screen) {
    expect(item).toBeTruthy()
    expect(assetFitProblem(item, asset)).toBeNull()
    const front = turnPoint(0, 1, item.rotation)
    expect(front[0]).toBeCloseTo(face.outward[0], 4)
    expect(front[1]).toBeCloseTo(face.outward[1], 4)
    const offset = (item.cx - face.a[0]) * front[0] + (item.cz - face.a[1]) * front[1]
    expect(
      Math.abs(offset - ((item.mount === 'embedded' ? -1 : 1) * wallArtSize(item).d) / 2),
    ).toBeLessThan(0.001)
    expect(item.h + item.elevation!).toBeCloseTo(2.4, 3)
    const restored = LayoutSchema.parse(JSON.parse(JSON.stringify({ ...layout, items: [item] })))
    expect(validateLayout(space, restored).filter((i) => i.severity === 'error')).toEqual([])
    if (fixture.rotation! % 90 !== 0) expect(mountedFixture(item, [fixture])?.id).toBe(fixture.id)
  }
  return { layout, place, check, point, pending }
}
it.each([
  0, 3, 33, 44.999, 45, 45.001, 60, 82, 89.9, 90, 115, 135, 172, 180, 225, 269.9, 270, 315, 359.9,
])('基层 %s° 两面均可平面和三维放置，保存重载仍贴合', (angle) => {
  for (const edge of [0, 2]) {
    const { check, place } = setup(wall(angle), edge)
    for (const from3d of [true, false]) {
      const item = place(from3d)!
      expect(item?.mount).toBe('embedded')
      check(item)
    }
  }
})
it('沿斜面拖动、横竖切换和换55寸保留贴合面和顶标高', () => {
  const { layout, place, check, point } = setup(wall(72))
  const initial = place(true)!
  expect(initial).toBeTruthy()
  const [cx, cz] = point(0.55, -0.02)
  const state = editorReducer(initialEditorState({ ...layout, items: [initial] }), {
    type: 'move',
    id: initial.id,
    cx,
    cz,
    snapTo: space,
    asset: screen,
    front: '+Z',
    group: 'drag',
    dragBoundary: space.boundary,
  })
  const moved = state.layout.items[0]!
  expect(Math.hypot(moved.cx - initial.cx, moved.cz - initial.cz)).toBeCloseTo(0.55, 2)
  check(moved)
  check(screenOrientationChange(moved, screen, 'portrait', space.height)!)
  const next = editorReducer(state, {
    type: 'setScreenSize',
    id: moved.id,
    asset: small,
    spaceHeight: space.height,
  }).layout.items[0]!
  check(next, small)
  check(screenOrientationChange(next, small, 'portrait', space.height)!, small)
  expect(editorReducer(state, { type: 'undo' }).layout.items[0]).toEqual(initial)
})
it('基层薄时改为明装，宽度或高度不足时拒绝放置', () => {
  const { place, check } = setup(wall(118, 0.035))
  const thin = place(true)!
  expect(thin?.mount).toBe('wall')
  check(thin)
  expect(setup({ ...wall(78), w: 1.2 }).place(true)).toBeNull()
  expect(setup({ ...wall(78), h: 0.8 }).place(true)).toBeNull()
})

it('直接添加及从悬空位置拖入都贴合旋转后的基层', () => {
  const { layout, check, point, pending } = setup(wall(137))
  const [cx, cz] = point(0, -0.01)
  const added = editorReducer(initialEditorState(layout), {
    type: 'add',
    asset: screen,
    cx,
    cz,
    space,
  })
  check(added.layout.items[0]!)
  const loose: LayoutItem = { ...pending, cx: 2, cz: 3, mount: 'ceiling', elevation: 1.442 }
  const moved = editorReducer(initialEditorState({ ...layout, items: [loose] }), {
    type: 'move',
    id: loose.id,
    cx,
    cz,
    snapTo: space,
    front: '+Z',
    asset: screen,
    dragBoundary: space.boundary,
  })
  expect(moved.layout.items[0]?.mount).toBe('embedded')
  check(moved.layout.items[0]!)
})
