import { it, expect, vi } from 'vitest'
import { act, renderHook } from '@testing-library/react'
import type { Fixture } from '@store/shared'
import { editFixtureOutline, fixtureOutline, FixtureSchema } from '@store/shared'
import { useWallBaseOutline } from './useWallBaseOutline.ts'

const rect: Fixture = {
  id: 'rect',
  kind: 'hollow_partition',
  cx: 1,
  cz: 1,
  w: 1.4,
  d: 0.35,
  h: 3.2,
}
it('只切模式不写入，拖动整边仅在释放时提交，保存后恢复多边形并可转回矩形', () => {
  const onApply = vi.fn()
  const { result, rerender } = renderHook(
    (fixture: Fixture) =>
      useWallBaseOutline({ fixture, onApply, onStartPlan: vi.fn(), snapPoint: (p) => p }),
    { initialProps: rect },
  )
  act(() => result.current.editor.onToggle())
  expect(result.current.editor).toMatchObject({ editing: true, orth: false, lock: false })
  act(() => {
    result.current.editor.onOrth()
    result.current.editor.onLock()
  })
  act(() => result.current.editor.onToggle())
  act(() => result.current.editor.onToggle())
  expect(result.current.editor).toMatchObject({ orth: true, lock: true })
  act(() => result.current.layer!.onEdgeMove(0, [0.01, 0.09], false, true))
  expect(onApply).not.toHaveBeenCalled()
  act(() => result.current.layer!.onEdgeMove(0, [0.01, 0.09], true, true))
  expect(onApply).toHaveBeenCalledTimes(1)
  const edited = editFixtureOutline(rect, onApply.mock.calls[0]![1])
  if ('error' in edited) throw Error(edited.error)
  const saved = FixtureSchema.parse(JSON.parse(JSON.stringify(edited.fixture)))
  expect(fixtureOutline(saved)[0]![1]).toBeCloseTo(0.925)
  act(() => result.current.close())
  rerender(saved)
  expect(result.current.editor.editing).toBe(true)
  act(() => result.current.editor.onToggle())
  expect(onApply).toHaveBeenLastCalledWith(rect.id, { type: 'rectangle' })
})

it('自由编辑时删除整墙或显式选中的节点，点回墙体后不再删除节点', () => {
  const onApply = vi.fn(),
    drop = vi.fn()
  const { result } = renderHook(() =>
    useWallBaseOutline({ fixture: rect, onApply, onStartPlan: vi.fn(), snapPoint: (p) => p }),
  )
  act(() => result.current.editor.onToggle())
  act(() => result.current.removeSelection(drop))
  expect(drop).toHaveBeenCalledWith(rect.id)
  expect(result.current.editingId).toBeNull()
  act(() => result.current.editor.onToggle())
  act(() => result.current.layer!.onSelect({ kind: 'vertex', index: 1 }))
  act(() => result.current.removeSelection(drop))
  expect(onApply).toHaveBeenCalledWith(rect.id, { type: 'remove', vertex: 1 })
  expect(drop).toHaveBeenCalledTimes(1)
  act(() => result.current.selectBody(rect.id))
  act(() => result.current.removeSelection(drop))
  expect(drop).toHaveBeenCalledTimes(2)
  expect(onApply).toHaveBeenCalledTimes(1)
})
it('重开多边形后选边删除整墙，三点墙选节点时保护整墙', () => {
  const fixture: Fixture = {
    ...rect,
    outline: [
      [-0.5, -0.5],
      [0.5, -0.5],
      [0.5, 0.5],
    ],
  }
  const onApply = vi.fn(),
    drop = vi.fn()
  const { result } = renderHook(() =>
    useWallBaseOutline({ fixture, onApply, onStartPlan: vi.fn(), snapPoint: (p) => p }),
  )
  act(() => result.current.layer!.onSelect({ kind: 'vertex', index: 1 }))
  act(() => result.current.removeSelection(drop))
  expect(onApply).not.toHaveBeenCalled()
  expect(drop).not.toHaveBeenCalled()
  expect(result.current.editor.error).toBeTruthy()
  act(() => result.current.layer!.onSelect({ kind: 'edge', index: 1 }))
  act(() => result.current.removeSelection(drop))
  expect(drop).toHaveBeenCalledWith(rect.id)
})
