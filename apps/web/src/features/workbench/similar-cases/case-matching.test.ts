import { describe, expect, it } from 'vitest'
import { SpaceSchema } from '@store/shared'
import type { Point, SimilarCase } from '@store/shared'
import { caseQuery, prepareCases, rankCases } from './case-matching.ts'

const outline: [number, number][] = [
  [0, 0],
  [9, 0],
  [9, 6],
  [5, 6],
  [5, 4],
  [0, 4],
]
const column: [number, number][] = [
  [2, 1],
  [2.5, 1],
  [2.5, 1.5],
  [2, 1.5],
]
const plan: SimilarCase['plan'] = {
  fileId: '43af603c-7f5c-4dc4-98d2-741a950d37a5',
  page: 1,
  calibration: { mmPerPixel: 5, originPx: [0, 0], imageSizePx: [2000, 1400] },
}
const example = (id: string, update: Partial<SimilarCase> = {}): SimilarCase => ({
  id,
  name: id,
  shopType: 'side_hall',
  si: 'SI2.0',
  boundary: outline,
  obstacles: [column],
  openings: [{ kind: 'main', a: [6, 6], b: [8, 6] }],
  plan,
  renders: [],
  ...update,
})
const query = (update: Partial<ReturnType<typeof SpaceSchema.parse>> = {}) =>
  caseQuery(
    SpaceSchema.parse({
      schemaVersion: 1,
      height: 3.2,
      boundary: outline,
      obstacles: [
        { kind: 'column', polygon: column },
        {
          kind: 'fixed',
          polygon: [
            [3, 1],
            [4, 1],
            [4, 2],
            [3, 2],
          ],
          addedLater: true,
        },
      ],
      entrances: [{ kind: 'main', a: [6, 6], b: [8, 6] }],
      ...update,
    }),
    'side_hall',
    'SI2.0',
  )!

