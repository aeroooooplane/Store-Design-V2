import { useState } from 'react'
import {
  accessMode,
  resizeDoorHeight,
  switchAccessHeight,
  doorNames,
  doorKinds,
  doorError,
  doorHosts,
  doorBacking,
  isDoorClosed,
} from '@store/shared'
import type { Layout, Space, WallDoor, DoorGeometry } from '@store/shared'
import { doorConflict } from '../door-drag.ts'
import './wall-doors.css'

type Kind = WallDoor['kind']
export function matchingDoors(query: string) {
  return doorKinds.filter((k) =>
    (
      doorNames[k] +
      { access: '暗门 弱电箱 强电箱 高门 矮门', fire: '防火门 仓库门', glass: '玻璃平开门 玻璃墙' }[
        k
      ]
    ).includes(query),
  )
}
export function DoorPicker({ choices, pick }: { choices: Kind[]; pick: (kind: Kind) => void }) {
  return (
    <>
      {choices.map((k) => (
        <li key={k}>
          <button
            type="button"
            className="model-row"
            aria-label={'添加 ' + doorNames[k]}
            onClick={() => pick(k)}
          >
            <svg
              viewBox="0 0 80 50"
              width="70"
              height="48"
              aria-hidden="true"
              fill="none"
              stroke="currentColor"
            >
              <path d="M3 6H22V11H3ZM58 6H77V11H58Z" />
              {k === 'glass' ? (
                <>
                  <path d="M22 11v18h2V11M58 11v18h-2V11M5 8.5H22M58 8.5H75" />
                  <path
                    d="M40 11A18 18 0 0 1 22 29M40 11A18 18 0 0 0 58 29"
                    strokeDasharray="3 2"
                  />
                </>
              ) : k === 'fire' ? (
                <>
                  <path d="M58 11v36h-2V11Z" />
                  <path d="M22 11A36 36 0 0 0 58 47" strokeDasharray="3 2" />
                </>
              ) : (
                <>
                  <path d="M22 6H58M22 11H58M58 11L40 42L38 41L56 10Z" />
                  <path d="M22 11A36 36 0 0 0 40 42" strokeDasharray="3 2" />
                </>
              )}
            </svg>
            <span className="model-row-text">
              <strong>{doorNames[k]}</strong>
              <small>
                {k === 'glass' ? '玻璃墙联动' : k === 'fire' ? '通行门洞' : '齐平暗门'} · 可编辑
              </small>
            </span>
          </button>
        </li>
      ))}
    </>
  )
}

export function DoorPlan({
  geometry: g,
  selected,
  onSelect,
}: {
  geometry: DoorGeometry
  selected: boolean
  onSelect?: ((geometry: DoorGeometry, event: React.PointerEvent<SVGGElement>) => void) | undefined
}) {
  const { door: d, leaves, a, h, yaw } = g,
    w = d.width
  const passage = d.kind !== 'access'
  // Always show the designed swing in plan. The closed state only sets the 3D pose.
  const thick = d.kind === 'glass' ? 0.016 : passage ? Math.min(h.depth, 0.032) : 0.028
  return (
    <g
      data-door-id={d.id}
      transform={'translate(' + a.join(' ') + ') rotate(' + (yaw * 180) / Math.PI + ')'}
      fill="none"
      stroke="#111"
      strokeWidth={0.011}
      strokeLinejoin="round"
      onPointerDown={
        onSelect
          ? (e) => {
              if (e.button === 0) {
                e.stopPropagation()
                onSelect(g, e)
              }
            }
          : undefined
      }
      style={{ cursor: onSelect ? 'grab' : undefined }}
    >
      <title>
        {doorNames[d.kind]} · {Math.round(w * 1000)} mm
      </title>
      {passage ? (
        <>
          <rect
            x={0}
            y={-h.depth - 0.004}
            width={w}
            height={h.depth + 0.008}
            fill="#fff"
            stroke="none"
          />
          <path d={'M0 0V' + -h.depth + 'M' + w + ' 0V' + -h.depth} />
        </>
      ) : (
        <path d={'M0 -.035V.012H' + w + 'V-.035M0 -.014H' + w} fill="#fff" />
      )}
      {leaves.map(({ pivot, dx, angle, x, z }) => (
        <g key={pivot}>
          <path
            d={
              'M' +
              (pivot + dx) +
              ' 0 A' +
              Math.abs(dx) +
              ' ' +
              Math.abs(dx) +
              ' 0 0 ' +
              (angle > 0 ? 1 : 0) +
              ' ' +
              x +
              ' ' +
              z
            }
            strokeWidth={0.006}
            strokeDasharray=".042 .021"
          />
          <rect
            transform={'translate(' + pivot + ' 0) rotate(' + (angle * 180) / Math.PI + ')'}
            x={Math.min(0, dx)}
            y={-thick / 2}
            width={Math.abs(dx)}
            height={thick}
            fill="white"
          />
          <circle cx={pivot} r={0.009} fill="#111" />
          {onSelect && (
            <path d={'M' + pivot + ' 0L' + x + ' ' + z} stroke="transparent" strokeWidth=".075" />
          )}
        </g>
      ))}
      {onSelect && (
        <rect x="0" y={-0.055} width={w} height={0.11} fill="transparent" stroke="none" />
      )}
      {selected && onSelect && (
        <path data-door-selection="" stroke="#ba8100" strokeWidth=".015" d={'M0 .025H' + w} />
      )}
    </g>
  )
}

