import { createContext } from 'react'

// World centre in metres, display scale in CSS pixels per metre.
export type PlanCamera = { x: number; z: number; scale: number; screenX: number; screenY: number }
export type CameraMemory = { node: string | null; view?: PlanCamera }
export const PlanCameraContext = createContext<CameraMemory | null>(null)
