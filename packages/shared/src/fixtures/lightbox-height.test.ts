import { it, expect } from 'vitest'
import { WALL_ART_ID } from '../catalog/wall-art.ts'
import type { Fixture, LayoutItem } from '../schemas/layout.ts'
import { followFixtureOutline } from './surfaces.ts'

const wall: Fixture = { id: 'wall', kind: 'hollow_partition', cx: 2, cz: 2, w: 3, d: 0.2, h: 3.2 }
const box: LayoutItem = {
  id: 'box',
  assetId: WALL_ART_ID,
  name: '标准画面',
  function: 'signage',
  cx: 2,
  cz: 2.14,
  w: 1.6,
  d: 0.08,
  h: 0.8,
  rotation: 0,
  mount: 'wall',
  locked: false,
  placeholder: false,
  elevation: 1.6,
}
const change = (item: LayoutItem, from: number, to: number) =>
  followFixtureOutline([item], { ...wall, h: from }, { ...wall, h: to })[0]!
it.each([
  box,
  { ...box, mount: 'embedded' as const, cz: 2.06 },
  { ...box, assetId: null, name: '旧款灯箱', cz: 1.86, rotation: 180 },
  { ...box, assetId: null, name: '自定义LOGO' },
  { ...box, assetId: null, name: '65寸广告机', function: 'screen' as const },
  {
    ...box,
    assetId: 'asset-3021147',
    name: '横屏',
    function: 'screen' as const,
    mount: 'embedded' as const,
    cz: 2.06,
  },
])('$name 随矮墙高度居中并恢复高墙默认顶高 $cz', (item) => {
  const low = change(item, 3.2, 1.2)
  expect(low).toEqual({ ...item, elevation: 0.2 })
  expect(change(low, 1.2, 1.5).elevation).toBe(0.35)
  expect(change(low, 1.2, 3.2).elevation).toBe(1.6)
  expect(change({ ...low, elevation: 0.1 }, 1.2, 3.2).elevation).toBe(0.1)
})
it('不影响锁定、未贴墙、其他模型和放不下的画面，保留正常墙高度分界', () => {
  for (const other of [
    { ...box, locked: true },
    { ...box, cz: 3 },
    { ...box, assetId: null, function: 'screen' as const, name: '电视', elevation: 0.1 },
    { ...box, assetId: null, function: 'screen' as const, name: '广告机', mount: 'floor' as const },
    {
      ...box,
      assetId: null,
      name: 'LOGO',
      facadeMount: {
        point: [2, 2] as [number, number],
        outward: [0, 1] as [number, number],
        depthAxis: 'z' as const,
        recess: 0,
      },
    },
  ])
    expect(change(other, 3.2, 1.2)).toEqual(other)
  expect(change(box, 3.2, 0.7)).toEqual(box)
  expect(change(box, 3.2, 1.6).elevation).toBe(0.8)
  expect(Math.abs(change({ ...box, h: 0.959 }, 3.2, 1.4).elevation! - 0.2205)).toBeLessThan(
    0.000501,
  )
})
