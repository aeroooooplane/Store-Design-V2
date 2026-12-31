import { expect, it } from 'vitest'
import { rectangleSpace, resolveDoors, LayoutSchema, type WallDoor } from '@store/shared'
import { editorReducer, initialEditorState } from './workbench/editor-state.ts'
import { startDoorDrag } from './door-drag.ts'

const space = rectangleSpace(6, 5, 3)
const door: WallDoor = {
  id: 'one',
  kind: 'fire',
  fixtureId: null,
  edge: 0,
  offset: 1.117,
  width: 0.8,
  height: 2.1,
  sill: 0,
  leaves: 1,
  hinge: 'right',
  swing: 'out',
  angle: 45,
  closed: true,
}

it.each(['fire', 'access', 'glass'] as const)(
  '抓取 %s 任意部位只沿墙移动，同一次拖动合并为一步撤销',
  (kind) => {
    const original = {
      ...door,
      kind,
      leaves: 2,
      height: kind === 'access' ? 0.9 : 2.1,
      sill: kind === 'access' ? 0.12 : 0,
    }
    const layout = LayoutSchema.parse({ schemaVersion: 3, doors: [original], items: [] })
    const g = resolveDoors(space, layout)[0]!
    const move = startDoorDrag(g, [2.8, 1.7], 'test')
    const step = (t: number, fine = false) =>
      move([2.8 + g.h.u[0] * t + g.h.n[0] * 0.7, 1.7 + g.h.u[1] * t + g.h.n[1] * 0.7], fine)
    expect(step(0).offset).toBe(original.offset)
    expect(step(-10).offset).toBe(0)
    expect(step(10).offset).toBeCloseTo(g.h.length - original.width)
    expect(step(0.123, true).offset).toBe(1.24)
    const initial = initialEditorState(layout)
    let next = initial
    for (const t of [0.12, 0.22, 0.263])
      next = editorReducer(next, { type: 'dragDoor', space, ...step(t) })
    expect(next.layout.doors).toEqual([{ ...original, offset: 1.377 }])
    expect(next.past).toHaveLength(1)
    const undo = editorReducer(next, { type: 'undo' })
    expect(undo.layout).toEqual(initial.layout)
    expect(editorReducer(undo, { type: 'redo' }).layout).toEqual(next.layout)
  },
)

it('斜墙位移按切线投影，垂直离墙的距离不改变偏移', () => {
  const layout = { doors: [door] }
  const room = {
    ...space,
    boundary: [
      [0, 0],
      [4, 3],
      [1, 7],
      [-3, 4],
    ] as [number, number][],
  }
  const g = resolveDoors(room, layout)[0]!
  const move = startDoorDrag(g, [0, 0], 'diagonal')
  expect(move(g.h.n, false).offset).toBe(door.offset)
  expect(move(g.h.u, false).offset).toBe(2.117)
})

it('墙面基层不随门移动，门不能穿过墙端或与同墙另一扇门重叠', () => {
  const host = { id: 'wall', kind: 'hollow_partition', cx: 3, cz: 1, w: 4, d: 0.2, h: 3 }
  const first = { ...door, fixtureId: 'wall', edge: 2 }
  const second = { ...first, id: 'other', offset: 2.3 }
  const layout = LayoutSchema.parse({
    schemaVersion: 3,
    items: [],
    fixtures: [host],
    doors: [first, second],
  })
  const original = initialEditorState(layout)
  const drag = (offset: number) =>
    editorReducer(original, { type: 'dragDoor', group: 'test', id: first.id, space, offset })
  for (const offset of [1.117, 2, 4, -1]) expect(drag(offset)).toBe(original)
  const result = drag(0.6)
  expect(result.layout.fixtures).toBe(layout.fixtures)
  expect(result.layout.doors).toEqual([{ ...first, offset: 0.6 }, second])
})

it('矮检修门可拖到灯箱下，门顶超出净高 1 mm 则停在原位置', () => {
  const host = { id: 'wall', kind: 'hollow_partition', cx: 3, cz: 1, w: 4, d: 0.2, h: 3 }
  for (const height of [0.9, 1.02, 1.021]) {
    const first = {
      ...door,
      kind: 'access',
      width: 0.592,
      fixtureId: 'wall',
      edge: 2,
      height,
      offset: 0.05,
    }
    const layout = LayoutSchema.parse({
      schemaVersion: 3,
      fixtures: [host],
      doors: [first],
      items: [
        {
          id: 'box',
          name: '灯箱',
          assetId: 'asset-90000003',
          function: 'signage',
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
    })
    const state = editorReducer(initialEditorState(layout), {
      type: 'dragDoor',
      group: 'test',
      space,
      id: first.id,
      offset: 1.5,
    })
    expect(state.layout.doors?.[0]?.offset).toBe(height > 1.02 ? 0.05 : 1.5)
  }
})

it.each(['灯箱', '广告机', '电视机'])(
  '检修门对齐同墙上方%s的左右同侧，Alt 保留精确偏移',
  (name) => {
    const host = { id: 'wall', kind: 'hollow_partition', cx: 3, cz: 1, w: 4, d: 0.2, h: 3 }
    const first = {
      ...door,
      kind: 'access',
      width: 0.592,
      fixtureId: 'wall',
      edge: 2,
      height: 0.9,
      offset: 0.05,
    }
    const move = (offset: number, patch = {}, snap = true) => {
      const layout = LayoutSchema.parse({
        schemaVersion: 3,
        fixtures: [host],
        doors: [first],
        items: [
          {
            id: 'panel',
            name,
            assetId: 'asset-90000003',
            function: name === '灯箱' ? 'signage' : 'screen',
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
            ...patch,
          },
        ],
      })
      return editorReducer(initialEditorState(layout), {
        type: 'dragDoor',
        group: 'test',
        space,
        id: first.id,
        offset,
        snap,
      }).layout.doors?.[0]?.offset
    }
    expect(move(1.12)).toBe(1.15)
    expect(move(2.27)).toBe(2.258)
    expect(move(1.12, { mount: 'wall', cz: 1.14 })).toBe(1.15)
    expect(move(1.12, {}, false)).toBe(1.12)
    expect(move(1.02)).toBe(1.02)
    expect(move(1.12, { rotation: 180, cz: 0.94 })).toBe(1.12)
    expect(move(1.12, { cz: 1.46 })).toBe(1.12)
    expect(move(1.12, { elevation: 0.85 })).toBe(0.05)
  },
)
