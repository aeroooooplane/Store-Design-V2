import { expect, it } from 'vitest'
import { MeshBasicMaterial, Raycaster, Vector3 } from 'three'
import {
  finishedWallContours,
  glassBands,
  glassPanes,
  locatePoint,
  rectangleSpace,
  PLAN_GLASS_DEPTH,
  GLASS_DEPTH,
  type Space,
  type Point,
} from '@store/shared'
import { boundaryWallMesh } from './boundary-wall.ts'
const w = 7.761,
  h = 5.7
const base: Space = {
  ...rectangleSpace(w, h, 3.2),
  entrances: [],
  openEdges: [],
  glassEdges: [
    { a: [0, 0], b: [w, 0] },
    { a: [w, h], b: [0, h] },
  ],
}
function solid(space: Space, p: Point) {
  return finishedWallContours(space, 'side_hall', PLAN_GLASS_DEPTH).some(
    (r) => locatePoint(p, r, 1e-7) === 'inside',
  )
}
it.each([false, true])(
  'closes all four glass to solid corners, partial entrances %s',
  (partial) => {
    const room: Space = partial
      ? {
          ...base,
          entrances: [{ kind: 'main', a: [4.517, 0], b: [6.285, 0] }],
          openEdges: [{ a: [4.517, h], b: [6.285, h] }],
        }
      : base
    const before = JSON.stringify(room)
    const mesh = boundaryWallMesh(room, 'side_hall', new MeshBasicMaterial())!
    const hit = (x: number, z: number) =>
      new Raycaster(new Vector3(x, 4, z), new Vector3(0, -1, 0)).intersectObject(mesh).length > 0
    for (const x of [-0.1, w + 0.1])
      for (const sign of [-1, 1]) {
        const z = sign < 0 ? 0 : h
        expect(solid(room, [x, z + sign * 0.054])).toBe(true)
        expect(solid(room, [x, z + sign * 0.056])).toBe(false)
        expect(hit(x, z + sign * 0.015)).toBe(true)
        expect(hit(x, z + sign * 0.017)).toBe(false)
        expect(hit(5, z + sign * 0.01)).toBe(false)
      }
    if (partial)
      expect(
        glassPanes(room)
          .map((p) => Math.round((p.end - p.start) * 1000))
          .sort(),
      ).toEqual([1476, 1476, 4517, 4517])
    expect(JSON.stringify(room)).toBe(before)
  },
)
it('does not bridge a doorway at the corner', () => {
  const room: Space = { ...base, openEdges: [{ a: [0, 0], b: [1, 0] }] }
  expect(solid(room, [-0.1, -0.02])).toBe(false)
  expect(solid(room, [w + 0.1, -0.02])).toBe(true)
})
it('joins two glass runs with a transparent mitre for either drawing depth', () => {
  const room: Space = { ...base, glassEdges: [...base.glassEdges!, { a: [0, h], b: [0, 0] }] }
  for (const depth of [GLASS_DEPTH, PLAN_GLASS_DEPTH]) {
    const bands = glassBands(glassPanes(room), depth)
    expect(
      bands.filter(({ polygon }) =>
        polygon.some(([x, z]) => Math.hypot(x + depth, z + depth) < 1e-6),
      ),
    ).toHaveLength(2)
  }
  expect(solid(room, [-0.01, -0.01])).toBe(false)
})
