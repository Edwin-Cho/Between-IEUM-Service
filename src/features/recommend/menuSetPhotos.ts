// Each recommendation names a specific shared set. Use its bundled photograph,
// not a category illustration and not a photograph of just one component.
export const MENU_SET_IDS = [
  'rec-samgyeop-1', 'rec-samgyeop-2',
  'rec-dakgalbi-1', 'rec-dakgalbi-2',
  'rec-jeongol-1', 'rec-jeongol-2',
  'rec-bossam-1', 'rec-bossam-2',
  'rec-japanese-1', 'rec-japanese-2',
  'rec-chinese-1', 'rec-chinese-2',
  'rec-western-1', 'rec-western-2',
  'rec-etc-1', 'rec-etc-2',
] as const

export type MenuSetId = typeof MENU_SET_IDS[number]
export function menuSetPhotoUrl(id: MenuSetId) {
  return `/demo-media/menu-sets/${id}.webp`
}
