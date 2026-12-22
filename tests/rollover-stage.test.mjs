import test from 'node:test'
import assert from 'node:assert/strict'
import { needsMyAction, rolloverStage } from '../src/features/terminal-operations/rolloverPresentation.js'

const future = new Date(Date.now() + 86400000).toISOString()
const past = new Date(Date.now() - 86400000).toISOString()
const base = { outcome: 'RETAINED_AT_PORT', inYard: true, decisionDeadline: future, rollover: null }

test('rollover stage follows shipper → line → fee', () => {
  assert.equal(rolloverStage({ ...base, outcome: 'CANCELLED_NO_ARRIVAL' }), 'NOT_ARRIVED')
  assert.equal(rolloverStage(base), 'AWAIT_CARRIER')
  assert.equal(rolloverStage({ ...base, decisionDeadline: past }), 'OVERDUE')
  assert.equal(rolloverStage({ ...base, inYard: false }), 'NOT_IN_YARD')
  assert.equal(rolloverStage({ ...base, rollover: { status: 'REJECTED' } }), 'AWAIT_CARRIER')
  assert.equal(rolloverStage({ ...base, rollover: { status: 'PENDING_LINE' } }), 'AWAIT_LINE')
  assert.equal(rolloverStage({ ...base, rollover: { status: 'APPROVED', storageFee: 0 } }), 'DONE')
  assert.equal(rolloverStage({ ...base, rollover: { status: 'APPROVED', storageFee: 300000, storageChargeStatus: 'UNPAID' } }), 'AWAIT_FEE')
  assert.equal(rolloverStage({ ...base, rollover: { status: 'APPROVED', storageFee: 300000, storageChargeStatus: 'PAID' } }), 'DONE')
})

test('only the party whose turn it is has an action', () => {
  const pending = { ...base, rollover: { status: 'PENDING_LINE' } }
  assert.equal(needsMyAction(base, 'Transport Company'), true)
  assert.equal(needsMyAction(base, 'Shipping Line'), false)
  assert.equal(needsMyAction(pending, 'Shipping Line'), true)
  assert.equal(needsMyAction(pending, 'Transport Company'), false)
  assert.equal(needsMyAction(base, 'Dispatcher'), false)
  assert.equal(needsMyAction({ ...base, rollover: { status: 'APPROVED', storageFee: 0 } }, 'Shipping Line'), false)
})
