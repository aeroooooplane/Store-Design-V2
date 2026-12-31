import { distance, isSimplePolygon, locatePoint, openingPieces, polygonArea } from '@store/shared'
import type {
  Point,
  ShopType,
  SiStyle,
  SimilarCase,
  SimilarCaseOpening,
  SimilarCaseShell,
  Space,
} from '@store/shared'
import { measureFrontage } from './frontage.ts'
import { matchingOpeningFaces, openingPositions, sameOpeningDirection } from './opening-position.ts'
import type { OpeningPosition } from './opening-position.ts'

interface Query extends SimilarCaseShell {
  shopType: ShopType
  si: SiStyle
  scaled: boolean
}

export interface Dimensions {
  major: number
  minor: number
  area: number
}

interface Prepared {
  toAligned: Transform
  fromAligned: Transform
  shell: SimilarCaseShell
  size: Dimensions
  frontage: ReturnType<typeof measureFrontage>
  openingPositions: OpeningPosition[]
  mask: Uint8Array
}

export interface CaseMatch {
  toCurrent: Transform
  item: SimilarCase
  score: number
  approximate: boolean
  shape: number
  reflected: boolean
  query: Prepared
  example: Prepared
  obstacleFit: number | null
}

const grid = 28
const square = grid * grid
const turns = [0, 1, 2, 3] as const
type Transform = (point: Point) => [number, number]

export function caseQuery(space: Space, shopType: ShopType, si: SiStyle): Query | null {
  if (polygonArea(space.boundary) < 1 || !isSimplePolygon(space.boundary)) return null
  const openings: SimilarCaseOpening[] = [
    ...space.entrances.map(({ a, b, kind }) => ({
      a,
      b,
      kind: kind === 'main' ? ('main' as const) : ('open' as const),
    })),
    ...space.openEdges.map((edge) => ({ ...edge, kind: 'open' as const })),
  ]
  return {
    shopType,
    si,
    scaled: space.calibration?.verified !== false,
    boundary: space.boundary,
    obstacles: space.obstacles.filter((item) => !item.addedLater).map((item) => item.polygon),
    openings: openings.flatMap((opening) =>
      (openingPieces(space, opening) ?? [opening]).map(({ a, b }) => ({
        a: [a[0], a[1]],
        b: [b[0], b[1]],
        kind: opening.kind,
      })),
    ),
  }
}

export function bounds(points: Point[]) {
  const xs = points.map(([x]) => x)
  const ys = points.map(([, y]) => y)
  return {
    left: Math.min(...xs),
    right: Math.max(...xs),
    top: Math.min(...ys),
    bottom: Math.max(...ys),
  }
}

function transformShell(shell: SimilarCaseShell, transform: Transform): SimilarCaseShell {
  return {
    boundary: shell.boundary.map(transform),
    obstacles: shell.obstacles?.map((item) => item.map(transform)) ?? null,
    openings:
      shell.openings?.map(({ a, b, kind }) => ({ a: transform(a), b: transform(b), kind })) ?? null,
  }
}

function rotate(angle: number): Transform {
  const c = Math.cos(angle)
  const s = Math.sin(angle)
  return ([x, y]) => [x * c - y * s, x * s + y * c]
}

