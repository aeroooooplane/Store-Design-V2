import { describe, expect, it } from 'vitest'
import { SpaceSchema } from '@store/shared'
import type { SimilarCase } from '@store/shared'
import { editorReducer, initialEditorState } from '../editor-state.ts'
import { EMPTY_LAYOUT } from '../plan-editor/empty-layout.ts'
import { caseQuery, prepareCases, rankCases } from './case-matching.ts'
import { planImage, transferFurniture } from './transfer-case-furniture.ts'

const item: SimilarCase = {
  id: 'store',
  name: '中岛',
  shopType: 'island',
  si: 'SI1.0',
  renders: [],
  boundary: [
    [0, 0],
    [6, 0],
    [6, 4],
    [0, 4],
  ],
  obstacles: [],
  openings: [{ kind: 'open', a: [0, 0], b: [6, 0] }],
  plan: {
    fileId: '43af603c-7f5c-4dc4-98d2-741a950d37a5',
    page: 4,
    calibration: { originPx: [100, 150], mmPerPixel: 5, imageSizePx: [2000, 1200] },
  },
  furniture: [
    {
      name: '主桌',
      function: 'island_table',
      center: [2, 1],
      width: 1.8,
      depth: 1,
      angle: 0,
      height: 0.9,
    },
    {
      name: '凳',
      function: 'seating',
      center: [4, 2],
      width: 0.4,
      depth: 0.4,
      angle: 0,
      height: 0.75,
    },
    { name: '缺高度', function: 'storage', center: [1, 3], width: 0.4, depth: 0.4, angle: 0 },
    {
      name: '越界',
      function: 'cashier',
      center: [5.95, 3],
      width: 0.4,
      depth: 0.4,
      angle: 0,
      height: 0.8,
    },
  ],
}
const space = SpaceSchema.parse({
  schemaVersion: 1,
  boundary: [
    [8, 3],
    [8, 9],
    [4, 9],
    [4, 3],
  ],
  height: 3.2,
  obstacles: [],
  entrances: [],
  openEdges: [{ a: [8, 3], b: [8, 9] }],
})
const match = rankCases(caseQuery(space, 'island', 'SI1.0')!, prepareCases([item]))[0]!
describe('方案案例复刻', () => {
  it('原图与家具共用毫米比例、偏移和转向', () => {
    const image = planImage(match)!
    const [a, b, c, d, e, f] = image.transform.slice(7, -1).split(' ').map(Number) as [
      number,
      number,
      number,
      number,
      number,
      number,
    ]
    expect(Math.hypot(a, b)).toBeCloseTo(0.005)
    expect(Math.hypot(c, d)).toBeCloseTo(0.005)
    const { items, blocked, missing } = transferFurniture(match, space, EMPTY_LAYOUT, [])
    expect(items).toHaveLength(2)
    expect(blocked).toBe(1)
    expect(missing).toBe(1)
    expect(items[0]).toMatchObject({ placeholder: true, w: 1, d: 1.8, h: 0.9 })
    expect(items[0]!.cx).toBeCloseTo(a * 500 + c * 350 + e)
    expect(items[0]!.cz).toBeCloseTo(b * 500 + d * 350 + f)
  })
  it('不重复添加、整批撤回和重做，保留原方案', () => {
    const { items } = transferFurniture(match, space, EMPTY_LAYOUT, [])
    const state = initialEditorState(EMPTY_LAYOUT)
    const added = editorReducer(state, { type: 'addCaseFurniture', items })
    expect(added.layout.items).toHaveLength(2)
    expect(transferFurniture(match, space, added.layout, []).items).toHaveLength(0)
    expect(editorReducer(added, { type: 'addCaseFurniture', items: [] })).toBe(added)
    const undo = editorReducer(added, { type: 'undo' })
    expect(undo.layout).toEqual(EMPTY_LAYOUT)
    expect(editorReducer(undo, { type: 'redo' }).layout).toEqual(added.layout)
  })
})
