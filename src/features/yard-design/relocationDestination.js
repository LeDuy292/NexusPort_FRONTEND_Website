import { formatYardPosition, normalizeYardPosition, parseYardPosition } from '../../utils/yardPosition.js'
import { zoneViolation } from './zoneRules.js'

const blockOf = slot => String(slot.blockCode || slot.block || '').trim().toUpperCase()
const lengthOf = slot => Number(slot.containerLengthFt || slot.size) || (Number(slot.bay) % 2 ? 20 : 40)
const modulesOf = slot => {
  const start = Math.floor((Number(slot.bay) - 1) / 2)
  return lengthOf(slot) >= 40 ? [start, start + 1] : [start]
}
const codeOf = slot => formatYardPosition(blockOf(slot), slot.bay, slot.row, slot.tier)
const cellKey = (module, row, tier) => `${module}:${Number(row)}:${Number(tier)}`

// Rank real configured slots only. Reservations block placement but cannot support a stack.
export function relocationCandidates(slots, { blockCode, containerType, fromLocation, reservations = [], grossWeightKg = 0 }) {
  const block = String(blockCode).toUpperCase()
  if (zoneViolation({ containerType }, block) || !/20|40|45/.test(containerType || '')) return []
  const size = /20/.test(containerType) ? 20 : 40
  const source = normalizeYardPosition(fromLocation)
  const localSlots = slots.filter(slot => blockOf(slot) === block)
  const cells = new Map()
  const add = slot => {
    if (blockOf(slot) !== block) return
    for (const module of modulesOf(slot)) {
      const key = cellKey(module, slot.row, slot.tier)
      if (!cells.has(key)) cells.set(key, [])
      cells.get(key).push(slot)
    }
  }
  for (const slot of localSlots) {
    if (slot.status !== 'empty' || slot.containerNumber || slot.reservedContainerNumber) add(slot)
  }
  for (const slot of reservations) add({ ...slot, status: 'reserved' })
  const origin = parseYardPosition(source)
  if (origin) add({ ...origin, containerLengthFt: size, status: 'moving' })

  return localSlots.filter(slot => {
    if (!slot.id || slot.mapped === false || slot.status !== 'empty' || lengthOf(slot) !== size || codeOf(slot) === source) return false
    if (![slot.bay, slot.row, slot.tier].every(value => Number.isInteger(Number(value)) && Number(value) > 0)) return false
    const modules = modulesOf(slot)
    if (modules.some(module => cells.has(cellKey(module, slot.row, slot.tier)))) return false
    for (let tier = 1; tier < Number(slot.tier); tier++) {
      for (const module of modules) {
        const support = (cells.get(cellKey(module, slot.row, tier)) || []).find(item =>
          ['occupied', 'in_yard'].includes(item.status) && codeOf(item) !== source &&
          Boolean(item.containerNumber || item.containerId) && (size !== 20 || lengthOf(item) === 20))
        if (!support) return false
        const lowerWeight = Number(support.grossWeightKg || 0)
        if (grossWeightKg > 0 && lowerWeight > 0 && grossWeightKg > lowerWeight) return false
      }
    }
    return true
  }).sort((a, b) => Number(a.row) - Number(b.row) || Number(a.tier) - Number(b.tier) || Number(a.bay) - Number(b.bay))
}

export async function selectRelocationDestination(candidates, validate, isCurrent = () => true) {
  for (const slot of candidates) {
    if (!isCurrent()) return null
    const validation = await validate(codeOf(slot))
    if (!isCurrent()) return null
    if (validation?.isValid) return { slot, validation }
  }
  return null
}
