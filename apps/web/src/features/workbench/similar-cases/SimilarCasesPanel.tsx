import { useEffect, useMemo, useRef, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import {
  SimilarCaseIndexSchema,
  SHOP_TYPE_LABELS,
  SI_STYLES,
  SiStyleSchema,
  similarCaseIndexId,
} from '@store/shared'
import type { PendingSimilarCase, Point, SimilarCase, SimilarCaseShell } from '@store/shared'
import { bounds, caseStoreName, prepareCases, rankCases } from './case-matching.ts'
import type { caseQuery, CaseMatch, Dimensions, RecommendationSi } from './case-matching.ts'
import './similar-cases.css'

const filePath = (fileId: string) => '/api/v1/files/' + fileId

export type TracePlanSource = {
  path: string
  calibration: NonNullable<SimilarCase['plan']['calibration']>
  footprintSizeMm: Point
}
const normalName = (name: string) =>
  name
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[\s\p{P}\p{S}]/gu, '')
const dimensions = ({ major, minor, area }: Dimensions) =>
  major.toFixed(1) + ' × ' + minor.toFixed(1) + ' m · ' + area.toFixed(1) + ' m²'
const frontageDimensions = ({ width, depth }: { width: number; depth: number }) =>
  '面宽 ' + width.toFixed(1) + ' m · 进深 ' + depth.toFixed(1) + ' m'
const caseName = (item: SimilarCase | PendingSimilarCase) =>
  item.version ? item.name + ' · ' + item.version : item.name

function CaseLibrary({ ready, pending }: { ready: SimilarCase[]; pending: PendingSimilarCase[] }) {
  const [open, setOpen] = useState(false)
  const [search, setSearch] = useState('')
  const [group, setGroup] = useState('')
  const rows = useMemo(
    () =>
      [...ready, ...pending].map((item) => ({
        item,
        group:
          (item.shopType ? SHOP_TYPE_LABELS[item.shopType] : '铺位形态待核') +
          ' · ' +
          (item.si ?? 'SI 待核'),
      })),
    [ready, pending],
  )
  const groups = [...new Set(rows.map((row) => row.group))]
  const keyword = normalName(search)
  const filtered = open
    ? rows.filter(
        ({ item, group: value }) =>
          (!group || value === group) &&
          (!keyword || normalName(item.id + ' ' + caseName(item)).includes(keyword)),
      )
    : []
  return (
    <details
      className="similar-case-library"
      onToggle={(event) => setOpen(event.currentTarget.open)}
    >
      <summary>案例库（{rows.length}）</summary>
      {open && (
        <>
          <p className="hint">
            可推荐 {ready.length} · 待补证据 {pending.length}
          </p>
          <input
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            aria-label="搜索案例库"
            placeholder="搜索门店或编号"
          />
          <select
            value={group}
            onChange={(event) => setGroup(event.target.value)}
            aria-label="按铺位形态和 SI 筛选案例"
          >
            <option value="">全部分组</option>
            {groups.map((value) => (
              <option key={value}>{value}</option>
            ))}
          </select>
          {filtered.length ? (
            <ul aria-label="案例库结果">
              {filtered.map(({ item, group: value }) => (
                <li key={item.id}>
                  {item.plan ? (
                    <a href={filePath(item.plan.fileId)} target="_blank" rel="noreferrer">
                      {caseName(item)}
                    </a>
                  ) : (
                    <span>{caseName(item)}</span>
                  )}
                  <small>{value}</small>
                  {'reasons' in item && <small>{item.reasons.join('、')}</small>}
                </li>
              ))}
            </ul>
          ) : (
            <p className="hint">没有符合筛选的案例。</p>
          )}
        </>
      )}
    </details>
  )
}

function describe(match: CaseMatch, scaled: boolean) {
  if (!scaled) return '当前比例未校准，按轮廓和开放边相对位置匹配。'
  const a = match.query.size
  const b = match.example.size
  const difference = Math.round(((b.area - a.area) / a.area) * 100)
  const size =
    Math.abs(difference) <= 5
      ? '面积接近'
      : '案例面积' + (difference > 0 ? '大' : '小') + Math.abs(difference) + '%'
  return [match.shape >= 0.84 ? '轮廓接近' : '轮廓有差异', size].join(' · ')
}

