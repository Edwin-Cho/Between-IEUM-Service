// Bookmarks kept in this browser, separately for each account. An empty user is a guest.
const key = 'ieum.review.bookmarks.v1'
type Lists = Record<string, string[]>

function read(): Lists {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(key) ?? '{}')
    return Object.fromEntries(Object.entries(stored ?? {}).filter(([, ids]) => Array.isArray(ids)))
  } catch { return {} }
}

let lists = read()
const listeners = new Set<() => void>()
function change(next: Lists, store = true) {
  lists = next
  if (store) try { localStorage.setItem(key, JSON.stringify(lists)) } catch { /* They last until the page closes. */ }
  listeners.forEach(listener => listener())
}
globalThis.addEventListener?.('storage', e => { if (e.key === key) change(read(), false) })

export const device = {
  of: (user: string) => lists[user] ?? [],
  set(user: string, id: string, saved: boolean) {
    const rest = device.of(user).filter(other => other !== id)
    change({ ...lists, [user]: saved ? [id, ...rest] : rest })
  },
  /** Guest bookmarks join the account that signs in. */
  adopt(user: string) {
    if (user && device.of('').length) change({ ...lists, '': [], [user]: [...new Set([...device.of(''), ...device.of(user)])] })
  },
  clear() { change({}) },
  subscribe(listener: () => void) { listeners.add(listener) },
}
