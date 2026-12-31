import { createContext } from 'react'
import { isWallArt, LIGHTBOX_PRODUCTS, type Layout, type LightboxProduct } from '@store/shared'

export const AutomaticPicture = createContext<LightboxProduct | null>(null)

// Use the saved item order so moving or rotating a box does not change its picture.
// Compute a display copy only. Old review snapshots and user drafts must stay identical.
export function historyPictures(layout: Layout) {
  const defaults = new Map<string, LightboxProduct>()
  const items = layout.items.map((item) => {
    if (!isWallArt(item)) return item
    const product = LIGHTBOX_PRODUCTS[defaults.size % LIGHTBOX_PRODUCTS.length]!
    defaults.set(item.id, product)
    if (item.artwork || item.lightboxProduct) return item
    return { ...item, lightboxProduct: product }
  })
  return { layout: { ...layout, items }, defaults }
}
