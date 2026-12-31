import { it, expect } from 'vitest'
import {
  rectangleSpace,
  ledFaces,
  makeLed,
  ledMatches,
  LayoutSchema,
  baseLedFaces,
} from '@store/shared'
import type { Fixture, Point } from '@store/shared'
import { dragLed, stepLed, extendLed, trimLed } from './drag-led.ts'
import { editorReducer, initialEditorState } from '../editor-state.ts'
const space = rectangleSpace(6, 4, 3.2)
const faces = ledFaces(space, [])
const screen = makeLed(faces[0]!, 'led', { columns: 10, rows: 4, offset: 2.2, bottom: 0.5 })!
const start: Point = [3, 0]
it('平面直屏连续跨角并展开，保留模组、安装高度、保存重开和一步撤回', () => {
  const state = initialEditorState(LayoutSchema.parse({ schemaVersion: 3, items: [screen] }))
  const move = (s: typeof state, point: Point) =>
    editorReducer(s, {
      type: 'move',
      id: 'led',
      group: 'drag',
      cx: point[0],
      cz: point[1],
      snapTo: space,
      ledGrab: { start, point },
    })
  const first = move(state, [5.36, 0])
  expect(first.layout.items[0]!.led).toMatchObject({ left: 9, columns: 10 })
  const second = move(first, [6, 0.32])
  expect(second.layout.items[0]!.led).toMatchObject({ left: 3, columns: 10 })
  const done = move(second, [6, 1.6])
  const item = LayoutSchema.parse(done.layout).items[0]!
  expect(item.led).toMatchObject({ left: 0, columns: 10, rows: 4, face: faces[1]!.face })
  expect(item.elevation).toBe(0.5)
  expect(ledMatches(item, faces, space)).toBe(true)
  expect(editorReducer(done, { type: 'undo' }).layout).toEqual(state.layout)
})
it('三维射线贴合转角，转角屏可反向拖回原面', () => {
  const folded = dragLed(screen, faces, {
    start,
    point: start,
    ray: { origin: [3, 2], direction: [3, -2], y: 1, dy: 0 },
  })!
  expect(folded.led!.left).toBe(5)
  const flat = dragLed(folded, faces, { start: [6, 0], point: [4, 0] })!
  expect(flat.led!.face).toBe(screen.led!.face)
  expect(flat.led!.left).toBe(0)
})
it('横铺按320毫米整列过角，不会跳到不相连的基层', () => {
  const wide = makeLed(faces[0]!, 'wide', { columns: 6, horizontal: true })!
  const base: Fixture = {
    kind: 'hollow_partition',
    id: 'base',
    w: 4,
    d: 0.3,
    h: 3.2,
    cx: 3,
    cz: 0.5,
  }
  const near = ledFaces(space, [base])
  expect(dragLed(wide, near, { start, point: [4, 0.35] })!.led!.host).toBeNull()
  expect(dragLed(wide, near, { start, point: [5.68, 0] })!.led!.left).toBe(4)
})
it('直面切换到端点相接的弧面，弧长按整列保留', () => {
  const outline = [2, 2.2].flatMap((r, k) =>
    Array.from({ length: 31 }, (_, i): [number, number] => {
      const a = ((k ? 30 - i : i) - 15) / 15
      return [(r * Math.sin(a)) / 4, (r * Math.cos(a) - 1.6) / 1.5]
    }),
  )
  const arc = baseLedFaces({
    kind: 'hollow_partition',
    id: 'arc',
    w: 4,
    d: 1.5,
    h: 3.2,
    cx: 2,
    cz: 2,
    outline,
  })[0]!
  const a = arc.at(0)
  const line = { ...faces[0]!, length: 3, at: (u: number): Point => [a[0] + u - 3, a[1]] }
  const old = makeLed(line, 'old', { columns: 8 })!
  const result = dragLed(old, [line, arc], { start: line.at(1.5), point: arc.at(1.6) })!
  expect(result.led!.host).toBe('arc')
  expect(result.led!.columns).toBe(8)
  expect(ledMatches(result, [line, arc])).toBe(true)
})

it('从贴边状态逐列折到下一面并可逐列折回', () => {
  const item = makeLed(faces[0]!, 'edge', { columns: 10, offset: 4.4 })!
  let result = item
  for (let n = 1; n <= 10; n++) {
    result = stepLed(result, faces, 1)!
    expect(result.led!.left).toBe(10 - n)
  }
  expect(result.led!.face).toBe(faces[1]!.face)
  expect(stepLed(result, faces, -1)!.led!.left).toBe(1)
})

it('基层短边铺满后连续折到第三面，反向移回', () => {
  const host: Fixture = { id: 'thin', kind: 'hollow_partition', cx: 3, cz: 2, h: 3.2, w: 3, d: 0.2 }
  const list = baseLedFaces(host)
  const corner = list.find((f) => f.corner > 2)!
  const face = list.find((f) => f.face === corner.face.split('-')[0])!
  const item = makeLed(face, 'led', { columns: 10, offset: 1.4 })!
  const result = dragLed(item, list, { start: face.at(2.2), point: corner.at(3.19) })!
  expect(result.led!.path).toHaveLength(4)
  expect(result.led!.columns).toBe(10)
  expect(ledMatches(result, list)).toBe(true)
  expect(stepLed(result, list, -1)!.led!.left).toBe(result.led!.left + 1)
})

it('四面环绕保持一屏，移动过程中三面和两面互转，重开后绑定不变', () => {
  const fixture: Fixture = {
    id: 'post',
    kind: 'hollow_partition',
    cx: 3,
    cz: 2,
    h: 3.2,
    w: 1.28,
    d: 0.64,
  }
  const list = baseLedFaces(fixture)
  const four = list.find((f) => f.folds?.length === 3 && f.corner > 1)!
  const item = makeLed(four, 'wrap', { left: 3, columns: 18, rows: 3, bottom: 0.5 })!
  expect(item.led!.path).toHaveLength(5)
  expect(ledMatches(item, list, space)).toBe(true)
  const saved = LayoutSchema.parse(
    JSON.parse(JSON.stringify({ schemaVersion: 3, items: [item], fixtures: [fixture] })),
  )
  expect(ledMatches(saved.items[0]!, list, space)).toBe(true)
  const moved = stepLed(item, list, 1)!
  expect(moved.led).toMatchObject({ columns: 18, left: 2 })
  expect(ledMatches(moved, list)).toBe(true)
})

it('显式加面可从短屏延伸到四面，收回末段回到三面', () => {
  const fixture: Fixture = {
    id: 'post',
    kind: 'hollow_partition',
    cx: 3,
    cz: 2,
    h: 3.2,
    w: 1.28,
    d: 0.64,
  }
  const list = baseLedFaces(fixture)
  const start = makeLed(list[0]!, 'one', { columns: 3 })!
  const pair = extendLed(start, list, 1)!
  const triple = extendLed(pair, list, 1)!
  const four = extendLed(triple, list, 1)!
  expect(four.led!.path).toHaveLength(5)
  expect(extendLed(four, list, 1)).toBeNull()
  const back = trimLed(four, list, 1)!
  expect(back.led!.path).toHaveLength(4)
  expect(ledMatches(back, list)).toBe(true)
  expect(ledMatches(extendLed(pair, list, -1)!, list)).toBe(true)
  expect(ledMatches(trimLed(four, list, -1)!, list)).toBe(true)
})