type FormProps = {
  door: WallDoor
  layout: Layout
  space: Space
  save: (d: WallDoor) => void
  move: () => void
  remove: () => void
}
export function DoorCard({ door: d, layout, space, save, move, remove }: FormProps) {
  const host = doorHosts(space, layout.fixtures).find(
    (h) => h.edge === d.edge && h.fixtureId === d.fixtureId,
  )
  const [error, setError] = useState<string | null>(null)
  function update(changes: Partial<WallDoor>) {
    const next =
        changes.height !== undefined && !changes.accessProfile
          ? resizeDoorHeight(d, changes.height)
          : { ...d, ...changes },
      problem = doorError(next, space, layout)
    if (
      !problem &&
      next.kind === 'access' &&
      (changes.height !== undefined || changes.closed === undefined)
    ) {
      const conflict = doorConflict(next, space, layout)
      if (conflict) {
        setError('检修门开启范围与「' + conflict.name + '」重叠，请调整高度或位置。')
        return false
      }
    }
    setError(problem)
    if (!problem) save(next)
    return !problem
  }
  const num = (key: 'width' | 'height' | 'offset' | 'sill' | 'angle', name: string) => {
    const factor = key === 'angle' ? 1 : 1000,
      value = Math.round(d[key] * factor)
    return (
      <label>
        {name}
        <input
          key={key + '-' + value}
          type="number"
          step="1"
          min={key === 'offset' || key === 'sill' ? 0 : 1}
          defaultValue={value}
          disabled={d.kind !== 'access' && key === 'sill'}
          onKeyDown={(e) => {
            if (e.key === 'Enter') e.currentTarget.blur()
          }}
          onBlur={(e) => {
            const n = e.currentTarget.valueAsNumber
            if (n !== value && !update({ [key]: n / factor })) e.currentTarget.value = String(value)
          }}
        />
      </label>
    )
  }
  return (
    <section className="wb-card door-card" aria-label="门体属性">
      <h3>{doorNames[d.kind]}</h3>
      <p className="hint">
        {d.fixtureId
          ? '墙面基层 ' + d.fixtureId
          : host && doorBacking(host, d) === 'glass'
            ? '玻璃墙'
            : host && doorBacking(host, d) === 'opening'
              ? '已有开口'
              : '原墙'}{' '}
        · 第 {d.edge + 1} 段 {host && ' · ' + Math.round(host.length * 1000) + ' mm'}
      </p>
      {d.kind === 'access' && (
        <div className="door-fields">
          <label>
            门型
            <select
              value={accessMode(d)}
              onChange={(e) =>
                update(switchAccessHeight(d, e.target.value === 'low' ? 'low' : 'high'))
              }
            >
              <option value="high">高门</option>
              <option value="low">矮门</option>
            </select>
          </label>
          <div className="hint">
            门顶标高 <br />
            {Math.round((d.sill + d.height) * 1000)} mm
          </div>
        </div>
      )}
      <div className="toolbar">
        <button type="button" onClick={() => update({ closed: !isDoorClosed(d) })}>
          {isDoorClosed(d) ? '打开门扇' : '关闭门扇'}
        </button>
        <small>{isDoorClosed(d) ? '三维已关闭 · 平面显示开启范围' : '三维已开启'}</small>
      </div>
      <div className="door-fields">
        <label>
          门扇
          <select
            value={d.leaves}
            onChange={(e) => update({ leaves: e.target.value === '1' ? 1 : 2 })}
          >
            <option value="1">单扇</option>
            <option value="2">双扇等分</option>
          </select>
        </label>
        <label>
          铰点
          <select
            value={d.hinge}
            disabled={d.leaves === 2}
            onChange={(e) => update({ hinge: e.target.value === 'left' ? 'left' : 'right' })}
          >
            <option value="left">{d.leaves === 2 ? '两侧' : '左侧'}</option>
            <option value="right">{d.leaves === 2 ? '两侧' : '右侧'}</option>
          </select>
        </label>
        <label>
          开启方向
          <select
            value={d.swing}
            onChange={(e) => update({ swing: e.target.value === 'in' ? 'in' : 'out' })}
          >
            <option value="out">外开</option>
            <option value="in">内开</option>
          </select>
        </label>
        {num('angle', '开启角度 (°)')}
        {num('width', '净宽 (mm)')}
        {num('height', '高度 (mm)')}
        {num('offset', '左侧偏移 (mm)')}
        {num('sill', '离地 (mm)')}
      </div>
      <p className="hint">
        面向所选墙面，偏移从左端起算。外开朝向观察者。
        {d.kind === 'access'
          ? '高矮门分别记住高度。拖近上方灯箱或屏幕时同侧对齐，按住 Alt 可微调。'
          : '通行门洞从地面起算。'}
      </p>
      {(error || doorError(d, space, layout)) && (
        <p role="alert">{error || doorError(d, space, layout)}</p>
      )}
      <div className="toolbar">
        <button type="button" onClick={move}>
          重新定位
        </button>
        <button type="button" onClick={remove}>
          删除门体
        </button>
      </div>
    </section>
  )
}
