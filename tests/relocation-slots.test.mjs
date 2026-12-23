import test from 'node:test'
import assert from 'node:assert/strict'
import { relocationSlotAtModule } from '../src/features/yard-design/relocationSlots.js'

const slots = [
  { id: 'configured-40', block: 'C01', bay: 2, row: 1, tier: 1, containerLengthFt: 40, status: 'empty' },
  { id: 'configured-20', block: 'C01', bay: 5, row: 1, tier: 1, containerLengthFt: 20, status: 'empty' },
]
test('both halves of a configured 40ft envelope resolve to its real DB bay', () => {
  assert.equal(relocationSlotAtModule(slots, 'C01', 0, 1, 1, 40)?.bay, 2)
  assert.equal(relocationSlotAtModule(slots, 'C01', 1, 1, 1, 40)?.bay, 2)
})
test('drawing cells never imply configured 20ft/40ft alternatives or missing rows and tiers', () => {
  assert.equal(relocationSlotAtModule(slots, 'C01', 0, 1, 1, 20), null)
  assert.equal(relocationSlotAtModule(slots, 'C01', 2, 1, 1, 40), null)
  assert.equal(relocationSlotAtModule(slots, 'C02', 0, 1, 1, 40), null)
  assert.equal(relocationSlotAtModule(slots, 'C01', 0, 2, 1, 40), null)
  assert.equal(relocationSlotAtModule(slots, 'C01', 0, 1, 2, 40), null)
  assert.equal(relocationSlotAtModule(slots, 'C01', 2, 1, 1, 20)?.bay, 5)
})
test('keeps the configured status for callers to reject maintenance, reservation and occupied slots', () => {
  const maintenance = { ...slots[0], status: 'maintenance' }
  assert.equal(relocationSlotAtModule([maintenance], 'C01', 0, 1, 1, 40)?.status, 'maintenance')
  assert.equal(relocationSlotAtModule([{ ...slots[0], id: null }], 'C01', 0, 1, 1, 40), null)
})
