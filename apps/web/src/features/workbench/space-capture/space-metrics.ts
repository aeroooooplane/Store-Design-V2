import { createContext } from 'react'
import type { Space } from '@store/shared'

type Geometry = Pick<Space, 'boundary' | 'height'>
// One edit session. Only the left card subscribes, never the full workbench.
export function createSpaceMetrics() {
  let snapshot: Geometry | null = null
  const listeners = new Set<() => void>()
  return {
    subscribe(this: void, listener: () => void) {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
    read: () => snapshot,
    publish(value: Geometry) {
      snapshot = value
      for (const listener of listeners) listener()
    },
  }
}
export const SpaceMetricsContext = createContext(createSpaceMetrics())
