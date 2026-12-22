// Short-lived, session-scoped memory only. Mutations never use cached readiness.
const values = new Map()
const pending = new Map()
let generation = 0
export const terminalCache = {
  peek: key => values.get(key),
  put(key, value) {
    if (values.get(key)?.version > value?.version) return
    values.delete(key)
    values.set(key, value)
    if (values.size > 24) values.delete(values.keys().next().value)
  },
  load(key, loader) {
    if (pending.has(key)) return pending.get(key)
    // Share StrictMode/remount GETs; one consumer unmounting must not abort another.
    const started = generation
    const promise = Promise.resolve().then(loader).then(value => {
      if (started === generation) terminalCache.put(key, value)
      return value
    }).finally(() => { if (pending.get(key) === promise) pending.delete(key) })
    pending.set(key, promise)
    return promise
  },
  clear() { generation += 1; values.clear(); pending.clear() },
  invalidate(key, committed) {
    const previous = values.get(key)
    terminalCache.clear()
    if (!key || !committed) return null
    const retained = previous?.version > committed?.version ? previous : committed
    terminalCache.put(key, retained)
    return retained
  },
}
