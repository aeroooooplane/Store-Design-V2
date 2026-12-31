import { render, fireEvent } from '@testing-library/react'
import { it, expect, vi } from 'vitest'
import { readArcFixture, type Fixture } from '@store/shared'
import { useArcWall } from './useArcWall.tsx'
vi.mock('../plan-editor/usePlanDrag.ts', () => ({
  toWorld: (_: unknown, e: PointerEvent) => [e.clientX, e.clientY],
}))
it('draws, drags offset, corrects numeric input, commits once and cancels a re-edit', () => {
  const save = vi.fn<(f: Fixture) => void>()
  function Demo() {
    const arc = useArcWall(3.2, (p) => p, save)
    return (
      <>
        <button onClick={() => arc.open(save.mock.calls[0]?.[0])}>开始</button>
        {arc.tools}
        <svg>{arc.layer}</svg>
      </>
    )
  }
  const ui = render(<Demo />)
  const click = (s: string) => fireEvent.click(ui.getByText(s))
  click('开始')
  const layer = ui.container.querySelector('g')!
  Object.defineProperty(layer, 'setPointerCapture', { value: () => {} })
  const down = (clientX: number, clientY: number) =>
    fireEvent(layer, new MouseEvent('pointerdown', { bubbles: true, clientX, clientY }))
  down(0, 2)
  down(2, 0)
  down(4, 2)
  down(2, 1)
  expect((ui.getByLabelText('偏移距离') as HTMLInputElement).value).toBe('1000')
  fireEvent.pointerUp(layer)
  fireEvent.change(ui.getByLabelText('偏移距离'), { target: { value: '250' } })
  click('外侧')
  expect(save).not.toHaveBeenCalled()
  click('生成基层')
  expect(readArcFixture(save.mock.calls[0]![0])?.offset).toBeCloseTo(0.25)
  click('开始')
  click('内侧')
  click('取消')
  expect(save).toHaveBeenCalledTimes(1)
})
