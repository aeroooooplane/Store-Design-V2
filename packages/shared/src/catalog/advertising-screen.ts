import { nearestQuarter } from '../geometry/index.ts'

const SIZES = new Map([
  ['asset-2597250', 55],
  ['asset-3021147', 65],
  ['asset-11479197', 75],
  ['asset-11525433', 86],
  ['asset-2500908', 98],
])

export const advertisingScreenIds = [...SIZES.keys()]

/** Original catalogue ids remain readable in existing layouts. */
export const LEGACY_PORTRAIT_SCREENS = new Set(['asset-2597250', 'asset-2595839'])

export function advertisingScreenName(id: string | null | undefined): string | undefined {
  const inches = id ? SIZES.get(id) : undefined
  return inches ? `${inches}寸广告机` : undefined
}

export type ScreenOrientation = 'landscape' | 'portrait'

/** Flip just the screen face. The original 55-inch model is already portrait. */
export function portraitScreenFootprint(
  size: { w: number; d: number; h: number },
  rotation: number,
) {
  const quarter = nearestQuarter(rotation)
  return quarter === 90 || quarter === 270
    ? { w: size.w, d: size.h, h: size.d }
    : { w: size.h, d: size.d, h: size.w }
}

export function orientedScreenFootprint(
  native: { w: number; d: number; h: number },
  rotation: number,
  portrait: boolean,
) {
  const quarter = nearestQuarter(rotation)
  const across = quarter === 90 || quarter === 270 ? native.d : native.w
  return native.h > across === portrait ? native : portraitScreenFootprint(native, rotation)
}
