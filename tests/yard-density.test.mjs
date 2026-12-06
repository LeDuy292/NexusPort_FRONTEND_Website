import { test } from 'node:test'
import assert from 'node:assert/strict'
import { computeBlockDensity, getMergedYardSlotsForBlock, compatibleYardInventory } from '../src/services/yardPlanningRules.js'
import { renderableYardSlots } from '../src/features/yard-design/positions.js'

const areas = ['A01', 'B01'].map(code => ({ code, planning: { bayModules: 4, rows: 2, tiers: 2 } }))
const slot = (overrides = {}) => ({ block: 'A01', bay: 2, row: 1, tier: 1, status: 'occupied', containerNumber: 'MSCU1234567', containerLengthFt: 40, moduleSpan: 2, ...overrides })

test('a snapshot rejected by block detail cannot supply fallback occupancy to the overview', () => {
  for (const terminalPlan of [null, { version: 'old-layout' }]) {
    const snapshot = { terminalPlan, slots: [slot({ block: 'A04' })] }
    const accepted = compatibleYardInventory(snapshot, 'current-layout')
    assert.equal(accepted, null)
    assert.equal(computeBlockDensity(areas, accepted), null)
  }
  const snapshot = { terminalPlan: { version: 'current-layout' }, slots: [slot()] }
  assert.equal(compatibleYardInventory(snapshot, 'current-layout'), snapshot)
})

test('density counts physical containers and TEU, excluding reservations and empty slots', () => {
  const inventory = { slots: [
    slot(),
    slot({ bay: 3, row: 2, containerNumber: 'MSCU7654321', containerLengthFt: 20, moduleSpan: 1 }),
    slot({ tier: 2, status: 'reserved', containerNumber: 'BOOKED' }),
    slot({ bay: 4, status: 'empty', containerNumber: null }),
    slot({ bay: 1, row: 2, tier: 2, containerNumber: null }),
  ] }
  const density = computeBlockDensity(areas, inventory).A01
  assert.equal(density.count, 2)
  assert.equal(density.reservedCount, 1)
  assert.equal(density.occupiedTeu, 3)
  assert.equal(density.capacityTeu, 16)
  assert.equal(density.percent, 18.75)
})

test('old local reservation cannot hide a physically occupied container', () => {
  const inventory = { slots: [slot()] }
  const reservations = [{ blockCode: 'A01', bay: 2, row: 1, tier: 1, containerNo: 'MSCU1234567', status: 'reserved' }]
  const merged = getMergedYardSlotsForBlock('A01', inventory, reservations)
  assert.equal(merged.length, 1)
  assert.equal(merged[0].status, 'occupied')
  assert.equal(computeBlockDensity(areas, inventory, reservations).A01.count, 1)
})

test('an old reservation in another block cannot duplicate a container at its current position', () => {
  const inventory = { slots: [slot(), slot({ block: 'B01', status: 'reserved' })] }
  const reservations = [{ blockCode: 'B01', bay: 2, row: 1, tier: 1, containerNo: 'MSCU1234567', status: 'in_yard' }]
  const density = computeBlockDensity(areas, inventory, reservations, new Map([['MSCU1234567', 'in_yard']]))
  assert.equal(density.A01.count, 1)
  assert.equal(density.B01.count, 0)
  assert.equal(density.B01.reservedCount, 0)
})

test('a reservation cannot replace a physical 40ft container through an overlapping 20ft position', () => {
  const inventory = { slots: [slot()] }
  const reservations = [{ blockCode: 'A01', bay: 3, row: 1, tier: 1, containerNo: 'OTHER', status: 'reserved' }]
  const density = computeBlockDensity(areas, inventory, reservations).A01
  assert.equal(density.count, 1)
  assert.equal(density.reservedCount, 0)
})

test('old manifest slot cannot mark a different reserved container as physically present', () => {
  const inventory = { slots: [slot({ status: 'reserved', containerNumber: 'NEW' })] }
  const density = computeBlockDensity(areas, inventory, [], new Map([['A01.02.01.1', 'in_yard']])).A01
  assert.equal(density.count, 0)
  assert.equal(density.reservedCount, 1)
})

test('duplicate physical records count once and missing size falls back to bay convention', () => {
  const actual = slot({ moduleSpan: null, containerLengthFt: null })
  const density = computeBlockDensity(areas, { slots: [actual, { ...actual }] }).A01
  assert.equal(density.count, 1)
  assert.equal(density.occupiedTeu, 2)
  assert.equal(density.cells[0].occupiedTiers, 1)
})

test('A03 and A04 stay empty when historical positions are outside the current block geometry', () => {
  const blocks = ['A03', 'A04'].map(code => ({ code, planning: { bayModules: 20, rows: 6, tiers: 4 } }))
  const slots = blocks.flatMap(({ code }) => [
    slot({ block: code, bay: 41 }),
    slot({ block: code, bay: 40 }), // 40ft extends beyond the last module
    slot({ block: code, row: 7 }),
    slot({ block: code, tier: 5 }),
    slot({ block: code, row: 0 }),
    slot({ block: code, bay: -2 }),
    slot({ block: code, tier: 1.5, status: 'reserved' }),
  ])
  const density = computeBlockDensity(blocks, { slots })
  for (const block of blocks) {
    assert.deepEqual(renderableYardSlots(block, slots), [])
    assert.equal(density[block.code].count, 0)
    assert.equal(density[block.code].reservedCount, 0)
    assert.equal(density[block.code].percent, 0)
    assert.deepEqual(density[block.code].cells, [])
  }
})

test('overview counts only the same non-overlapping footprints visible in block detail, across all tiers', () => {
  const inventory = { slots: [slot(), slot({ bay: 3, containerNumber: 'HIDDEN', moduleSpan: 1, containerLengthFt: 20 }), slot({ tier: 2, containerNumber: 'UPPER' })] }
  const rendered = renderableYardSlots(areas[0], inventory.slots)
  assert.deepEqual(rendered.map(s => s.containerNumber), ['MSCU1234567', 'UPPER'])
  const density = computeBlockDensity(areas, inventory).A01
  assert.equal(density.count, rendered.length)
  assert.equal(density.occupiedTeu, 4)
  assert.equal(density.cells[0].occupiedTiers, 2)
})
