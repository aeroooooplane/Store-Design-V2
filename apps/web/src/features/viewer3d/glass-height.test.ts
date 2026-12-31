// @vitest-environment jsdom
import { describe, it, expect } from 'vitest'
import { Group, MeshStandardMaterial, Raycaster, Vector3 } from 'three'
import { rectangleSpace, type Facade, type Space } from '@store/shared'
import { glassTopAt } from './glass-height.ts'
import { buildRoom, refreshRoomGlass } from './room-builder.ts'
import { buildFacade3d } from './facade-3d.ts'

const room: Space = {
  ...rectangleSpace(12, 6, 3.2),
  entrances: [{ kind: 'main', a: [4, 6], b: [6, 6] }],
  glassEdges: [{ a: [12, 6], b: [0, 6] }],
}
const facade: Facade = {
  a: [2, 6],
  b: [10, 6],
  openingWidth: 2,
  clearHeight: 2.6,
  fasciaHeight: 0.6,
  screenInset: 0.05,
}
const space = { ...room, facade }
const shop = 'side_hall'
function hit(group: Group, x: number, y: number, glass = true) {
  group.updateMatrixWorld(true)
  const ray = new Raycaster(new Vector3(x, y, 7), new Vector3(0, 0, -1), 0, 1.01)
  return (
    ray.intersectObjects(
      group.children.filter((o) => !glass || o.userData['glass']),
      true,
    ).length > 0
  )
}
describe('glass under exterior fascia', () => {
  it.each(['SI1.0', 'SI2.0'] as const)('meets the %s lintel without extending behind it', (si) => {
    const g = new Group()
    buildRoom(g, space, shop, new MeshStandardMaterial())
    const f = buildFacade3d(space, si, 'domestic')!
    for (const x of [3, 8]) {
      expect(hit(g, x, 2.599)).toBe(true)
      expect(hit(g, x, 2.601)).toBe(false)
      expect(hit(f, x, 2.601, false)).toBe(true)
    }
    expect(hit(g, 5, 1)).toBe(false)
    for (const x of [1, 11]) expect(hit(g, x, 3.19)).toBe(true)
  })
  it('updates live, restores hidden and deleted frontages, leaves door glass alone', () => {
    const g = new Group()
    const door = new Group()
    door.userData['glass'] = true
    g.add(door)
    const lower = { ...room, facade: { ...facade, clearHeight: 2.4, fasciaHeight: 0.8 } }
    for (const visible of [true, false, true]) {
      refreshRoomGlass(g, lower, shop, visible)
      expect(hit(g, 3, 2.5)).toBe(!visible)
      expect(hit(g, 3, 2.399)).toBe(true)
      expect(g.children).toContain(door)
    }
    refreshRoomGlass(g, room, shop, true)
    expect(hit(g, 3, 3.19)).toBe(true)
    expect(g.children).toHaveLength(3)
  })
  it('uses positive overlap only for transoms and respects individual corner faces', () => {
    const corner: Space = {
      ...room,
      facade: {
        kind: 'corner',
        faces: [
          { ...facade, logo: true, a: [0, 6], b: [12, 6] },
          { ...facade, logo: true, a: [12, 6], b: [12, 0], clearHeight: 2.4 },
        ],
      },
    }
    expect(glassTopAt(corner, shop, [8, 6], [7, 6])).toBe(2.6)
    expect(glassTopAt(corner, shop, [12, 1], [12, 2])).toBe(2.4)
    expect(glassTopAt(space, shop, [1, 6], [2, 6])).toBe(3.2)
    expect(glassTopAt(space, shop, [1, 6], [3, 6])).toBe(2.6)
    expect(glassTopAt(space, shop, [4, 0], [5, 0])).toBe(3.2)
    expect(glassTopAt(space, 'zone', [4, 6], [5, 6])).toBe(3.2)
  })
  it('leaves the gap between split double frontages at room height', () => {
    const double: Space = {
      ...room,
      facade: {
        kind: 'double',
        a: [0, 6],
        b: [10, 6],
        joint: 'break',
        fasciaHeight: 0.6,
        screenInset: 0.05,
        openings: [
          { offset: 0.2, width: 5.1, clearHeight: 2.6 },
          { offset: 6, width: 3, clearHeight: 2.45 },
        ],
      },
    }
    expect(glassTopAt(double, shop, [5.4, 6], [5.9, 6])).toBe(3.2)
    expect(glassTopAt(double, shop, [9.1, 6], [9.9, 6])).toBe(2.6)
  })
})