function fitText(fit: number | null, label: string) {
  if (fit === null) return '案例' + label + '待核对'
  return label + (fit >= 0.73 ? '接近' : '有差异')
}

async function loadIndex(signal: AbortSignal) {
  const response = await fetch(filePath(similarCaseIndexId), { signal, cache: 'no-store' })
  if (response.status === 404) return null
  if (!response.ok) throw new Error('案例目录读取失败')
  return SimilarCaseIndexSchema.parse(await response.json())
}

function readReferences(key: string): string[] {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(key) ?? '[]')
    return Array.isArray(stored) ? stored.filter((id): id is string => typeof id === 'string') : []
  } catch {
    return []
  }
}

function pathPoints(points: Point[]) {
  return points.map(([x, y]) => x + ',' + y).join(' ')
}

function shellPoints(shell: SimilarCaseShell) {
  return [
    ...shell.boundary,
    ...(shell.obstacles ?? []).flat(),
    ...(shell.openings ?? []).flatMap(({ a, b }) => [a, b]),
  ]
}

function frame(points: Point[]) {
  const b = bounds(points)
  const padding = Math.max(b.right - b.left, b.bottom - b.top) * 0.12
  return [
    b.left - padding,
    b.top - padding,
    b.right - b.left + 2 * padding,
    b.bottom - b.top + 2 * padding,
  ].join(' ')
}

function ShellPreview({
  shell,
  label,
  viewBox,
}: {
  shell: SimilarCaseShell
  label: string
  viewBox: string
}) {
  return (
    <svg role="img" aria-label={label} viewBox={viewBox}>
      <polygon className="similar-shell-outline" points={pathPoints(shell.boundary)} />
      {shell.obstacles?.map((obstacle, i) => (
        <polygon key={i} className="similar-shell-obstacle" points={pathPoints(obstacle)} />
      ))}
      {shell.openings?.map(({ a, b, kind }, i) => (
        <line
          key={i}
          className={'similar-shell-opening ' + kind}
          x1={a[0]}
          y1={a[1]}
          x2={b[0]}
          y2={b[1]}
        />
      ))}
    </svg>
  )
}

function ShellComparison({
  match,
  scaled,
  compact = false,
}: {
  match: CaseMatch
  scaled: boolean
  compact?: boolean
}) {
  const { query, example } = match
  const currentPoints = shellPoints(query.shell)
  const casePoints = shellPoints(example.shell)
  const commonFrame = scaled ? frame([...currentPoints, ...casePoints]) : null
  return (
    <span
      className={'similar-case-compare' + (compact ? ' compact' : '')}
      role="group"
      aria-label={scaled ? '同尺度剪影对比' : '剪影对比（各自适配）'}
    >
      <span className="similar-case-compare-current">
        <span className="similar-case-caption">
          当前空间{!compact && scaled && !query.frontage && ' · ' + dimensions(query.size)}
        </span>
        <ShellPreview
          shell={query.shell}
          label="当前空间轮廓"
          viewBox={commonFrame ?? frame(currentPoints)}
        />
        {scaled && query.frontage && (
          <span className="similar-case-frontage">{frontageDimensions(query.frontage)}</span>
        )}
      </span>
      <span>
        <span className="similar-case-caption">
          案例剪影{!compact && scaled && !example.frontage && ' · ' + dimensions(example.size)}
        </span>
        <ShellPreview
          shell={example.shell}
          label="历史案例轮廓"
          viewBox={commonFrame ?? frame(casePoints)}
        />
        {scaled && example.frontage && (
          <span className="similar-case-frontage">{frontageDimensions(example.frontage)}</span>
        )}
      </span>
    </span>
  )
}

