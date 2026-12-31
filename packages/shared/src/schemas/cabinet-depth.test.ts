import { expect, it } from 'vitest'
import {
  assetFitProblem,
  fitBodyFootprints,
  LayoutSchema,
  rotatedFootprint,
  turnOffset,
} from './layout.ts'

const models = [
  ['asset-34327615', 1.2, 0.54, 2.4],
  ['asset-36887885', 2.4, 0.55, 2.425],
  ['asset-36890994', 2.4, 0.54, 2.425],
  ['asset-15903179', 3.6, 0.44, 2.4],
] as const

for (const [id, w, depth, h] of models) {
  const asset = { id, footprint: { w, d: 0.45, h }, placeable: true }
  const assets = new Map([[id, asset]])
  it('keeps the original front at every rotation for ' + id, () => {
    for (const rotation of [0, 90, 180, 270, 27, 118]) {
      const old = rotatedFootprint({ footprint: { w, d: depth, h } }, rotation)
      const item = {
        id: 'one',
        assetId: id,
        function: 'accessory_cabinet',
        name: '配件柜',
        cx: 2.54,
        cz: 1.38,
        rotation,
        ...old,
        locked: true,
      }
      const before = LayoutSchema.parse({ schemaVersion: 3, items: [item] })
      const after = fitBodyFootprints(before, assets)
      const original = before.items[0]!
      const next = after.items[0]!
      expect(assetFitProblem(original, asset)).toBeNull()
      expect(assetFitProblem(next, asset)).toBeNull()
      expect(next).toMatchObject({ ...rotatedFootprint(asset, rotation), locked: true, rotation })
      const [x, z] = turnOffset(0, (depth - 0.45) / 2, rotation)
      expect(Math.abs(next.cx - item.cx - x)).toBeLessThan(0.00051)
      expect(Math.abs(next.cz - item.cz - z)).toBeLessThan(0.00051)
      if (id === 'asset-34327615' && rotation === 0) expect(next.cz).toBe(1.425)
      expect(fitBodyFootprints(after, assets)).toBe(after)
      const wrong = { ...original, d: original.d + 0.02 }
      expect(assetFitProblem(wrong, asset)).toBe('size')
      const other = {
        ...before,
        items: [wrong, { ...original, placeholder: true }, { ...original, assetId: 'asset-123' }],
      }
      expect(fitBodyFootprints(other, assets)).toBe(other)
    }
  })
}
