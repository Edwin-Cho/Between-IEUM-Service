import { findRegionByCode, findRegionByName, regionDistrictPrefixes, regionNameVariants } from './regionCatalog'

export interface FeedRegionFilter {
  /** A single PostgREST .or() expression. Other feed predicates still AND with this. */
  or: string
  matches: (regionCode: string | null | undefined, location: string) => boolean
}

// Neither LIKE wildcards nor regular expression/logic syntax from a saved label
// are operators. PostgREST's quoted filter grammar and SQL regex need distinct escaping.
const regexLiteral = (text: string) => text.replace(/[\\^$.*+?()[\]{}|]/g, '\\$&')
const quoteFilterValue = (value: string) => '"' + value.replace(/["\\]/g, '\\$&') + '"'
const wordsPattern = (text: string) => text.split(/\s+/u).map(regexLiteral).join('\\s+')

/** Mirror regionOf(): the trimmed left side of " · ", or the first two words of
 * an older unseparated location. Never match an unrelated venue in the right side. */
function legacyLabelPattern(label: string): string {
  const exact = '^\\s*' + regexLiteral(label) + '\\s* · '
  const words = label.split(/\s+/u)
  if (words.length > 2 || words.join(' ') !== label) return exact
  // A separated record must be tested only by its entire left-hand label.
  return exact + '|^(?!.* · )\\s*' + wordsPattern(label) + (words.length === 2 ? '(?:\\s|$)' : '\\s*$')
}

export function feedRegionFilter(input: string | undefined): FeedRegionFilter | null {
  const label = input?.trim()
  if (!label) return null
  if (label.includes('\0') || label.length > 240 || Array.from(label).length > 120)
    return { or: 'region_code.eq.0', matches: () => false }
  const choice = findRegionByName(label)
  // Only fully qualified official names/explicit province abbreviations are
  // geographic. Keep unqualified historical labels as labels, not guesses.
  const pattern = choice
    ? '^\\s*(?:' + regionNameVariants(choice).map(wordsPattern).join('|') + ')(?:\\s|$)'
    : legacyLabelPattern(label)
  const regex = new RegExp(pattern, 'su')
  const branches = ['and(region_code.is.null,location.match.' + quoteFilterValue(pattern) + ')']
  if (choice?.level === 'district') {
    // A city may contain separately coded 구. Do not assume a single five-digit prefix.
    for (const prefix of regionDistrictPrefixes(choice)) branches.push('region_code.like.' + prefix + '*')
  } else if (choice) branches.push('region_code.eq.' + choice.code)
  return {
    or: branches.join(','),
    matches(code, location) {
      if (code == null) return regex.test(location)
      if (!choice) return false
      const actual = findRegionByCode(code)
      return !!actual && (actual.code === choice.code || (choice.level === 'district' && actual.name.startsWith(choice.name + ' ')))
    },
  }
}
