import { useState, useRef } from 'react'
import type { PointerEvent } from 'react'
import { arcCircle, buildArcFixture, readArcFixture, fixtureOutline, distance } from '@store/shared'
import type { Fixture, Point, ArcPoints } from '@store/shared'
import { toWorld } from '../plan-editor/usePlanDrag.ts'

interface Draft {
  seed: Fixture
  points: Point[]
  mm: string
  side: number
}
export function useArcWall(
  height: number,
  snap: (p: Point, id: string) => Point,
  save: (fixture: Fixture) => void,
) {
  const [draft, set] = useState<Draft | null>(null)
  const [hover, hoverAt] = useState<Point | null>(null)
  const drag = useRef<number | null>(null)
  function close() {
    set(null)
    hoverAt(null)
    drag.current = null
  }
  function open(seed?: Fixture) {
    const arc = seed && readArcFixture(seed)
    set({
      seed: seed ?? { id: '', kind: 'hollow_partition', w: 1, d: 1, cx: 0, cz: 0, h: height },
      points: arc ? [...arc.points] : [],
      mm: arc ? String(Math.round(Math.abs(arc.offset) * 1000)) : '200',
      side: arc && arc.offset < 0 ? -1 : 1,
    })
    hoverAt(null)
    drag.current = null
  }
  if (!draft) return { open, close, active: false, tools: null, layer: null }
  const { points, seed, mm, side } = draft
  const picks = points.length === 3 ? points : hover ? [...points, hover] : points
  const triple: ArcPoints | null = picks.length === 3 ? [picks[0]!, picks[1]!, picks[2]!] : null
  const shape = triple && buildArcFixture(seed, triple, (side * Number(mm)) / 1000)
  const circle = triple && arcCircle(triple)
  const ready = points.length === 3
  const hint = ready
    ? shape && 'error' in shape
      ? shape.error
      : '拖动控制点改弧，拖动墙面改偏移'
    : ['点选起点', '点选弧上点', '点选终点'][points.length]
  function update(e: PointerEvent<SVGGElement>, down = false) {
    if (!draft) return
    e.stopPropagation()
    const p = toWorld(e.currentTarget.ownerSVGElement, e)
    if (!p) return
    const q = e.altKey ? p : snap(p, seed.id)
    if (down) {
      if (e.button !== 0) return
      const hit = points.findIndex((a) => distance(a, p) < 0.105)
      if (hit < 0 && !ready) {
        set({ ...draft, points: [...points, q] })
        hoverAt(null)
        return
      }
      drag.current = hit
      e.currentTarget.setPointerCapture(e.pointerId)
      if (hit >= 0) return
    }
    if (drag.current === null) {
      if (!ready) hoverAt(q)
      return
    }
    if (drag.current >= 0) {
      set({ ...draft, points: points.map((a, i) => (i === drag.current ? q : a)) })
      return
    }
    if (circle && !('error' in circle)) {
      const delta = distance(p, circle.center) - circle.radius
      set({ ...draft, side: delta < 0 ? -1 : 1, mm: String(Math.round(Math.abs(delta) * 1000)) })
    }
  }
  const line = picks.map((p) => p.join(',')).join(' ')
  const tools = (
    <div
      className="toolbar notice placement-controls"
      style={{ flexWrap: 'wrap', gap: 6, pointerEvents: 'auto' }}
      onKeyDown={(e) => {
        if (e.key !== 'Escape') e.stopPropagation()
      }}
    >
      <strong>三点成弧</strong>
      <span role="status">{hint}</span>
      <label>
        偏移{' '}
        <input
          aria-label="偏移距离"
          type="number"
          min="10"
          step="10"
          style={{ width: 78 }}
          value={mm}
          onChange={(e) => set({ ...draft, mm: e.target.value })}
        />{' '}
        mm
      </label>
      {[1, -1].map((s) => (
        <button
          key={s}
          type="button"
          aria-pressed={side === s}
          onClick={() => set({ ...draft, side: s })}
        >
          {s === 1 ? '外侧' : '内侧'}
        </button>
      ))}
      <button
        type="button"
        disabled={!points.length}
        onClick={() => {
          set({ ...draft, points: points.slice(0, -1) })
          hoverAt(null)
        }}
      >
        退一点
      </button>
      <button
        type="button"
        disabled={!ready || !shape || 'error' in shape}
        onClick={() => {
          if (ready && shape && 'fixture' in shape) {
            save(shape.fixture)
            close()
          }
        }}
      >
        {seed.id ? '应用圆弧' : '生成基层'}
      </button>
      <button type="button" onClick={close}>
        取消
      </button>
    </div>
  )
  const layer = (
    <g
      data-arc-wall=""
      style={{ cursor: 'crosshair' }}
      onPointerDown={(e) => update(e, true)}
      onPointerMove={(e) => update(e)}
      onPointerUp={(e) => {
        e.stopPropagation()
        drag.current = null
      }}
      onPointerCancel={() => {
        drag.current = null
      }}
      onPointerLeave={() => hoverAt(null)}
    >
      <rect x={-1100} y={-1100} width={2200} height={2200} fill="transparent" pointerEvents="all" />
      {shape && 'fixture' in shape ? (
        <polygon
          points={fixtureOutline(shape.fixture)
            .map((p) => p.join(','))
            .join(' ')}
          fill="#ffcb4566"
          stroke="#b57900"
          strokeWidth={0.022}
        />
      ) : (
        <polyline
          points={line}
          stroke="#a37400"
          strokeWidth={0.018}
          strokeDasharray=".05 .04"
          fill="none"
        />
      )}
      {picks.map(([x, y], i) => (
        <circle
          key={i}
          cx={x}
          cy={y}
          r={0.065}
          fill="white"
          stroke="#976700"
          strokeWidth={0.022}
          style={{ cursor: 'move' }}
        />
      ))}
    </g>
  )
  return { open, close, active: true, tools, layer }
}
