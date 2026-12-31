import { describe, expect, it, vi } from 'vitest'
import { rectangleSpace, ledFaces, baseLedFaces, makeLed } from '@store/shared'
import type { Fixture, LayoutItem } from '@store/shared'
import { divideWall } from './wall-seam-rules.ts'
import type { Panel } from './wall-seam-rules.ts'
import { SeamPlanner } from './wall-seam-plan.ts'
import type { SeamInput } from './wall-seam-plan.ts'
import { WallSeamLayer } from './wall-seam-layer.ts'

const brand: Panel = { kind: 'brand', start: 1.8, end: 3, bottom: 1.8, top: 2.15 }
const mm = (cuts: { at: number }[]) => cuts.map((c) => Math.round(c.at * 1000))
const si2 = (modules: Panel[], width = 4.8) => divideWall('SI2.0', width, 3.2, modules)
const space = rectangleSpace(4.8, 4, 3.2)
const cabinet: LayoutItem = {
  id: 'cab',
  assetId: null,
  function: 'accessory_cabinet',
  name: '配件柜',
  rotation: 0,
  w: 2.4,
  d: 0.54,
  h: 2.4,
  cx: 2.4,
  cz: 0.27,
  locked: false,
  placeholder: false,
}
const base: Fixture = {
  id: 'base',
  kind: 'hollow_partition',
  cx: 2.4,
  cz: 2,
  w: 3.6,
  d: 0.2,
  h: 3.2,
}
function input(items: LayoutItem[] = [], fixtures: Fixture[] = []): SeamInput {
  return {
    space,
    shop: 'side_hall',
    si: 'SI2.0',
    facade: true,
    layout: { schemaVersion: 3, planning: null, items, fixtures },
  }
}

