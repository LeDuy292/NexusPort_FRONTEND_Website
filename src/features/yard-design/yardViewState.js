const keys = ['block', 'module', 'row', 'tier', 'size']
const integer = (value, fallback, min, max) => {
  if (value === null || !/^\d+$/.test(value)) return fallback
  const n = Number(value)
  return Number.isSafeInteger(n) && n >= min && n <= max ? n : fallback
}
export function readYardView(params, areas) {
  const block = String(params.get('block') || '').toUpperCase()
  const area = areas.find(item => item.code === block)
  if (!area) return null
  if (!keys.slice(1).some(key => params.has(key))) return { block, selection: null }
  const size = params.get('size') === '20' || area.planning.bayModules < 2 ? 20 : 40
  return { block, selection: {
    size, module: integer(params.get('module'), 0, 0, Math.max(0, area.planning.bayModules - (size === 40 ? 2 : 1))),
    row: integer(params.get('row'), 1, 1, area.planning.rows),
    tier: integer(params.get('tier'), 1, 1, area.planning.tiers),
  } }
}
export function writeYardView(params, block, selection) {
  const next = new URLSearchParams(params)
  keys.forEach(key => next.delete(key))
  if (block) {
    next.set('block', block)
    if (selection) for (const key of keys.slice(1)) next.set(key, String(selection[key]))
  }
  return next
}
