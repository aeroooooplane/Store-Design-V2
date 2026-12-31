import type { Point } from '@store/shared'
import { sameOpeningFace } from './opening-position.ts'
import type { OpeningPosition } from './opening-position.ts'

interface Frontage {
  axis: Point
  width: number
  depth: number
  proportion: 'wide' | 'deep' | 'square'
}

const squareAllowance = 1.01

function dot([x, y]: Point, [u, v]: Point) {
  return x * u + y * v
}

function projectionSpan(boundary: Point[], axis: Point) {
  const projected = boundary.map((point) => dot(point, axis))
  return Math.max(...projected) - Math.min(...projected)
}

export function measureFrontage(boundary: Point[], openings: OpeningPosition[]): Frontage | null {
  const first = openings[0]
  if (!first || openings.some((opening) => !sameOpeningFace(first, opening))) return null
  const { axis } = first
  const width = projectionSpan(boundary, axis)
  const depth = projectionSpan(boundary, [-axis[1], axis[0]])
  const proportion =
    width > depth * squareAllowance ? 'wide' : depth > width * squareAllowance ? 'deep' : 'square'
  return { axis, width, depth, proportion }
}
