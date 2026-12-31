import { describe, it, expect } from 'vitest'
import { SpaceSchema } from '../schemas/space.ts'
import { planLayout } from '../planner/planner.ts'
import { generateRequired } from '../planner/demand.ts'
import { validateLayout } from '../schemas/layout.ts'
import { doorClearance } from './door-clearance.ts'
import { resolveDoors, type WallDoor } from './wall-doors.ts'
const space = SpaceSchema.parse({
  schemaVersion: 1,
  boundary: [
    [0, 0],
    [6, 0],
    [6, 4],
    [0, 4],
  ],
  height: 3,
  entrances: [{ a: [2, 4], b: [4, 4], kind: 'main' }],
})
const door: WallDoor = {
  id: 'd',
  fixtureId: null,
  edge: 0,
  kind: 'fire',
  leaves: 1,
  hinge: 'left',
  swing: 'out',
  angle: 90,
  height: 2.1,
  width: 2,
  sill: 0,
  offset: 1,
}
const box = (cx: number, cz: number) => ({ cx, cz, w: 0.03, d: 0.03, angle: 33 })
const check = (changes: Partial<WallDoor> = {}) =>
  doorClearance(space, { doors: [{ ...door, ...changes }] })
describe('门扇避让', () => {
  it('挡住中间角度，允许外接矩形中圆弧以外的点', () => {
    expect(check()(box(2.2, 1.2), 1)).toBe('消防门')
    expect(check()(box(2.7, 1.7), 1)).toBeUndefined()
    expect(check({ angle: 30 })(box(2.2, 1.2), 1)).toBeUndefined()
    expect(check({ angle: 30 })(box(2.2, 0.4), 1)).toBeTruthy()
  })
  it('识别左右铰链、双扇、背向开及门槛', () => {
    expect(check({ hinge: 'right' })(box(2.9, 1.6), 1)).toBeTruthy()
    expect(check()(box(2.9, 1.6), 1)).toBeUndefined()
    const pair = check({ leaves: 2 })
    expect(pair(box(1.2, 0.8), 1)).toBeTruthy()
    expect(pair(box(2.8, 0.8), 1)).toBeTruthy()
    expect(pair(box(2, 0.8), 1)).toBeUndefined()
    const inward = check({ swing: 'in' })
    expect(inward(box(2, 0.6), 1)).toBeUndefined()
    expect(inward(box(2, -0.6), 1)).toBeTruthy()
    expect(inward(box(2, 0.02), 1)).toBeTruthy()
  })
  it('检修门只在实际高度区间避让', () => {
    const hit = check({ kind: 'access', sill: 1, height: 1 })
    expect(hit(box(2, 0.6), 1)).toBeUndefined()
    expect(hit(box(2, 0.6), 1.1)).toBe('强弱电箱检修门')
    expect(hit(box(2, 0.6), 2.8, 2)).toBeUndefined()
  })
  it('使用斜墙坐标、拒绝无效门位', () => {
    const tilted = {
      ...space,
      boundary: space.boundary.map(([x, z]): [number, number] => [
        (x - z) * Math.SQRT1_2,
        (x + z) * Math.SQRT1_2,
      ]),
      entrances: [],
    }
    expect(
      doorClearance(tilted, { doors: [door] })(box(Math.SQRT1_2, 3 * Math.SQRT1_2), 1),
    ).toBeTruthy()
    expect(() => doorClearance(space, { doors: [{ ...door, edge: 88 }] }, true)).toThrow()
  })
  it.each(['min', 'area', 'max'] as const)('常规 %s 方案保留门且没有碰撞', (strategy) => {
    const architecture = { doors: [{ ...door, width: 4 }] }
    const result = planLayout({
      space,
      shopType: 'side_hall',
      strategy,
      architecture,
      catalog: {
        cabinet: [
          {
            id: 'asset-123',
            name: '柜',
            function: 'accessory_cabinet',
            footprint: { w: 0.6, d: 0.45, h: 2.4 },
            front: '+Z',
          },
        ],
        cashier: [],
        island: [],
      },
    })
    expect(result.layout.doors).toEqual(architecture.doors)
    expect(result.layout.items.length).toBeGreaterThan(0)
    expect(result.issues.filter((i) => i.code === 'item_blocks_entrance')).toEqual([])
  })
  it('清单排布不放宽门扇限制，低矮模型仍可摆放', () => {
    const entries = [
      {
        id: 'asset-123',
        label: '柜',
        roles: ['accessory_cabinet' as const],
        quantity: 1,
        dimensions: {},
        placeholderFootprint: { w: 5.8, d: 3.6, h: 0.8 },
      },
    ]
    const generate = (d: WallDoor) =>
      generateRequired(space, entries, [], 'SI1.0', 'area', { doors: [d] }).layout
    const low = generate({ ...door, kind: 'access', sill: 1, height: 1 })
    expect(low.items).toHaveLength(1)
    expect(generate(door).items).toHaveLength(0)
    expect(
      validateLayout(space, { ...low, doors: [door] }).some(
        (i) => i.code === 'item_blocks_entrance',
      ),
    ).toBe(true)
    expect(resolveDoors(space, low)).toHaveLength(1)
  })
})
