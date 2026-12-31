import { afterEach, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import {
  customLogoAsset,
  rectangleSpace,
  LayoutSchema,
  assetFitProblem,
  wallArtSize,
} from '@store/shared'
import type { Asset } from '@store/shared'
import { PropertiesPanel } from './PropertiesPanel.tsx'
import { editorReducer, initialEditorState, catalogItem } from '../editor-state.ts'
afterEach(cleanup)
const space = rectangleSpace(8, 6, 3.2),
  asset = customLogoAsset(),
  empty = LayoutSchema.parse({ schemaVersion: 3, items: [], fixtures: [], planning: null })
const logo = { ...catalogItem(empty, asset, 2, 2), elevation: 1.5, mount: 'wall' as const }
it('LOGO独立宽高能通过保存校验，旋转与撤回保留实际尺寸', () => {
  const initial = initialEditorState({ ...empty, items: [logo] })
  const edited = editorReducer(initial, {
    type: 'resizeLogo',
    id: logo.id,
    width: 2,
    height: 0.5,
    locked: false,
    asset,
    space,
  })
  const item = edited.layout.items[0]!
  expect(wallArtSize(item)).toMatchObject({ w: 2, h: 0.5 })
  expect(assetFitProblem(item, asset)).toBeNull()
  expect(LayoutSchema.parse(edited.layout).items[0]).toEqual(item)
  const turned = editorReducer(edited, { type: 'rotate', id: item.id, by: 90, asset })
  expect(wallArtSize(turned.layout.items[0]!)).toMatchObject({ w: 2, h: 0.5 })
  expect(editorReducer(turned, { type: 'undo' }).layout).toEqual(edited.layout)
})
it('LOGO默认锁定，复制与删除均为标题小按钮', () => {
  const dispatch = vi.fn(),
    copy = vi.fn()
  render(
    <PropertiesPanel
      selected={logo}
      assetMap={new Map([[asset.id, asset]])}
      space={space}
      dispatch={dispatch}
      onRotate={vi.fn()}
      onDuplicate={copy}
    />,
  )
  expect(screen.getByRole('button', { name: '锁定比例' }).getAttribute('aria-pressed')).toBe('true')
  fireEvent.click(screen.getByRole('button', { name: '复制同款' }))
  expect(copy).toHaveBeenCalledOnce()
  const width = screen.getByRole('spinbutton', { name: '宽度' })
  fireEvent.change(width, { target: { value: '2000' } })
  fireEvent.blur(width)
  expect(dispatch).toHaveBeenLastCalledWith(
    expect.objectContaining({ type: 'resizeLogo', locked: true, width: 2 }),
  )
  fireEvent.click(screen.getByRole('button', { name: '平面位置' }))
  expect(screen.getByRole('group', { name: '平面位置' })).toBeDefined()
  fireEvent.keyDown(screen.getByRole('button', { name: '平面位置' }), { key: 'Escape' })
  expect(screen.queryByRole('group', { name: '平面位置' })).toBeNull()
})
it('隔板按长短边命名，无平面位置入口并支持矮墙', () => {
  const dispatch = vi.fn()
  render(
    <PropertiesPanel
      selected={null}
      fixture={{ id: 'f', kind: 'hollow_partition', cx: 2, cz: 2, w: 0.12, d: 2, h: 3.2 }}
      space={space}
      assetMap={new Map()}
      dispatch={dispatch}
      onRotate={vi.fn()}
    />,
  )
  expect(screen.getByRole<HTMLInputElement>('spinbutton', { name: '长度' }).value).toBe('2000')
  expect(screen.queryByRole('button', { name: '平面位置' })).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: '矮墙' }))
  expect(dispatch).toHaveBeenLastCalledWith({
    type: 'updateFixture',
    id: 'f',
    patch: { h: 1.2 },
    group: null,
  })
})
it('广告机换规格保留顶边中点、画面及横竖方向，越过地面拒绝', () => {
  const a = {
    ...asset,
    id: 'asset-11479197',
    name: '75寸广告机',
    function: 'screen',
    footprint: { w: 1.69, d: 0.05, h: 0.958 },
  } as Asset
  const b = { ...a, id: 'asset-11525433', footprint: { w: 1.94, d: 0.05, h: 1.12 } }
  const item = { ...catalogItem(empty, a, 3, 2), elevation: 1.2, mount: 'wall' as const }
  const state = initialEditorState({ ...empty, items: [item] })
  const next = editorReducer(state, {
    type: 'setScreenSize',
    id: item.id,
    asset: b,
    spaceHeight: 3.2,
  }).layout.items[0]!
  expect(next.cx).toBe(item.cx)
  expect(next.cz).toBe(item.cz)
  expect(next.elevation! + next.h).toBeCloseTo(item.elevation + item.h)
  expect(next.assetId).toBe(b.id)
  expect(
    editorReducer(initialEditorState({ ...empty, items: [{ ...item, elevation: 0 }] }), {
      type: 'setScreenSize',
      id: item.id,
      asset: b,
      spaceHeight: 3.2,
    }).layout.items[0]!.assetId,
  ).toBe(a.id)
})

