import type { LayoutItem } from '@store/shared'

export function caseSymbolUrl(item: LayoutItem) {
  if (!item.assetId || item.assetId !== item.caseSymbolAssetId) return undefined
  if (item.assetId === 'asset-2360478') return new URL('./asset-2360478.svg', import.meta.url).href
  if (item.assetId === 'asset-34320268')
    return new URL('./asset-34320268.svg', import.meta.url).href
  return undefined
}