describe('SI wall divisions', () => {
  it.each(['SI1.0', 'SI2.0'] as const)('%s 活动家具靠墙、贴基层和移开均不参与分缝', (si) => {
    const planner = new SeamPlanner()
    const data = { ...input([], [base]), si }
    const plain = planner.plan(data)
    const props: LayoutItem[] = [
      {
        ...cabinet,
        assetId: si === 'SI1.0' ? 'asset-34320268' : 'asset-33660153',
        function: 'side_cabinet',
        name: '1.8米边桌配件柜（带托盘）',
      },
      {
        ...cabinet,
        assetId: 'asset-752992',
        function: 'side_cabinet',
        name: '边桌储物柜',
        mount: 'floor',
      },
      { ...cabinet, function: 'island_table', name: '中岛桌' },
      { ...cabinet, function: 'cashier', name: '收银台' },
    ]
    const run = (item: LayoutItem, capture = false) =>
      planner.plan({ ...data, layout: { ...data.layout, items: [item] } }, capture)
    for (const prop of props) {
      for (const cz of [0.25, 1.65, 1]) {
        const moved = { ...prop, w: 1.8, d: 0.5, cx: 2.1, cz }
        expect(run(moved)).toEqual(plain)
        expect(run(moved, true)).toEqual(plain)
      }
    }
    expect(run(cabinet)).not.toEqual(plain)
    expect(run({ ...cabinet, cz: 1.63 })).not.toEqual(plain)
  })

  it('divides ordinary SI1 walls equally but keeps standalone steel returns', () => {
    expect(mm(divideWall('SI1.0', 4.8, 3.2, []).cuts)).toEqual([1200, 2400, 3600])
    expect(mm(divideWall('SI1.0', 4.8, 3.2, [brand]).cuts)).toEqual([200, 1675, 3125, 4600])
    expect(divideWall('SI1.0', 1.6, 3.2, [brand]).review).toBe(true)
  })
  it('aligns SI1 modules even beside branding and equally divides the remaining area', () => {
    const panels: Panel[] = [
      { kind: 'cabinet', start: 0.8, end: 3.2, bottom: 0, top: 2.4 },
      { kind: 'cabinet', start: 0.6, end: 4.2, bottom: 0, top: 2.4 },
      { kind: 'display', start: 0.4, end: 2.4, bottom: 1.2, top: 2.4 },
      { ...brand, kind: 'leica', start: 1.405, end: 3.395 },
    ]
    for (const panel of panels) {
      expect(divideWall('SI1.0', 4.8, 3.2, [panel])).toEqual(si2([panel]))
      expect(divideWall('SI1.0', 4.8, 3.2, [panel, brand])).toEqual(si2([panel]))
    }
  })
  it('keeps the original SI1 grey wall and aluminium faces, excluding white gypsum on capture', () => {
    const planner = new SeamPlanner()
    const first = { ...input([], [base]), si: 'SI1.0' as const }
    const faces = planner.plan(first)
    expect(mm(faces[0]!.cuts)).toEqual([1200, 2400, 3600])
    expect(faces.filter((f) => !f.boundary && f.cuts.length)).toHaveLength(2)
    const painted = {
      ...first,
      layout: { ...first.layout, fixtures: [{ ...base, finish: 'matte_white_gypsum' as const }] },
    }
    const preview = planner.plan(painted)
    expect(preview).toEqual(faces.filter((f) => f.boundary))
    expect(planner.plan(painted, true)).toEqual(preview)
  })
  it('centres SI2 feature sheets, while regular walls get equal infill', () => {
    expect(mm(si2([brand], 4).cuts)).toEqual([800, 2000, 3200])
    expect(mm(si2([], 4).cuts)).toEqual([1000, 2000, 3000])
  })
  it('adds the extra 3.6 m cabinet joint only above the cabinet', () => {
    const cuts = si2([
      { ...brand, kind: 'cabinet', start: 0.6, end: 4.2, bottom: 0, top: 2.4 },
    ]).cuts
    expect(mm(cuts)).toEqual([600, 2400, 4200])
    expect(cuts[1]).toMatchObject({ bottom: 2.4, top: 3.2 })
  })
  it('keeps wide display infill below the screen and masks Leica artwork', () => {
    const cuts = si2([{ kind: 'display', start: 0.4, end: 2.4, bottom: 1.2, top: 2.4 }], 2.8).cuts
    expect(mm(cuts)).toEqual([400, 1400, 2400])
    expect(cuts[1]?.top).toBe(1.2)
    const leica = si2([{ ...brand, kind: 'leica', start: 1.405, end: 3.395 }]).cuts
    expect(mm(leica)).toEqual([1200, 2400, 2400, 3600])
    expect(leica[1]?.top).toBe(1.8)
    expect(leica[2]?.bottom).toBe(2.15)
  })
  it.each(['SI1.0', 'SI2.0'] as const)(
    '%s skips the open entrance and gypsum and updates only affected faces',
    (si) => {
      const planner = new SeamPlanner()
      const data = { ...input([cabinet], [{ ...base, finish: 'matte_white_gypsum' }]), si }
      const before = planner.plan(data)
      expect(before).toHaveLength(3)
      expect(mm(before[0]!.cuts)).toEqual([1200, 3600])
      const moved = planner.plan({
        ...data,
        layout: { ...data.layout, items: [{ ...cabinet, cx: 2 }] },
      })
      expect(mm(moved[0]!.cuts)).toEqual([800, 3200, 4000])
      expect(moved[1]).toBe(before[1])
      expect(moved[2]).toBe(before[2])
    },
  )
  it.each(['广告机', '灯箱'])(
    'aligns SI1 %s and preserves the lower seam on material capture',
    (name) => {
      const panel: LayoutItem = {
        ...cabinet,
        name,
        function: name === '灯箱' ? 'signage' : 'screen',
        mount: 'embedded',
        cx: 2,
        cz: -0.04,
        w: 2,
        d: 0.08,
        h: 1.2,
        elevation: 1.2,
      }
      const planner = new SeamPlanner()
      const data = { ...input([panel]), si: 'SI1.0' as const }
      const preview = planner.plan(data)[0]!.cuts
      expect(mm(preview)).toEqual([1000, 2000, 3000, 3900])
      expect(preview[1]!.top).toBe(1.2)
      expect(planner.plan(data, true)[0]!.cuts).toEqual(preview)
    },
  )
  it('recognises a flush embedded panel on a rotated partition and ignores facade branding', () => {
    const panel: LayoutItem = {
      ...cabinet,
      name: '广告机',
      function: 'screen',
      mount: 'embedded',
      cx: 2.46,
      cz: 2,
      w: 0.08,
      d: 2,
      h: 1.2,
      elevation: 1.2,
      rotation: 90,
    }
    const planner = new SeamPlanner()
    const faces = planner.plan(input([panel], [{ ...base, rotation: 90 }]))
    expect(faces.some((f) => !f.boundary && f.cuts.some((c) => c.top === 1.2))).toBe(true)
    const logo: LayoutItem = {
      ...cabinet,
      name: '影石',
      function: 'signage',
      mount: 'wall',
      h: 0.35,
    }
    const first = { ...input([logo]), si: 'SI1.0' as const }
    expect(planner.plan(first)[0]?.cuts).toHaveLength(4)
    expect(
      planner.plan({
        ...first,
        layout: {
          ...first.layout,
          items: [
            { ...logo, facadeMount: { point: [0, 0], outward: [1, 0], depthAxis: 'z', recess: 0 } },
          ],
        },
      })[0]?.cuts,
    ).toHaveLength(3)
  })
  it('coalesces changes, revalidates a capture and clears disabled batches', () => {
    const layer = new WallSeamLayer()
    const report = vi.fn()
    const data = input([cabinet], [base])
    layer.set(data, report)
    layer.set(data, report)
    layer.flush()
    const positions = layer.boundary.geometry.getAttribute('position')
    expect(report).toHaveBeenCalledTimes(1)
    expect(layer.boundary.visible).toBe(true)
    expect(positions.getX(0)).toBeCloseTo(1.199, 4)
    const next = {
      ...data,
      layout: { ...data.layout, items: [cabinet, { ...cabinet, function: 'seating' as const }] },
    }
    layer.set(next, report)
    layer.flush()
    expect(report).toHaveBeenCalledTimes(1)
    const version = 'version' in positions ? positions.version : 0
    layer.flush(true)
    expect(report).toHaveBeenCalledTimes(2)
    expect('version' in positions ? positions.version : 0).toBeGreaterThan(version)
    expect(layer.boundary.geometry.getAttribute('position')).toBe(positions)
    layer.set(undefined, report)
    layer.flush()
    expect(layer.boundary.visible).toBe(false)
    expect(layer.group.children.every((mesh) => !mesh.visible)).toBe(true)
    layer.dispose()
  })
})