function prepare(shell: SimilarCaseShell): Prepared {
  const origin = shell.boundary[0]!
  const local = shell.boundary.map(([x, y]): Point => [x - origin[0], y - origin[1]])
  let best = { angle: 0, area: Infinity, major: 0 }
  for (const [i, a] of local.entries()) {
    const b = local[(i + 1) % local.length]!
    if (distance(a, b) < 0.02) continue
    const angle = -Math.atan2(b[1] - a[1], b[0] - a[0])
    const box = bounds(local.map(rotate(angle)))
    const w = box.right - box.left
    const h = box.bottom - box.top
    if (
      w * h < best.area - 1e-6 ||
      (Math.abs(w * h - best.area) < 1e-6 && Math.max(w, h) > best.major)
    ) {
      best = { angle: w >= h ? angle : angle + Math.PI / 2, area: w * h, major: Math.max(w, h) }
    }
  }
  const rotation = rotate(best.angle)
  const box = bounds(local.map(rotation))
  const cx = (box.left + box.right) / 2
  const cy = (box.top + box.bottom) / 2
  const toAligned: Transform = ([x, y]) => {
    const [u, v] = rotation([x - origin[0], y - origin[1]])
    return [u - cx, v - cy]
  }
  const inverse = rotate(-best.angle)
  const fromAligned: Transform = ([x, y]) => {
    const [u, v] = inverse([x + cx, y + cy])
    return [u + origin[0], v + origin[1]]
  }
  const aligned = transformShell(shell, toAligned)
  const size = {
    major: box.right - box.left,
    minor: box.bottom - box.top,
    area: polygonArea(shell.boundary),
  }
  const mask = new Uint8Array(square)
  for (let y = 0; y < grid; y++) {
    for (let x = 0; x < grid; x++) {
      if (
        locatePoint(
          [((x + 0.5) / grid - 0.5) * size.major, ((y + 0.5) / grid - 0.5) * size.major],
          aligned.boundary,
        ) !== 'outside'
      )
        mask[y * grid + x] = 1
    }
  }
  const positions = openingPositions(aligned, size.major, size.minor)
  return {
    toAligned,
    fromAligned,
    shell: aligned,
    size,
    frontage: measureFrontage(aligned.boundary, positions),
    openingPositions: positions,
    mask,
  }
}

export function prepareCases(cases: SimilarCase[]) {
  return cases.map((item) => ({ item, prepared: prepare(item) }))
}

function orientation(turn: (typeof turns)[number], mirror: boolean): Transform {
  return ([x, y]) => {
    const u = mirror ? -x : x
    if (turn === 1) return [-y, u]
    if (turn === 2) return [-u, -y]
    if (turn === 3) return [y, -u]
    return [u, y]
  }
}

function overlap(a: Uint8Array, b: Uint8Array, turn: (typeof turns)[number], mirror: boolean) {
  const rotate = orientation(turn, mirror)
  const centre = (grid - 1) / 2
  let common = 0
  let union = 0
  for (let y = 0; y < grid; y++) {
    for (let x = 0; x < grid; x++) {
      const [u, v] = rotate([x - centre, y - centre])
      const i = a[(v + centre) * grid + u + centre]!
      const j = b[y * grid + x]!
      common += i & j
      union += i | j
    }
  }
  return common / Math.max(1, union)
}

interface Marker {
  point: Point
  size: number
}

function obstacleMarkers(items: Point[][] | null, major: number): Marker[] | null {
  return (
    items?.map((item) => {
      const box = bounds(item)
      return {
        point: [(box.left + box.right) / (2 * major), (box.top + box.bottom) / (2 * major)],
        size: Math.sqrt(polygonArea(item)) / major,
      }
    }) ?? null
  )
}

function markerFit(a: Marker[] | null, b: Marker[] | null, transform: Transform) {
  if (!a || !b) return null
  if (!a.length && !b.length) return 1
  const transformed = b.map((item) => ({ ...item, point: transform(item.point) }))
  const fits = a.flatMap((left, i) =>
    transformed.map((right, j) => {
      const error = distance(left.point, right.point) + Math.abs(left.size - right.size) * 0.6
      return { i, j, score: Math.max(0, 1 - error / 0.35) }
    }),
  )
  const matchedA = new Set<number>()
  const matchedB = new Set<number>()
  let total = 0
  for (const fit of fits.sort((x, y) => y.score - x.score)) {
    if (!fit.score || matchedA.has(fit.i) || matchedB.has(fit.j)) continue
    matchedA.add(fit.i)
    matchedB.add(fit.j)
    total += fit.score
  }
  return total / Math.max(a.length, b.length)
}

const ratio = (a: number, b: number) => Math.min(a, b) / Math.max(a, b)

export type RecommendationSi = SiStyle | 'all'

const maximumRecommendations = 6
const compareMatches = (a: CaseMatch, b: CaseMatch) =>
  Number(a.approximate) - Number(b.approximate) ||
  b.score - a.score ||
  a.item.id.localeCompare(b.item.id)

