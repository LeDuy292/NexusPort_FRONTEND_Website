export function parseYardPosition(value) {
  if (typeof value !== 'string') return null
  const parts = /^([a-z][a-z0-9]*)[.\-_]B?(\d+)[.\-_]R?(\d+)[.\-_]T?(\d+)$/i.exec(value.trim())
  if (!parts) return null
  const [bay, row, tier] = parts.slice(2).map(Number)
  if (![bay, row, tier].every(n => Number.isSafeInteger(n) && n > 0)) return null
  return { block: parts[1].toUpperCase(), bay, row, tier }
}

export function formatYardPosition(block, bay, row, tier) {
  return `${String(block).toUpperCase()}.${String(Number(bay)).padStart(2, '0')}.${String(Number(row)).padStart(2, '0')}.${Number(tier)}`
}

export function normalizeYardPosition(value) {
  const slot = parseYardPosition(value)
  if (slot) return formatYardPosition(slot.block, slot.bay, slot.row, slot.tier)
  if (typeof value !== 'string') return value
  const label = /^(?:Block|Khu)\s+([A-Z][A-Z0-9]*)\s*[·•–_-]\s*Bay\s*(\d+)\s*\(R?(\d+)\s*[-/_]\s*T?(\d+)\)$/i.exec(value.trim()) ||
    /^Block\s+([A-Z][A-Z0-9]*)\s*[·•]\s*Bay\s*(\d+)\s*[·•]\s*Row\s*(\d+)\s*[·•]\s*Tier\s*(\d+)$/i.exec(value.trim())
  return label ? formatYardPosition(...label.slice(1)) : value
}

const coordinateFields = new Set([
  'allocatedSlot', 'bufferSlot', 'completedLocation', 'coordinate', 'currentLocation',
  'currentPosition', 'formattedLocation', 'formattedSlot', 'from', 'fromLocation',
  'fromSlotLocation', 'fullLocation', 'location', 'locationCode', 'locationCoordinate',
  'newSlotCoordinate', 'posCode', 'position', 'recommendedBufferSlot', 'reservedSlot',
  'slotCode', 'slotCoordinate', 'slotName', 'slot_code', 'suggestedPosition', 'targetDestination',
  'targetLocation', 'targetSlot', 'to', 'toLocation', 'toSlotLocation', 'unstackedFrom',
  'unstackedTo', 'yardLocation', 'yardSlot', 'yard_slot',
])

// API responses can contain historical text alongside live coordinates.
export function normalizeYardPositions(payload) {
  if (!payload || typeof payload !== 'object') return payload
  for (const [key, value] of Object.entries(payload)) {
    if (typeof value === 'string' && coordinateFields.has(key)) {
      payload[key] = normalizeYardPosition(value)
    } else if (value && typeof value === 'object') {
      normalizeYardPositions(value)
    }
  }
  return payload
}
