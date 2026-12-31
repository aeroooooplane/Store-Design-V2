import { it, expect } from 'vitest'
import { Box3, MeshStandardMaterial } from 'three'
import {
  buildArcFixture,
  readArcFixture,
  fixtureOutline,
  LayoutSchema,
  snapToFixtureOutline,
  mountedFixture,
  fixtureSnapTargets,
  snapFixtureVertex,
  rectangleSpace,
  type Fixture,
  type ArcPoints,
  type LayoutItem,
} from '@store/shared'
import { editorReducer, initialEditorState } from '../editor-state.ts'
import { fixtureSceneMeshes } from '../../viewer3d/fixture-scene.ts'

const seed: Fixture = { id: 'P1', kind: 'hollow_partition', h: 1.5, w: 1, d: 1, cx: 0, cz: 0 }
const picks: ArcPoints = [
  [0.025, 7.088],
  [4.468, 5.464],
  [8.466, 0.07],
]
function wall(offset = 0.23) {
  const r = buildArcFixture(seed, picks, offset)
  if ('error' in r) throw Error(r.error)
  return r.fixture
}
it('rejects collinear points and collapsed inner radii', () => {
  expect(
    buildArcFixture(
      seed,
      [
        [1, 1],
        [2, 2],
        [3, 3],
      ],
      0.2,
    ),
  ).toHaveProperty('error')
  expect(
    buildArcFixture(
      seed,
      [
        [1, 0],
        [0, 1],
        [-1, 0],
      ],
      -1,
    ),
  ).toHaveProperty('error')
})
it.each([0.23, -0.23])('reopens the three controls and concentric offset %s', (offset) => {
  const f = wall(offset)
  const saved = LayoutSchema.parse(
    JSON.parse(JSON.stringify({ schemaVersion: 3, items: [], planning: null, fixtures: [f] })),
  )
  const a = readArcFixture(saved.fixtures![0]!)!
  expect(a.offset).toBeCloseTo(offset, 6)
  a.points.forEach(([x, z], i) => {
    expect(x).toBeCloseTo(picks[i]![0], 6)
    expect(z).toBeCloseTo(picks[i]![1], 6)
  })
  const ring = fixtureOutline(f)
  ring.slice(0, ring.length / 2).forEach(([x, z], i) => {
    const q = ring[ring.length - i - 1]!
    expect(Math.hypot(q[0] - x, q[1] - z)).toBeCloseTo(0.23, 6)
  })
})
it('LG arc shares a corner with the 1100 return, keeps its own 1500 mesh and mounts both 2300 panels', () => {
  const f = wall()
  const ret: Fixture = {
    ...seed,
    id: 'P2',
    cx: 0.298,
    cz: 8.1575,
    w: 0.546,
    d: 2.139,
    h: 1.1,
    outline: [
      [0.025, 7.088],
      [0.254, 7.069],
      [0.571, 9.183],
      [0.343, 9.227],
    ].map(([x, z]) => [(x! - 0.298) / 0.546, (z! - 8.1575) / 2.139]),
  }
  const space = rectangleSpace(12, 11, 3.2)
  const targets = fixtureSnapTargets(space, 'side_hall', [], [ret], true)
  expect(snapFixtureVertex([0.04, 7.09], targets)[0]).toBeCloseTo(0.025)
  const meshes = fixtureSceneMeshes([f, ret], [], new MeshStandardMaterial())
  expect(new Box3().setFromObject(meshes[0]!).max.y).toBeCloseTo(1.5)
  expect(new Box3().setFromObject(meshes.at(-1)!).max.y).toBeCloseTo(1.1)
  const items: LayoutItem[] = []
  for (const point of [
    [2.126, 6.828],
    [6.53, 3.947],
  ] as const) {
    const panel: LayoutItem = {
      id: 'B' + items.length,
      name: '灯箱',
      assetId: 'asset-90000003',
      function: 'signage',
      placeholder: false,
      locked: false,
      mount: 'embedded',
      cx: 0,
      cz: 0,
      w: 2.3,
      d: 0.08,
      h: 0.5,
      rotation: 0,
    }
    const snap = snapToFixtureOutline(panel, [f, ret], items, {
      point,
      front: '+Z',
      reach: 0.5,
      adding: true,
      targetId: f.id,
    })
    expect(snap?.mount).toBe('embedded')
    const item = { ...panel, ...snap }
    expect(mountedFixture(item, [f, ret])?.id).toBe(f.id)
    items.push(item)
  }
  const state = initialEditorState({ schemaVersion: 3, items, planning: null, fixtures: [f, ret] })
  const edited = editorReducer(state, { type: 'saveArcWall', fixture: wall(0.31) })
  expect(edited.layout.fixtures![1]).toEqual(ret)
  for (const item of edited.layout.items)
    expect(mountedFixture(item, edited.layout.fixtures!)?.id).toBe(f.id)
  const back = editorReducer(edited, { type: 'undo' })
  expect(back.layout).toEqual(state.layout)
  expect(editorReducer(back, { type: 'redo' }).layout).toEqual(edited.layout)
})