describe('门体与分缝', () => {
  const door = {
    id: 'door',
    kind: 'fire' as const,
    fixtureId: 'base',
    edge: 2,
    width: 1.6,
    height: 2.2,
    sill: 0,
    offset: 0.5,
    angle: 90,
    hinge: 'left' as const,
    swing: 'out' as const,
    leaves: 2 as const,
  }
  it.each(['SI1.0', 'SI2.0'] as const)(
    '%s 通行门两侧跟随，门楣分缝止于门顶，移位删除不残留',
    (si) => {
      const planner = new SeamPlanner()
      const req = input([], [base])
      req.si = si
      const run = (offset: number) =>
        planner
          .plan({ ...req, layout: { ...req.layout, doors: [{ ...door, offset }] } })
          .filter((f) => !f.boundary && f.length > 3)
      const original = planner.plan(req)
      const front = run(0.5)
      expect(front).toHaveLength(2)
      for (const f of front) {
        const start = f.tangent[0] > 0 ? 0.5 : 1.5
        expect(mm(f.cuts)).toEqual(expect.arrayContaining([start * 1000, start * 1000 + 1600]))
        expect(f.cuts.find((c) => Math.abs(c.at - start - 0.8) < 0.001)?.bottom).toBeCloseTo(2.2)
      }
      expect(run(0.7).map((f) => mm(f.cuts))).not.toEqual(front.map((f) => mm(f.cuts)))
      expect(planner.plan(req)).toEqual(original)
    },
  )
  it.each(['SI1.0', 'SI2.0'] as const)(
    '%s 矮门对齐灯箱边框时保留边框缝，仅截断画面内部的门边缝',
    (si) => {
      const short: Panel = { kind: 'door', start: 0.5, end: 1.1, bottom: 0, top: 1.1 }
      const display: Panel = { kind: 'display', start: 0.5, end: 2.5, bottom: 1.2, top: 2.4 }
      for (const modules of [
        [short, display],
        [display, short],
      ]) {
        const { cuts } = divideWall(si, 3.6, 3.2, modules)
        expect(cuts).toEqual([
          { at: 0.5, bottom: 0, top: 3.2 },
          { at: 1.1, bottom: 0, top: 1.2 },
          { at: 1.5, bottom: 0, top: 1.2 },
          { at: 2.5, bottom: 0, top: 3.2 },
        ])
      }
      const right = divideWall(si, 3.6, 3.2, [short, { ...display, start: 0.8, end: 1.1 }]).cuts
      expect(right.filter((c) => c.at === 1.1)).toEqual([{ at: 1.1, bottom: 0, top: 3.2 }])
      expect(right.find((c) => c.at === 0.5)?.top).toBe(3.2)
    },
  )
  it.each(['灯箱', '电视', '55寸广告机'])('门上%s移除后恢复分缝，预览与渲染一致', (name) => {
    const panel: LayoutItem = {
      ...cabinet,
      function: name === '灯箱' ? 'signage' : 'screen',
      name,
      mount: 'embedded',
      w: 2,
      d: 0.08,
      h: 1.2,
      elevation: 1.2,
      cx: 1.5,
      cz: -0.04,
    }
    const planner = new SeamPlanner()
    const req = input([panel])
    req.layout.doors = [
      { ...door, kind: 'access', fixtureId: null, edge: 0, width: 0.6, height: 1.1, leaves: 1 },
    ]
    const front = (data: SeamInput, capture = false) =>
      planner
        .plan(data, capture)[0]!
        .cuts.filter((c) => [500, 1100].includes(Math.round(c.at * 1000)))
    expect(front(req).map((c) => c.top)).toEqual([3.2, 1.2])
    expect(front(req, true).map((c) => c.top)).toEqual([3.2, 1.2])
    expect(front({ ...req, layout: { ...req.layout, items: [] } }).map((c) => c.top)).toEqual([
      3.2, 3.2,
    ])
  })
  it('暗门仅影响正面，通行门可联动原墙', () => {
    const req = input([], [base])
    const planter = new SeamPlanner()
    const result = planter.plan({
      ...req,
      layout: { ...req.layout, doors: [{ ...door, kind: 'access', width: 0.6, sill: 0.25 }] },
    })
    const front = result.filter((f) => !f.boundary && f.length > 3)
    expect(front.filter((f) => mm(f.cuts).includes(500) || mm(f.cuts).includes(3100))).toHaveLength(
      1,
    )
    const original = planter.plan({
      ...req,
      layout: { ...req.layout, doors: [{ ...door, kind: 'glass', fixtureId: null, edge: 0 }] },
    })
    expect(
      original.some((f) => f.boundary && mm(f.cuts).includes(500) && mm(f.cuts).includes(2100)),
    ).toBe(true)
  })
})

