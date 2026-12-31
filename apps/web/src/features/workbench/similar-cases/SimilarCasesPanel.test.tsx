import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, within } from '@testing-library/react'
import { SpaceSchema } from '@store/shared'
import type { SimilarCase } from '@store/shared'
import { describe, expect, it, vi } from 'vitest'
import { caseQuery } from './case-matching.ts'
import { SimilarCasesPanel } from './SimilarCasesPanel.tsx'

const boundary: SimilarCase['boundary'] = [
  [0, 0],
  [8, 0],
  [8, 6],
  [0, 6],
]
const opening = { kind: 'main' as const, a: boundary[2]!, b: boundary[3]! }
const makeCase = (id: string, name: string, si: SimilarCase['si']): SimilarCase => ({
  id,
  name,
  si,
  shopType: 'island',
  boundary,
  obstacles: [],
  openings: [opening],
  plan: {
    fileId: '43af603c-7f5c-4dc4-98d2-741a950d37a5',
    page: 1,
    calibration: { mmPerPixel: 5, originPx: [0, 0], imageSizePx: [2000, 1400] },
  },
  renders: [],
})

describe('similar case SI selection', () => {
  it('keeps the project SI and updates the visible cases when the recommendation SI changes', () => {
    const client = new QueryClient()
    client.setQueryData(['similar-store-cases'], {
      cases: [
        makeCase('a', '中岛甲店', 'SI1.0'),
        makeCase('b', '中岛乙店', 'SI1.0'),
        makeCase('c', '中岛丙店', 'SI2.0'),
      ],
    })
    const query = caseQuery(
      SpaceSchema.parse({ schemaVersion: 1, boundary, height: 3.2, entrances: [opening] }),
      'island',
      'SI1.0',
    )
    render(
      <QueryClientProvider client={client}>
        <SimilarCasesPanel
          projectId="demo"
          projectName="独立试用项目"
          query={query}
          onTracePlan={vi.fn()}
        />
      </QueryClientProvider>,
    )
    const scope = screen.getByRole('combobox', { name: '推荐 SI' })
    const cases = () => screen.getByRole('combobox', { name: /^案例（\d+）$/u })
    const names = () =>
      within(cases())
        .getAllByRole('option')
        .map((option) => option.textContent)
    expect(names()).toEqual(['中岛甲店 · SI1.0', '中岛乙店 · SI1.0'])

    fireEvent.change(scope, { target: { value: 'SI2.0' } })
    expect(names()).toEqual(['中岛丙店 · SI2.0'])
    expect(screen.getByRole('button', { name: /中岛丙店/u })).toBeTruthy()
    expect(query?.si).toBe('SI1.0')

    fireEvent.change(scope, { target: { value: 'all' } })
    expect(names()).toEqual(['中岛甲店 · SI1.0', '中岛乙店 · SI1.0', '中岛丙店 · SI2.0'])

    fireEvent.change(scope, { target: { value: 'project' } })
    expect(names()).toEqual(['中岛甲店 · SI1.0', '中岛乙店 · SI1.0'])
  })
})