it('标准标识的平面位置收进离地右侧并保留位置编辑', () => {
  const standard = { ...asset, id: 'asset-standard-logo', name: '影石标识' }
  const item = { ...logo, assetId: standard.id, name: standard.name }
  const dispatch = vi.fn()
  render(
    <PropertiesPanel
      selected={item}
      assetMap={new Map([[standard.id, standard]])}
      space={space}
      dispatch={dispatch}
      onRotate={vi.fn()}
    />,
  )
  expect(screen.queryByRole('spinbutton', { name: '水平位置' })).toBeNull()
  expect(screen.queryByRole('spinbutton', { name: '垂直位置' })).toBeNull()
  const button = screen.getByRole('button', { name: '平面位置' })
  expect(button.closest('.cp-row')?.textContent).toContain('离地')
  fireEvent.click(button)
  const x = screen.getByRole('spinbutton', { name: '水平位置' })
  fireEvent.change(x, { target: { value: '2800' } })
  fireEvent.blur(x)
  expect(dispatch).toHaveBeenLastCalledWith({ type: 'move', id: item.id, cx: 2.8, cz: item.cz })
  fireEvent.keyDown(screen.getByRole('group', { name: '平面位置' }), { key: 'Escape' })
  expect(screen.queryByRole('spinbutton', { name: '水平位置' })).toBeNull()
})

it.each([0, 90, 180, 270])('55寸原生竖屏在 %i° 墙面保留顶边、厚度贴合和横竖选项', (rotation) => {
  const a: Asset = {
    ...asset,
    id: 'asset-11479197',
    name: '75寸广告机',
    function: 'screen',
    footprint: { w: 1.69, d: 0.05, h: 0.958 },
    installation: 'embedded',
    front: '+Z',
  }
  const small: Asset = {
    ...a,
    id: 'asset-2597250',
    name: '55寸竖屏广告机',
    footprint: { w: 0.717, d: 0.071, h: 1.235 },
  }
  const turned = rotation % 180 !== 0
  const item = {
    ...catalogItem(empty, a, 3, 2),
    rotation,
    w: turned ? 0.05 : 1.69,
    d: turned ? 1.69 : 0.05,
    elevation: 1.442,
    mount: 'embedded' as const,
  }
  const sized = editorReducer(initialEditorState({ ...empty, items: [item] }), {
    type: 'setScreenSize',
    id: item.id,
    asset: small,
    spaceHeight: 3.2,
  })
  const horizontal = sized.layout.items[0]!
  expect(wallArtSize(horizontal)).toEqual({ w: 1.235, h: 0.717, d: 0.071 })
  expect(horizontal.elevation! + horizontal.h).toBeCloseTo(2.4)
  expect(assetFitProblem(horizontal, small)).toBeNull()
  const normal = [0, -1, 0, 1][rotation / 90]!
  const nz = [1, 0, -1, 0][rotation / 90]!
  expect(horizontal.cx + (normal * 0.071) / 2).toBeCloseTo(item.cx + (normal * 0.05) / 2, 6)
  expect(horizontal.cz + (nz * 0.071) / 2).toBeCloseTo(item.cz + (nz * 0.05) / 2, 6)
  const vertical = editorReducer(sized, {
    type: 'setScreenOrientation',
    id: item.id,
    asset: small,
    orientation: 'portrait',
    spaceHeight: 3.2,
  })
  const panel = vertical.layout.items[0]!
  expect(wallArtSize(panel)).toEqual(small.footprint)
  expect(assetFitProblem(panel, small)).toBeNull()
  expect(panel.elevation! + panel.h).toBeCloseTo(2.4)
  expect(
    editorReducer(vertical, { type: 'setScreenSize', id: item.id, asset: a, spaceHeight: 3.2 })
      .layout.items[0]?.h,
  ).toBe(1.69)
})
