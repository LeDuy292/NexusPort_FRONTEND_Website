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

test('take-back: auto-approved order goes schedule → scheduled → fee at gate → picked up', () => {
  const tb = (takeBack, storageCharges = { total: 0, unpaid: 0 }) => ({ ...base, rollover: { status: 'APPROVED', decision: 'TAKE_BACK', payer: 'CARRIER', storageCharges, takeBack } })
  const deadline = future
  assert.equal(rolloverStage(tb({ deadline })), 'AWAIT_SCHEDULE')
  assert.equal(needsMyAction(tb({ deadline }), 'Transport Company'), true)
  assert.equal(needsMyAction(tb({ deadline }), 'Shipping Line'), false)
  assert.equal(rolloverStage(tb({ deadline: past, overdue: true })), 'PICKUP_OVERDUE')
  const booked = { deadline, booking: { code: 'BK-TB-1', gatedIn: false } }
  assert.equal(rolloverStage(tb(booked)), 'PICKUP_SCHEDULED')
  assert.equal(needsMyAction(tb(booked), 'Transport Company'), false)
  const atGate = { deadline, booking: { code: 'BK-TB-1', gatedIn: true } }
  assert.equal(rolloverStage(tb(atGate, { total: 300000, unpaid: 300000 })), 'AWAIT_FEE')
  assert.equal(rolloverStage(tb(atGate, { total: 300000, unpaid: 0 })), 'PICKUP_SCHEDULED')
  assert.equal(rolloverStage(tb({ ...atGate, completedAt: future })), 'PICKED_UP')
})

test('next voyage fee uses all storage charges including top-ups', () => {
  const nv = storageCharges => ({ ...base, rollover: { status: 'APPROVED', decision: 'NEXT_VOYAGE', storageFee: 100000, storageChargeStatus: 'PAID', storageCharges } })
  assert.equal(rolloverStage(nv({ total: 100000, unpaid: 0 })), 'DONE')
  assert.equal(rolloverStage(nv({ total: 200000, unpaid: 100000 })), 'AWAIT_FEE')
})
