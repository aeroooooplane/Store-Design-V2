import { createContext } from 'react'

// Keep the provider identity independent of React refreshes of the history button.
export interface NodeEditHistoryContextValue {
  projectId: string
  nodeId: string
  flush: () => Promise<boolean>
  onRestored: () => void
}

export const NodeEditHistoryContext = createContext<NodeEditHistoryContextValue | null>(null)