function CaseDetails({
  planStage,
  match,
  scaled,
  saved,
  toggle,
  close,
  tracePlan,
}: {
  planStage: boolean
  match: CaseMatch
  scaled: boolean
  saved: boolean
  toggle: () => void
  close: () => void
  tracePlan: () => void
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [media, setMedia] = useState<CaseMatch['item']['plan'] | null>(match.item.plan)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    const current = dialog.current
    if (current && !current.open) current.showModal()
    return () => {
      if (current?.open) current.close()
    }
  }, [])

  const { item } = match
  const selectMedia = (next: typeof media) => {
    setFailed(false)
    setMedia(next)
  }

  return (
    <dialog
      className="similar-case-dialog"
      ref={dialog}
      onCancel={close}
      aria-labelledby="similar-case-title"
    >
      <header>
        <div>
          <h2 id="similar-case-title">{item.name}</h2>
          <p className="hint">
            {SHOP_TYPE_LABELS[item.shopType]} · {item.si ?? 'SI 未核实'}
            {match.approximate && ' · 近似参考'}
          </p>
        </div>
        <button type="button" onClick={close}>
          关闭
        </button>
      </header>
      <div className="similar-case-actions" role="group" aria-label="案例资料">
        <button type="button" aria-pressed={!media} onClick={() => selectMedia(null)}>
          {scaled ? '同尺度平面对比' : '轮廓对比'}
        </button>
        <button
          type="button"
          aria-pressed={media?.fileId === item.plan.fileId}
          onClick={() => selectMedia(item.plan)}
        >
          原始平面
        </button>
        {item.renders.map((render, index) => (
          <button
            key={render.fileId}
            type="button"
            aria-pressed={media?.fileId === render.fileId}
            onClick={() => selectMedia(render)}
          >
            {item.renders.length === 1 ? '效果图' : '效果图 ' + (index + 1)}
          </button>
        ))}
        <button type="button" onClick={tracePlan} disabled={!scaled || !item.plan.calibration}>
          {planStage ? '叠图' : '图纸描摹'}
        </button>
        {!scaled && <span className="hint">当前空间比例未校准</span>}
        {scaled && !item.plan.calibration && <span className="hint">原图比例待核对</span>}
        <button type="button" className="similar-case-mark" aria-pressed={saved} onClick={toggle}>
          {saved ? '取消参考标记' : '标记为参考'}
        </button>
      </div>
      {media ? (
        <figure className="similar-case-media">
          {failed ? (
            <p role="status">这张图暂时无法读取。</p>
          ) : (
            <a href={filePath(media.fileId)} target="_blank" rel="noreferrer">
              <img
                key={media.fileId}
                src={filePath(media.fileId)}
                alt={media === item.plan ? '原始平面图' : '案例效果图'}
                onError={() => setFailed(true)}
              />
            </a>
          )}
          <figcaption>原图第 {media.page} 页</figcaption>
        </figure>
      ) : (
        <>
          <ShellComparison match={match} scaled={scaled} />
          <p className="hint similar-case-legend">
            <span>灰色填充为固定结构</span>
            <span>绿色为主入口</span>
            <span>蓝色为开放边</span>
          </p>
          <p>
            {describe(match, scaled)}
            {scaled && ' · ' + fitText(match.obstacleFit, '固定结构')}
          </p>
          <p className="hint">
            {scaled
              ? '面宽沿主要开放面测量，进深垂直测量，面积按轮廓计算。'
              : '两图各自适配画幅，比例核准后可同尺度比较。'}
            {match.reflected && ' 历史案例已镜像对齐。'}
            {!item.renders.length && ' 暂无可对应的效果图。'}
          </p>
        </>
      )}
    </dialog>
  )
}

