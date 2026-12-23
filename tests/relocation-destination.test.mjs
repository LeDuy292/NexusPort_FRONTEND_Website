import test from 'node:test'
import assert from 'node:assert/strict'
import { relocationCandidates, selectRelocationDestination } from '../src/features/yard-design/relocationDestination.js'

let id = 0
const slot = (bay, row, tier, more = {}) => ({ id: `slot-${++id}`, block: 'B01', bay, row, tier, containerLengthFt: 20, status: 'empty', ...more })
const options = { blockCode: 'B01', containerType: '20FT ST', fromLocation: 'B02.01.01.1' }
const occupied = (bay, row, tier, more) => slot(bay, row, tier, { status: 'occupied', containerNumber: `CONT-${bay}-${row}-${tier}`, ...more })

test('prioritizes front row then bottom tier then bay, independent of API ordering', () => {
  const ground = slot(3, 1, 1), upper = slot(1, 1, 2), back = slot(1, 2, 1)
  const result = relocationCandidates([back, upper, occupied(1, 1, 1), ground], options)
  assert.deepEqual(result.map(item => item.id), [ground.id, upper.id, back.id])
})
test('excludes occupied, reserved, maintenance, wrong size, wrong zone and unconfigured slots', () => {
  const good = slot(3, 1, 1)
  const slots = [good, slot(1, 1, 1, { id: null }), slot(5, 1, 1, { status: 'reserved' }), slot(7, 1, 1, { status: 'maintenance' }), slot(2, 1, 1, { containerLengthFt: 40 }), slot(9, 1, 1, { mapped: false })]
  assert.deepEqual(relocationCandidates(slots, options), [good])
  assert.deepEqual(relocationCandidates(slots, { ...options, containerType: '20FT RF' }), [])
  assert.deepEqual(relocationCandidates(slots, { ...options, containerType: '' }), [])
})
test('does not place on or above moving source or use a reservation as stack support', () => {
  const source = occupied(1, 1, 1), upper = slot(1, 1, 2)
  assert.deepEqual(relocationCandidates([source, upper], { ...options, fromLocation: 'B01-01-01-1' }), [])
  assert.deepEqual(relocationCandidates([slot(1, 1, 1, { status: 'reserved' }), upper], options), [])
  assert.deepEqual(relocationCandidates([occupied(1, 1, 2), slot(1, 1, 3)], options), [])
})
test('physical overlaps and shared reservations block both halves of 40ft positions', () => {
  const large = slot(2, 1, 1, { containerLengthFt: 40 })
  assert.deepEqual(relocationCandidates([large, occupied(3, 1, 1)], { ...options, containerType: '40FT HC' }), [])
  assert.deepEqual(relocationCandidates([large], { ...options, containerType: '40FT HC', reservations: [{ blockCode: 'B01', bay: 3, row: 1, tier: 1, size: 20 }] }), [])
})
test('requires full physical support and respects size and known weight limits', () => {
  const large = slot(2, 1, 2, { containerLengthFt: 40 })
  const supports = [occupied(1, 1, 1), occupied(3, 1, 1)]
  assert.deepEqual(relocationCandidates([large, ...supports], { ...options, containerType: '40FT HC' }), [large])
  assert.deepEqual(relocationCandidates([large, supports[0]], { ...options, containerType: '40FT HC' }), [])
  assert.deepEqual(relocationCandidates([slot(1, 1, 2), occupied(2, 1, 1, { containerLengthFt: 40 })], options), [])
  assert.deepEqual(relocationCandidates([slot(1, 1, 2), occupied(1, 1, 1, { grossWeightKg: 10000 })], { ...options, grossWeightKg: 20000 }), [])
})
test('uses next ranked candidate if server rejects a slot, and emits standard coordinates', async () => {
  const candidates = [slot(1, 1, 1), slot(3, 1, 1)]
  const calls = []
  const result = await selectRelocationDestination(candidates, async code => { calls.push(code); return { isValid: calls.length === 2 } })
  assert.equal(result.slot.id, candidates[1].id)
  assert.deepEqual(calls, ['B01.01.01.1', 'B01.03.01.1'])
})
test('ignores stale responses after changing container, block or closing the form', async () => {
  let current = true, calls = 0
  const result = await selectRelocationDestination([slot(1, 1, 1), slot(3, 1, 1)], async () => { calls++; current = false; return { isValid: true } }, () => current)
  assert.equal(result, null)
  assert.equal(calls, 1)
})
test('returns no choice when full and stops on network failure without a false selection', async () => {
  assert.equal(await selectRelocationDestination([], () => { throw Error('must not call') }), null)
  await assert.rejects(selectRelocationDestination([slot(1, 1, 1)], async () => { throw Error('offline') }), /offline/)
})