describe('similar case ranking', () => {
  it('aligns translated, rotated and mirrored plans while keeping actual size', () => {
    const moved = ([x, y]: Point): [number, number] => [22 + y, 15 + x]
    const ranked = rankCases(
      query(),
      prepareCases([
        example('mirrored', {
          boundary: outline.map(moved),
          obstacles: [column.map(moved)],
          openings: [{ kind: 'main', a: moved([6, 6]), b: moved([8, 6]) }],
        }),
      ]),
    )
    expect(ranked).toHaveLength(1)
    expect(ranked[0]?.reflected).toBe(true)
    expect(ranked[0]?.score).toBeCloseTo(1)
    expect(ranked[0]?.example.size.major).toBeCloseTo(9)
    expect(ranked[0]?.example.size.minor).toBeCloseTo(6)
  })

  it('uses shell evidence and excludes added fixtures from matching', () => {
    const ranked = rankCases(
      query(),
      prepareCases([
        example('unknown', { obstacles: null }),
        example('different', { obstacles: [] }),
        example('verified'),
      ]),
    )
    expect(ranked.map(({ item }) => item.id)).toEqual(['verified', 'unknown', 'different'])
    expect(ranked[0]?.obstacleFit).toBeCloseTo(1)
    expect(ranked[1]?.obstacleFit).toBeNull()
    expect(ranked[2]?.obstacleFit).toBe(0)
  })

  it('requires evidence of the same open sides', () => {
    const ranked = rankCases(
      query(),
      prepareCases([
        example('unverified-opening', { openings: null }),
        example('closed', { openings: [] }),
        example('wrong-side', { openings: [{ kind: 'main', a: [6, 0], b: [8, 0] }] }),
        example('wrong-facing', { openings: [{ kind: 'main', a: [9, 3.9], b: [9, 5.9] }] }),
        example('extra-side', {
          openings: [
            { kind: 'main', a: [6, 6], b: [8, 6] },
            { kind: 'open', a: [0, 0], b: [0.1, 0] },
          ],
        }),
        example('same-side'),
      ]),
    )
    expect(ranked.map(({ item }) => item.id)).toEqual(['same-side'])
  })

  it('ranks the same open face equally for short, full-width and split recessed openings', () => {
    const ranked = rankCases(
      query(),
      prepareCases([
        example('short-and-shifted', { openings: [{ kind: 'main', a: [5.1, 6], b: [5.3, 6] }] }),
        example('full-width', { openings: [{ kind: 'main', a: [5, 6], b: [9, 6] }] }),
        example('split-and-offset', {
          openings: [
            { kind: 'open', a: [6.1, 4.6], b: [7, 4.6] },
            { kind: 'open', a: [7.5, 4.6], b: [8, 4.6] },
          ],
        }),
      ]),
    )
    expect(ranked.map(({ item }) => item.id)).toEqual([
      'full-width',
      'short-and-shifted',
      'split-and-offset',
    ])
    for (const { score } of ranked) expect(score).toBeCloseTo(1)
  })

  it('recognises the same slanted face along an elongated footprint', () => {
    const boundary: SimilarCase['boundary'] = [
      [0, 0],
      [12, 0],
      [12, 5],
      [3, 3],
      [0, 3],
    ]
    type Opening = NonNullable<SimilarCase['openings']>[number]
    const first = { kind: 'main', a: [3.9, 3.2], b: [4.8, 3.4] } satisfies Opening
    const second = { kind: 'main', a: [10.92, 4.76], b: [11.1, 4.8] } satisfies Opening
    const ranked = rankCases(
      query({ boundary, entrances: [first] }),
      prepareCases([example('same-slanted-side', { boundary, openings: [second] })]),
    )
    expect(ranked.map(({ item }) => item.id)).toEqual(['same-slanted-side'])
    expect(ranked[0]?.score).toBeCloseTo(1)
  })

  it('keeps each open face around a corner even when one opening is short', () => {
    const roundCorner = query({ entrances: [], openEdges: [{ a: [9, 4], b: [7, 6] }] })
    expect(roundCorner.openings).toHaveLength(2)
    const ranked = rankCases(
      roundCorner,
      prepareCases([
        example('both-sides', {
          openings: [
            { kind: 'open', a: [9, 5.8], b: [9, 6] },
            { kind: 'open', a: [9, 6], b: [7, 6] },
          ],
        }),
        example('one-side', { openings: [{ kind: 'open', a: [9, 4], b: [9, 6] }] }),
      ]),
    )
    expect(ranked.map(({ item }) => item.id)).toEqual(['both-sides'])
    expect(ranked[0]?.query.frontage).toBeNull()
    expect(ranked[0]?.example.frontage).toBeNull()
  })

  it('does not rotate the short open side of a rectangle onto its long side', () => {
    const boundary: [number, number][] = [
      [0, 0],
      [8, 0],
      [8, 6],
      [0, 6],
    ]
    const openLong = { kind: 'main' as const, a: boundary[2]!, b: boundary[3]! }
    const openShort = { kind: 'open' as const, a: boundary[1]!, b: boundary[2]! }
    const ranked = rankCases(
      query({ boundary, entrances: [openLong] }),
      prepareCases([
        example('long-side', { boundary, openings: [openLong] }),
        example('short-side', { boundary, openings: [openShort] }),
      ]),
    )
    expect(ranked.map(({ item }) => item.id)).toEqual(['long-side'])
  })

  it('rejects a frontage and depth reversal even when the near-square masks are identical', () => {
    const boundary: [number, number][] = [
      [0, 0],
      [10, 0],
      [10, 9.75],
      [0, 9.75],
    ]
    const long = { kind: 'main' as const, a: boundary[2]!, b: boundary[3]! }
    const short = { kind: 'main' as const, a: boundary[1]!, b: boundary[2]! }
    const turned = ([x, y]: Point): [number, number] => [15 - y, 5 + x]
    const sameFrontage = example('same-frontage-rotated-in-drawing', {
      boundary: boundary.map(turned),
      openings: [{ kind: 'open', a: turned([4.8, 9.75]), b: turned([5.2, 9.75]) }],
    })
    const oppositeFrontage = example('short-side', { boundary, openings: [short] })
    const library = prepareCases([sameFrontage, oppositeFrontage])
    const ranked = rankCases(query({ boundary, entrances: [long] }), library)
    expect(ranked.map(({ item }) => item.id)).toEqual(['same-frontage-rotated-in-drawing'])
    expect(ranked[0]?.query.frontage).toMatchObject({ width: 10, depth: 9.75, proportion: 'wide' })
    expect(ranked[0]?.example.frontage?.width).toBeCloseTo(10)
    expect(ranked[0]?.example.frontage?.depth).toBeCloseTo(9.75)
    const deepRanked = rankCases(query({ boundary, entrances: [short] }), library)
    expect(deepRanked.map(({ item }) => item.id)).toEqual(['short-side'])
    expect(deepRanked[0]?.query.frontage).toMatchObject({
      width: 9.75,
      depth: 10,
      proportion: 'deep',
    })
  })

  it('requires a customer opening for both the current plan and the case', () => {
    const ranked = rankCases(
      query({ entrances: [] }),
      prepareCases([
        example('closed', { openings: [] }),
        example('unknown', { openings: null }),
        example('open'),
      ]),
    )
    expect(ranked).toEqual([])
    expect(
      rankCases(
        query(),
        prepareCases([example('closed', { openings: [] }), example('unknown', { openings: null })]),
      ),
    ).toEqual([])
  })

  it('follows the project SI by default and can select a specific or any confirmed SI', () => {
    const library = prepareCases([
      example('other-type', { shopType: 'island' }),
      example('different-si', { si: 'SI1.0' }),
      example('different-si-wrong-face', {
        si: 'SI1.0',
        openings: [{ kind: 'main', a: [9, 3.9], b: [9, 5.9] }],
      }),
      example('unknown-si', { si: null }),
      example('zone', { shopType: 'zone' }),
      example('unscaled-source', { plan: { fileId: plan.fileId, page: 1 } }),
      example('same-si', { obstacles: null }),
    ])
    expect(rankCases(query(), library).map(({ item }) => item.id)).toEqual(['same-si'])
    expect(rankCases(query(), library, 'SI1.0').map(({ item }) => item.id)).toEqual([
      'different-si',
    ])
    expect(rankCases(query(), library, 'all').map(({ item }) => item.id)).toEqual([
      'different-si',
      'same-si',
    ])
    expect(rankCases({ ...query(), shopType: 'zone' }, library).map(({ item }) => item.id)).toEqual(
      ['zone'],
    )
  })

  it('adds marked references after close matches and caps the list at six distinct stores', () => {
    const smaller = ([x, y]: Point): [number, number] => [x * 0.66, y * 0.66]
    const matches = rankCases(
      query(),
      prepareCases([
        example('close', { name: '甲店 · 第一版' }),
        example('close-v2', { name: '甲店 · 第二版' }),
        example('reference', {
          boundary: outline.map(smaller),
          obstacles: [column.map(smaller)],
          openings: [{ kind: 'main', a: smaller([6, 6]), b: smaller([8, 6]) }],
        }),
      ]),
    )
    expect(matches.map(({ item, approximate }) => [item.id, approximate])).toEqual([
      ['close', false],
      ['reference', true],
    ])
    expect(
      rankCases(query(), prepareCases(Array.from({ length: 8 }, (_, i) => example(String(i))))),
    ).toHaveLength(6)
  })

  it('rejects a scale mismatch and requires the current plan to have a real scale', () => {
    const library = prepareCases([
      example('large', {
        boundary: outline.map(([x, y]) => [x * 2, y * 2]),
        obstacles: null,
        openings: [{ kind: 'main', a: [12, 12], b: [16, 12] }],
      }),
    ])
    expect(rankCases(query(), library)).toEqual([])
    const unverified = query({
      calibration: { verified: false, method: 'llm', reference: '待核准' },
    })
    expect(unverified.scaled).toBe(false)
    expect(rankCases(unverified, prepareCases([example('same-size')]))).toEqual([])
  })
})