export interface PlanCaseActions {
  appliedId: string | undefined
  available: (match: CaseMatch) => number
  overlay: { match: CaseMatch; opacity: number } | null
  show: (match: CaseMatch | null, opacity?: number) => void
  close: () => void
  controls: (match: CaseMatch, select: () => void) => React.ReactNode
}
export function SimilarCasesPanel({
  plan,
  projectId,
  projectName,
  query,
  onTracePlan,
}: {
  projectId: string
  projectName: string
  query: ReturnType<typeof caseQuery>
  onTracePlan?: (source: TracePlanSource) => void
  plan?: PlanCaseActions
}) {
  const key = 'store-design:similar-case-references:' + projectId
  const [references, setReferences] = useState(() => readReferences(key))
  const [savedLocally, setSavedLocally] = useState(true)
  const [comparedId, setComparedId] = useState<string | null>(null)
  const [selected, setSelected] = useState<string | null>(null)
  const [siScope, setSiScope] = useState<RecommendationSi | 'project'>('project')
  const index = useQuery({
    queryKey: ['similar-store-cases'],
    queryFn: ({ signal }) => loadIndex(signal),
    staleTime: 60_000,
    retry: false,
  })
  const library = index.data?.cases
  const pending = index.data?.pendingCases
  const shopType = query?.shopType
  const recommendationSi = siScope === 'project' ? query?.si : siScope
  const cases = useMemo(() => {
    const name = caseStoreName(projectName)
    return prepareCases(
      (library ?? []).filter(
        (item) => item.shopType === shopType && caseStoreName(item.name) !== name,
      ),
    )
  }, [library, projectName, shopType])
  const matches = useMemo(
    () => (query ? rankCases(query, cases, recommendationSi) : []),
    [query, cases, recommendationSi],
  )
  const hasCasesInScope = cases.some(
    ({ item }) => item.si && (recommendationSi === 'all' || recommendationSi === item.si),
  )
  const openMatch = matches.find(({ item }) => item.id === selected)
  const choices = plan
    ? matches
        .map((m) => ({ match: m, count: plan.available(m) }))
        .sort(
          (a, b) =>
            Number(b.count > 0 || plan.appliedId === b.match.item.id) -
            Number(a.count > 0 || plan.appliedId === a.match.item.id),
        )
    : []
  const comparison =
    matches.find(({ item }) => item.id === comparedId) ?? choices[0]?.match ?? matches[0]

  function trace(item: SimilarCase) {
    const { fileId, calibration } = item.plan
    if (!query?.scaled || !calibration) return
    const { left, top, right, bottom } = bounds(item.boundary)
    onTracePlan?.({
      path: filePath(fileId),
      calibration,
      footprintSizeMm: [Math.round((right - left) * 1000), Math.round((bottom - top) * 1000)],
    })
  }

  function toggle(id: string) {
    const next = references.includes(id)
      ? references.filter((entry) => entry !== id)
      : [...references, id]
    setReferences(next)
    try {
      localStorage.setItem(key, JSON.stringify(next))
      setSavedLocally(true)
    } catch {
      setSavedLocally(false)
    }
  }

  const saved = [...(library ?? []), ...(pending ?? [])].filter((item) =>
    references.includes(item.id),
  )

  return (
    <aside className="similar-cases" aria-label="相似案例">
      {plan ? (
        <div className="case-heading">
          <h3>案例推荐</h3>
          <button type="button" onClick={plan.close} aria-label="关闭案例推荐">
            关闭
          </button>
        </div>
      ) : (
        <h3>相似案例</h3>
      )}
      {index.isError ? (
        <>
          <p role="status">案例目录读取失败。</p>
          <button type="button" onClick={() => void index.refetch()}>
            重试
          </button>
        </>
      ) : index.isPending ? (
        <p role="status" className="hint">
          正在读取案例库…
        </p>
      ) : !library?.length && !pending?.length ? (
        <>
          <p className="hint">此工作台尚未导入案例库。</p>
          <button type="button" onClick={() => void index.refetch()}>
            重新检查
          </button>
        </>
      ) : (
        <>
          {query && (
            <label className="similar-case-picker">
              推荐 SI
              <select
                value={siScope}
                onChange={(event) => {
                  const value = event.target.value
                  setSiScope(
                    value === 'project' || value === 'all' ? value : SiStyleSchema.parse(value),
                  )
                  plan?.show(null)
                  setComparedId(null)
                  setSelected(null)
                }}
              >
                <option value="project">跟随项目（{query.si}）</option>
                {SI_STYLES.map((si) => (
                  <option key={si} value={si}>
                    {si}
                  </option>
                ))}
                <option value="all">全部 SI</option>
              </select>
            </label>
          )}
          {!query ? (
            <p className="hint">闭合轮廓后自动查找。</p>
          ) : !query.scaled ? (
            <p className="hint">核准实际尺寸后自动查找。</p>
          ) : !query.openings?.length ? (
            <p className="hint">
              {plan
                ? '请在「修改空间」中标出顾客可通行的开放边。'
                : '标出顾客可通行的开放边后自动查找。'}
            </p>
          ) : comparison ? (
            <>
              {plan ? (
                <div className="plan-case-options" role="group" aria-label="推荐门店">
                  {choices.map(({ match: m, count }) => (
                    <button
                      type="button"
                      key={m.item.id}
                      aria-pressed={m === comparison}
                      onClick={() => {
                        setComparedId(m.item.id)
                        if (plan.overlay) plan.show(m)
                      }}
                    >
                      <span>{caseName(m.item)}</span>
                      <small>
                        {m.item.si} · {m.example.size.area.toFixed(1)} m² ·{' '}
                        {plan.appliedId === m.item.id
                          ? '已复刻'
                          : count
                            ? '可放 ' + count + ' 件'
                            : '仅叠图'}
                        {m.approximate ? ' · 近似参考' : ''}
                      </small>
                    </button>
                  ))}
                </div>
              ) : (
                <label className="similar-case-picker">
                  案例（{matches.length}）
                  <select
                    value={comparison.item.id}
                    onChange={(event) => setComparedId(event.target.value)}
                  >
                    {matches.map(({ item, approximate }) => (
                      <option key={item.id} value={item.id}>
                        {caseName(item)} · {item.si}
                        {approximate && ' · 近似参考'}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              {plan?.controls(comparison, () => setComparedId(comparison.item.id))}
              <p className="similar-case-key">
                {query.scaled && <span>同尺度对比</span>}
                <span className="similar-case-key-main">主入口</span>
                <span className="similar-case-key-open">开放边</span>
              </p>
              <button
                type="button"
                className="similar-case-card"
                onClick={() => setSelected(comparison.item.id)}
              >
                <strong>{caseName(comparison.item)}</strong>
                <span>
                  {SHOP_TYPE_LABELS[comparison.item.shopType]} · {comparison.item.si ?? 'SI 未核实'}
                  {comparison.approximate && ' · 近似参考'}
                  {references.includes(comparison.item.id) ? ' · 已标记' : ''}
                </span>
                <ShellComparison match={comparison} scaled={query.scaled} compact />
                {query.scaled && (
                  <span>
                    {describe(comparison, true)} · {fitText(comparison.obstacleFit, '固定结构')}
                  </span>
                )}
                {comparison.reflected && <span>案例已镜像对齐</span>}
                <span className="similar-case-plan-action">查看门店图纸</span>
              </button>
              {!plan && (
                <button
                  type="button"
                  className="similar-case-trace"
                  disabled={!query.scaled || !comparison.item.plan.calibration}
                  onClick={() => trace(comparison.item)}
                >
                  图纸描摹
                </button>
              )}
              {!comparison.item.plan.calibration && <p className="hint">原图比例待核对</p>}
            </>
          ) : (
            <p className="hint" role="status">
              {hasCasesInScope
                ? '当前范围暂无尺寸和开放面匹配的案例。'
                : '案例库暂无当前铺位形态和 SI 的已复核案例。'}
            </p>
          )}
          <CaseLibrary ready={library ?? []} pending={pending ?? []} />
        </>
      )}
      {saved.length > 0 && (
        <details className="similar-case-saved">
          <summary>已标记参考（{saved.length}）</summary>
          <ul>
            {saved.map((item) => (
              <li key={item.id}>
                {item.plan ? (
                  <a href={filePath(item.plan.fileId)} target="_blank" rel="noreferrer">
                    {caseName(item)}
                  </a>
                ) : (
                  <span>{caseName(item)}</span>
                )}
                <button
                  type="button"
                  onClick={() => toggle(item.id)}
                  aria-label={'取消参考标记 ' + item.name}
                >
                  移除
                </button>
              </li>
            ))}
          </ul>
        </details>
      )}
      {!savedLocally && <p role="status">浏览器未能保存参考标记。</p>}
      {query && openMatch && (
        <CaseDetails
          planStage={!!plan}
          key={openMatch.item.id}
          match={openMatch}
          scaled={query.scaled}
          saved={references.includes(openMatch.item.id)}
          toggle={() => toggle(openMatch.item.id)}
          close={() => setSelected(null)}
          tracePlan={() => {
            setSelected(null)
            if (plan) {
              setComparedId(openMatch.item.id)
              plan.show(openMatch)
            } else trace(openMatch.item)
          }}
        />
      )}
    </aside>
  )
}
