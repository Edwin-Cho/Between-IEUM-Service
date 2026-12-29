import rows from './regions.generated.json' with { type: 'json' }

export interface RegionChoice {
  readonly code: string
  readonly name: string
  readonly level: 'district' | 'neighborhood'
}

// Only declared province abbreviations expand during exact lookup. Never guess a
// city from e.g. "중구" or silently map retired administrative names to new borders.
const shortNames: Readonly<Record<string, string>> = {
  '서울특별시': '서울', '부산광역시': '부산', '대구광역시': '대구', '인천광역시': '인천',
  '대전광역시': '대전', '울산광역시': '울산', '세종특별자치시': '세종', '경기도': '경기',
  '충청북도': '충북', '충청남도': '충남', '경상북도': '경북', '경상남도': '경남',
  '강원특별자치도': '강원', '전북특별자치도': '전북', '제주특별자치도': '제주',
}
const clean = (name: string) => name.normalize('NFC').trim().replace(/\s+/gu, ' ')
const byCode = new Map<string, RegionChoice>()
const byName = new Map<string, RegionChoice>()
const entries = rows.map(([code, name]) => {
  const parts = name.split(' ')
  const region: RegionChoice = { code, name, level: code.endsWith('00000') ? 'district' : 'neighborhood' }
  const alias = [shortNames[parts[0]] ?? parts[0], ...parts.slice(1)].join(' ')
  byCode.set(code, region)
  byName.set(name, region)
  byName.set(alias, region)
  return { region, leaf: parts.at(-1)!, alias, compact: name.replaceAll(' ', ''), compactAlias: alias.replaceAll(' ', '') }
})

const districts = entries.map(entry => entry.region).filter(region => region.level === 'district')

/** Each district code prefix owns one city/district row and its dong (catalog
 * invariant). A parent city may include multiple separately coded district rows. */
export function regionDistrictPrefixes(parent: RegionChoice): string[] {
  return districts.filter(row => row.code === parent.code || row.name.startsWith(parent.name + ' '))
    .map(row => row.code.slice(0, 5))
}

export function findRegionByCode(code: string): RegionChoice | null {
  return byCode.get(code) ?? null
}

export function findRegionByName(name: string): RegionChoice | null {
  return byName.get(clean(name)) ?? null
}

/** Canonical and explicit province-abbreviated names are equally valid search
 * labels. This preserves old records in filters without rewriting stored text. */
export function regionNameVariants(region: RegionChoice): string[] {
  const [first, ...rest] = region.name.split(' ')
  return [...new Set([region.name, [shortNames[first] ?? first, ...rest].join(' ')])]
}

export function displayRegionName(name:string): string {
  const region = findRegionByName(name)
  return region ? regionNameVariants(region).at(-1)! : name
}

/** Bounded, local-only prefix/substring discovery. These may be *offered*;
 * only choosing a concrete official code commits one. No free text is a value. */
export function searchRegions(query: string, limit = 24): RegionChoice[] {
  const cap = Number.isFinite(limit) ? Math.max(0, Math.min(60, Math.trunc(limit))) : 24
  if (!cap) return []
  const q = clean(query).slice(0, 100)
  if (!q) {
    const seen = new Set<string>()
    return entries.filter(({ region }) => {
      const province = region.code.slice(0, 2)
      if (region.level !== 'district' || seen.has(province)) return false
      seen.add(province)
      return true
    }).slice(0, cap).map(entry => entry.region)
  }
  const words = q.split(' ')
  const compact = words.join('')
  const matches: { region: RegionChoice; rank: number }[] = []
  for (const { region, leaf, alias, compact: full, compactAlias } of entries) {
    const literal = region.name === q || alias === q
    if (!literal && !full.includes(compact) && !compactAlias.includes(compact)
      && !words.every(word => region.name.includes(word) || alias.includes(word))) continue
    const rank = literal ? 0 : leaf === q ? 1 : leaf.startsWith(q) ? 2 : region.level === 'district' ? 3 : 4
    matches.push({ region, rank })
  }
  // The source is sorted by code. Stable sort breaks equal ranks deterministically.
  return matches.sort((a, b) => a.rank - b.rank).slice(0, cap).map(entry => entry.region)
}
