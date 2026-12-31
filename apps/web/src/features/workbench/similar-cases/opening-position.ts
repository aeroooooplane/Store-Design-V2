import { distance } from '@store/shared'
import type { Point, SimilarCaseShell } from '@store/shared'

export interface OpeningPosition {
  point: Point
  axis: Point
  normal: Point
}

const parallelCosine = 0.94
const faceTolerance = 0.12

const dot = ([x, y]: Point, [u, v]: Point) => x * u + y * v
const subtract = ([x, y]: Point, [u, v]: Point): Point => [x - u, y - v]

function segmentDirection(a: Point, b: Point) {
  const [x, y] = subtract(b, a)
  const length = Math.hypot(x, y)
  return length > 1e-6 ? { axis: [x / length, y / length] as Point, length } : null
}

export function sameOpeningDirection(a: Point, b: Point) {
  return Math.abs(dot(a, b)) >= parallelCosine
}

export function openingPositions(shell: SimilarCaseShell, width: number, depth: number) {
  const boundarySides = shell.boundary.flatMap((a, index) => {
    const direction = segmentDirection(a, shell.boundary[(index + 1) % shell.boundary.length]!)
    return direction ? [{ a, ...direction }] : []
  })
  return (shell.openings ?? []).flatMap(({ a, b }): OpeningPosition[] => {
    const direction = segmentDirection(a, b)
    if (!direction) return []
    const midpoint: Point = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]
    let point = midpoint
    let axis = direction.axis
    let closest = Infinity
    // Associate a recessed opening with the closest parallel face spanning its position.
    for (const side of boundarySides) {
      if (!sameOpeningDirection(side.axis, direction.axis)) continue
      const along = dot(subtract(midpoint, side.a), side.axis)
      if (along < -1e-6 || along > side.length + 1e-6) continue
      const projected: Point = [side.a[0] + along * side.axis[0], side.a[1] + along * side.axis[1]]
      const offset = distance(midpoint, projected)
      if (offset >= closest) continue
      point = projected
      axis = side.axis
      closest = offset
    }
    const x = axis[0] / width
    const y = axis[1] / depth
    const scale = Math.hypot(x, y)
    return [{ point: [point[0] / width, point[1] / depth], axis, normal: [-y / scale, x / scale] }]
  })
}

export function sameOpeningFace(a: OpeningPosition, b: OpeningPosition) {
  if (!sameOpeningDirection(a.axis, b.axis)) return false
  const offset = subtract(a.point, b.point)
  return Math.max(Math.abs(dot(offset, a.normal)), Math.abs(dot(offset, b.normal))) <= faceTolerance
}

export function matchingOpeningFaces(a: OpeningPosition[], b: OpeningPosition[]) {
  return (
    a.length > 0 &&
    b.length > 0 &&
    a.every((left) => b.some((right) => sameOpeningFace(left, right))) &&
    b.every((right) => a.some((left) => sameOpeningFace(left, right)))
  )
}
