import { PlanCameraContext, type CameraMemory } from './plan-camera.ts'
import { render, fireEvent } from '@testing-library/react'
import { afterEach, it, expect, vi } from 'vitest'
import { rectangleSpace, type Layout } from '@store/shared'
import { PlanView } from '../PlanView.tsx'
import { usePlanDrag, toWorld } from './usePlanDrag.ts'

const space = rectangleSpace(8, 6, 3.2)
const layout: Layout = {
  schemaVersion: 3,
  planning: null,
  items: [
    {
      id: 'table',
      name: '中岛桌',
      assetId: null,
      function: 'island_table',
      placeholder: true,
      locked: false,
      w: 1,
      d: 1,
      h: 1,
      rotation: 0,
      cx: 2,
      cz: 3,
    },
  ],
  fixtures: [{ id: 'wall', kind: 'hollow_partition', w: 2, d: 0.2, h: 3.2, cx: 4, cz: 1 }],
}
afterEach(() => vi.unstubAllGlobals())
function setup() {
  const dispatch = vi.fn(),
    clear = vi.fn()
  function Demo({ compact = false }: { compact?: boolean }) {
    const drag = usePlanDrag(space, 'side_hall', layout, dispatch, () => null)
    return (
      <div onPointerMove={drag.onPointerMove} onPointerUp={drag.endDrag}>
        <PlanView
          space={space}
          title="平面"
          layout={layout}
          navigatePlan
          compact={compact}
          onItemPointerDown={drag.onItemPointerDown}
          onFixturePointerDown={drag.onFixturePointerDown}
          onBackgroundPointerDown={clear}
          svgRef={drag.svgRef}
        />
      </div>
    )
  }
  const camera: CameraMemory = { node: 'plan' }
  const screen = (compact = false, memory = camera) => (
    <PlanCameraContext.Provider value={memory}>
      <Demo compact={compact} />
    </PlanCameraContext.Provider>
  )
  const ui = render(screen())
  const svg = ui.container.querySelector('svg.plan')!
  const floor = svg.querySelector('.plan-floor')!
  const box = () => svg.getAttribute('viewBox')!
  const fit = box()
  const [, , width] = fit.split(' ').map(Number)
  const scale = () => (100 * width!) / Number(box().split(' ')[2])
  vi.stubGlobal(
    'DOMPoint',
    class {
      x: number
      y: number
      constructor(x: number, y: number) {
        this.x = x
        this.y = y
      }
      matrixTransform(fn: (x: number, y: number) => unknown) {
        return fn(this.x, this.y)
      }
    },
  )
  Object.defineProperties(svg, {
    setPointerCapture: { value: vi.fn() },
    getScreenCTM: {
      value: () => ({
        a: scale(),
        inverse: () => (x: number, y: number) => ({
          x: Number(box().split(' ')[0]) + x / scale(),
          y: Number(box().split(' ')[1]) + y / scale(),
        }),
      }),
    },
  })
  const pointer = (target: Element, type: string, x: number, y: number) =>
    fireEvent(
      target,
      Object.assign(new MouseEvent(type, { bubbles: true, clientX: x, clientY: y }), {
        pointerId: 1,
      }),
    )
  const wheel = () =>
    fireEvent.wheel(svg, { deltaY: -120, clientX: 350, clientY: 240, cancelable: true })
  return {
    svg,
    floor,
    box,
    fit,
    scale,
    clear,
    dispatch,
    pointer,
    wheel,
    mini: () => ui.rerender(screen(true)),
    main: () => ui.rerender(screen()),
    reopen: () => ui.rerender(screen(false, { node: 'plan' })),
  }
}
it('以鼠标为锚点缩放，空白拖动不清除选择，单击取消选择，双击复位', () => {
  const { svg, floor, box, fit, clear, dispatch, pointer, wheel } = setup()
  const anchor = () => toWorld(svg as SVGSVGElement, { clientX: 350, clientY: 240 })!
  const before = anchor()
  wheel()
  expect(box()).not.toBe(fit)
  before.forEach((v, i) => expect(anchor()[i]).toBeCloseTo(v))
  const zoom = box()
  pointer(floor, 'pointerdown', 200, 200)
  pointer(svg, 'pointermove', 300, 220)
  pointer(svg, 'pointerup', 300, 220)
  expect(box()).not.toBe(zoom)
  expect(clear).not.toHaveBeenCalled()
  pointer(svg, 'pointerdown', 100, 100)
  pointer(svg, 'pointerup', 100, 100)
  expect(clear).toHaveBeenCalledTimes(1)
  fireEvent.doubleClick(floor)
  expect(box()).toBe(fit)
  expect(dispatch).not.toHaveBeenCalled()
})
it.each([
  ['[data-item-id="table"]', 'move', 2, 3],
  ['[data-fixture-id="wall"]', 'moveFixture', 4, 1],
] as const)('缩放后拖动 %s 只移动物件', (selector, type, x, z) => {
  const { svg, box, wheel, scale, pointer, dispatch, clear } = setup()
  wheel()
  const zoom = box()
  const target = svg.querySelector(selector)!
  pointer(target, 'pointerdown', 200, 200)
  wheel()
  pointer(svg, 'pointermove', 250, 180)
  pointer(svg, 'pointerup', 250, 180)
  expect(dispatch).toHaveBeenCalledWith(
    expect.objectContaining({
      type,
      cx: expect.closeTo(x + 50 / scale()),
      cz: expect.closeTo(z - 20 / scale()),
    }),
  )
  fireEvent.doubleClick(target)
  expect(box()).toBe(zoom)
  expect(clear).not.toHaveBeenCalled()
})
it('切成三维小图后恢复全图且不响应滚轮', () => {
  const { box, fit, wheel, mini } = setup()
  wheel()
  mini()
  const compact = box()
  wheel()
  expect(box()).toBe(compact)
  expect(compact.split(' ')[2]).toBe(fit.split(' ')[2])
})

it('切回平面保留原图框，窗口改变或小图收起不影响缩放，重进项目复位', () => {
  const { svg, floor, pointer, box, wheel, fit, mini, main, reopen } = setup()
  let width = 1200
  Object.defineProperties(svg, {
    clientWidth: { get: () => width },
    clientHeight: { get: () => width * 0.7 },
    getBoundingClientRect: { value: () => ({ left: 200, top: 100, width, height: width * 0.7 }) },
  })
  wheel()
  pointer(floor, 'pointerdown', 200, 200)
  pointer(svg, 'pointermove', 310, 250)
  pointer(svg, 'pointerup', 310, 250)
  const adjusted = box()
  expect(adjusted).not.toBe(fit)
  for (const size of [820, 1200, 960]) {
    mini()
    width = size
    main()
    expect(box()).toBe(adjusted)
  }
  reopen()
  expect(box()).toBe(fit)
})
it('默认视图和双击复位后的全图不随三维切换放大', () => {
  const { box, fit, mini, main, wheel, floor } = setup()
  mini()
  main()
  expect(box()).toBe(fit)
  wheel()
  fireEvent.doubleClick(floor)
  mini()
  main()
  expect(box()).toBe(fit)
})
