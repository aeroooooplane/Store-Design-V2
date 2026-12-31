import { cleanup, fireEvent, render } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { rectangleSpace } from '@store/shared'
import type { Fixture, LayoutItem } from '@store/shared'
import { usePlanDrag } from './usePlanDrag.ts'

afterEach(cleanup)
const base: Fixture = { id: 'base', kind: 'hollow_partition', cx: 3, cz: 0.25, w: 5, d: 0.5, h: 3 }
const space = rectangleSpace(6, 4, 3)

it.each(['embedded', 'wall'] as const)('基层边线覆盖 %s 模型时，点击优先选择该模型', (mount) => {
  const item: LayoutItem = {
    id: 'display',
    assetId: null,
    name: '广告机',
    function: 'screen',
    mount,
    cx: 3,
    cz: mount === 'wall' ? 0.525 : 0.475,
    w: 1.69,
    d: 0.05,
    h: 0.96,
    rotation: 0,
    locked: false,
    placeholder: true,
  }
  const dispatch = vi.fn()
  function TestPlan() {
    const drag = usePlanDrag(
      space,
      'side_hall',
      { schemaVersion: 3, items: [item], fixtures: [base], planning: null },
      dispatch,
      () => '+Z',
      false,
      undefined,
      undefined,
      true,
    )
    return (
      <svg ref={drag.svgRef}>
        <g className="plan-item mounted" data-item-id={item.id}>
          <rect />
        </g>
        <line onPointerDown={(e) => drag.onFixtureResize(base, 'maxZ', e)} />
      </svg>
    )
  }
  const { container } = render(<TestPlan />)
  const svg = container.querySelector('svg')!
  const edge = container.querySelector('line')!
  const symbol = container.querySelector('rect')!
  // jsdom has no SVG layout engine. Supply the browser's hit order for the overlap.
  const doc = svg.ownerDocument
  const previous = Object.getOwnPropertyDescriptor(doc, 'elementsFromPoint')
  Object.defineProperty(svg, 'getScreenCTM', { value: () => null })
  Object.defineProperty(doc, 'elementsFromPoint', {
    configurable: true,
    value: () => [edge, symbol, svg],
  })
  try {
    fireEvent(edge, new MouseEvent('pointerdown', { button: 0, bubbles: true }))
    expect(dispatch).toHaveBeenCalledExactlyOnceWith({ type: 'select', id: item.id })
  } finally {
    if (previous) Object.defineProperty(doc, 'elementsFromPoint', previous)
    else Reflect.deleteProperty(doc, 'elementsFromPoint')
  }
})