export function caseStoreName(name: string) {
  return name
    .normalize('NFKC')
    .replace(/\s*·\s*第\s*[\d一二三四五六七八九十]+\s*版$/u, '')
    .toLowerCase()
    .replace(/[\s\p{P}\p{S}]/gu, '')
}

export function rankCases(
  query: Query,
  cases: ReturnType<typeof prepareCases>,
  si: RecommendationSi = query.si,
): CaseMatch[] {
  if (!query.scaled || !query.openings?.length) return []
  const current = prepare(query)
  const a = current.size
  const aObstacles = obstacleMarkers(current.shell.obstacles, a.major)
  const matches: CaseMatch[] = []

  for (const { item, prepared } of cases) {
    if (
      item.shopType !== query.shopType ||
      !item.si ||
      (si !== 'all' && item.si !== si) ||
      !item.plan.calibration ||
      !prepared.openingPositions.length
    )
      continue
    const b = prepared.size
    const frontA = current.frontage
    const frontB = prepared.frontage
    if (
      frontA &&
      frontB &&
      frontA.proportion !== 'square' &&
      frontB.proportion !== 'square' &&
      frontA.proportion !== frontB.proportion
    )
      continue
    const span =
      frontA && frontB
        ? Math.sqrt(ratio(frontA.width, frontB.width) * ratio(frontA.depth, frontB.depth))
        : Math.sqrt(ratio(a.major, b.major) * ratio(a.minor, b.minor))
    const areaRatio = ratio(a.area, b.area)
    if (span < 0.55 || areaRatio < 0.38) continue
    const canSwapAxes = Math.min(a.minor / a.major, b.minor / b.major) >= 0.88
    const bObstacles = obstacleMarkers(prepared.shell.obstacles, b.major)

    // Compare openings only among orientations that also align the footprint.
    const validTurns = (frontA && frontB) || canSwapAxes ? turns : ([0, 2] as const)
    const alignments = [false, true].flatMap((reflected) =>
      validTurns.map((turn) => ({
        turn,
        reflected,
        shape: overlap(current.mask, prepared.mask, turn, reflected),
      })),
    )
    const bestShape = Math.max(...alignments.map(({ shape }) => shape))
    const minimumShape = Math.max(0.46, bestShape - 0.1)
    let best: CaseMatch | undefined
    for (const { turn, reflected, shape } of alignments) {
      if (shape < minimumShape) continue
      const transform = orientation(turn, reflected)
      if (frontA && frontB && !sameOpeningDirection(frontA.axis, transform(frontB.axis))) continue
      const caseOpenings = prepared.openingPositions.map(({ point, axis, normal }) => ({
        point: transform(point),
        axis: transform(axis),
        normal: transform(normal),
      }))
      if (!matchingOpeningFaces(current.openingPositions, caseOpenings)) continue
      const obstacleFit = markerFit(aObstacles, bObstacles, transform)
      const shellFit = (obstacleFit ?? 0.5) * 0.55 + 0.45
      const score = shape * 0.44 + span * 0.19 + areaRatio * 0.19 + shellFit * 0.18
      if (score < 0.56) continue
      const match: CaseMatch = {
        item,
        score,
        approximate: span < 0.64 || areaRatio < 0.52 || shape < 0.57 || score < 0.65,
        shape,
        reflected,
        toCurrent: (point) => current.fromAligned(transform(prepared.toAligned(point))),
        query: current,
        example: {
          ...prepared,
          shell: transformShell(prepared.shell, transform),
          openingPositions: caseOpenings,
        },
        obstacleFit,
      }
      if (!best || compareMatches(match, best) < 0) best = match
    }
    if (best) matches.push(best)
  }
  const stores = new Set<string>()
  return matches
    .sort(compareMatches)
    .filter(({ item }) => {
      const name = caseStoreName(item.name) || item.id
      if (stores.has(name)) return false
      stores.add(name)
      return true
    })
    .slice(0, maximumRecommendations)
}
