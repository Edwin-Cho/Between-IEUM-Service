import { findRegionByName, type RegionChoice } from '../regions/regionCatalog'
import type { KakaoRegionAddress } from './kakaoMapLoader'
import { SEOUL_DISTRICTS } from './sampleRestaurants'

// These five IDs are app-authored sample sets, not coordinates for a live region lookup.
const fixtureDistricts: Readonly<Record<string, string>> = {
  '1168000000': 'gangnam', '1120000000': 'seongsu', '1114000000': 'euljiro',
  '1144000000': 'hongdae', '1141000000': 'sinchon',
}

export function sampleDistrictForRegion(code?: string) {
  return code ? SEOUL_DISTRICTS.find(area => area.id === fixtureDistricts[code]) : undefined
}

/** Fetch a center for the selected legal region only. Never store provider results. */
export function exactRegionCenter(choice: RegionChoice, rows: readonly KakaoRegionAddress[]) {
  for (const row of rows) {
    if (row.address_type && row.address_type !== 'REGION') continue
    const code = row.address?.b_code
    const label = row.address_name ?? row.address?.address_name
    if (code ? code !== choice.code : !label || findRegionByName(label)?.code !== choice.code) continue
    if (!/^[+-]?\d+(?:\.\d+)?$/.test(row.y) || !/^[+-]?\d+(?:\.\d+)?$/.test(row.x)) continue
    const lat = Number(row.y), lng = Number(row.x)
    if (lat >= 32 && lat <= 40 && lng >= 124 && lng <= 132) return { lat, lng }
  }
  return null
}
