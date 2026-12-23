// Unsent text stays in this tab until it is sent, discarded or the demo restarts.
const prefix = 'ieum.review.draft.'
const memory = new Map<string, unknown>()

export function readDraft<T>(key: string): T | undefined {
  if (!memory.has(key)) {
    try {
      const source = sessionStorage.getItem(prefix + key)
      if (source) memory.set(key, JSON.parse(source))
    } catch { /* Memory still covers a blocked or damaged store. */ }
  }
  return memory.get(key) as T | undefined
}

export function saveDraft(key: string, value?: unknown) {
  if (value) memory.set(key, value)
  else memory.delete(key)
  try {
    if (value) sessionStorage.setItem(prefix + key, JSON.stringify(value))
    else sessionStorage.removeItem(prefix + key)
  } catch { /* See above. */ }
}

export function clearDrafts() {
  memory.clear()
  try {
    const keys = Array.from({ length: sessionStorage.length }, (_, i) => sessionStorage.key(i))
    for (const key of keys) if (key?.startsWith(prefix)) sessionStorage.removeItem(key)
  } catch { /* See above. */ }
}