describe('LED 显示区域优先于墙面分缝', () => {
  it.each(['SI1.0', 'SI2.0'] as const)('%s 原墙按上下边裁缝，移屏复原，渲染复核一致', (si) => {
    const screen = makeLed(ledFaces(space, [])[0]!, 'led', {
      columns: 10,
      rows: 4,
      bottom: 0.8,
      offset: 1.6,
    })!
    const source = { ...input([screen]), si }
    const planner = new SeamPlanner()
    const preview = planner.plan(source)
    expect(preview[0]!.cuts).toEqual([
      { at: 1.2, bottom: 0, top: 3.2 },
      { at: 2.4, bottom: 0, top: 0.8 },
      { at: 2.4, bottom: 2.08, top: 3.2 },
      { at: expect.closeTo(3.6, 6), bottom: 0, top: 3.2 },
    ])
    expect(planner.plan(source, true)).toEqual(preview)
    const removed = planner.plan({ ...source, layout: { ...source.layout, items: [] } })
    expect(mm(removed[0]!.cuts)).toEqual([1200, 2400, 3600])
  })
  it('转角屏分别遮住两个面', () => {
    const corner = ledFaces(space, []).find((f) => f.corner)!
    const item = makeLed(corner, 'led', { left: 10, columns: 20, rows: 4, bottom: 0.8 })!
    const faces = new SeamPlanner().plan(input([item]))
    expect(faces.filter((f) => f.cuts.some((c) => c.top === 0.8))).toHaveLength(2)
  })
  it('嵌入基层的屏只遮正面，保留后背完整分缝', () => {
    const face = baseLedFaces(base).find((f) => !f.corner && f.length > 3)!
    const item = makeLed(face, 'led', { columns: 20, rows: 4, bottom: 0.8 })!
    const faces = new SeamPlanner()
      .plan(input([item], [base]))
      .filter((f) => !f.boundary && f.length > 3)
    expect(faces.map((f) => f.cuts.length).sort()).toEqual([2, 4])
  })
})

it('三维预览与渲染复核的分缝网格均避开 LED，包括屏边刚好压在缝中心的情况', () => {
  const screen = makeLed(ledFaces(space, [])[0]!, 'led', {
    columns: 15,
    rows: 4,
    bottom: 0.8,
    offset: 1.2,
  })!
  const layer = new WallSeamLayer()
  layer.set(input([screen]), vi.fn())
  for (const recheck of [false, true]) {
    layer.flush(recheck)
    const g = layer.boundary.geometry,
      pos = g.getAttribute('position')
    let found = 0
    for (let i = 0; i < g.drawRange.count; i += 6) {
      if (Math.abs(pos.getZ(i)) > 0.002) continue
      found++
      expect(pos.getY(i + 2) <= 0.80001 || pos.getY(i) >= 2.07999).toBe(true)
    }
    expect(found).toBe(6)
  }
  layer.dispose()
})
