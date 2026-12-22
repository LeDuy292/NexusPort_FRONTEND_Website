import test from 'node:test'
import assert from 'node:assert/strict'
import { searchDepartureOutcomes } from '../src/features/terminal-operations/departureRows.js'

test('missed-vessel inventory includes unreceived cargo and orders both outcomes newest first', () => {
  const old = { id: 'old', containerNumber: 'OLD', outcome: 'RETAINED_AT_PORT', recordedAt: '2026-12-21T23:00:00+07:00' }
  const newest = { id: 'new', containerNumber: 'NEW', outcome: 'CANCELLED_NO_ARRIVAL', recordedAt: '2026-12-22T14:00:00Z' }
  const middle = { id: 'middle', containerNumber: 'MID', outcome: 'RETAINED_AT_PORT', recordedAt: '2026-12-22T15:00:00+07:00' }
  const items = [old, newest, middle]
  assert.deepEqual(searchDepartureOutcomes(items), [newest, middle, old])
  assert.deepEqual(items, [old, newest, middle])
})

test('search retains the newest-first order and supports historical booking and vessel fields', () => {
  const old = { id: 'old', bookingNumber: 'BK-HISTORY', vesselName: 'Tàu cũ', recordedAt: '2025-01-01' }
  const newest = { id: 'new', bookingNumber: 'BK-HISTORY', vesselName: 'Tàu cũ', recordedAt: '2026-01-01' }
  assert.deepEqual(searchDepartureOutcomes([old, newest], ' bk-history '), [newest, old])
  assert.deepEqual(searchDepartureOutcomes([old, newest], 'TÀU CŨ'), [newest, old])
  assert.deepEqual(searchDepartureOutcomes([old, newest], 'not-found'), [])
  assert.deepEqual(searchDepartureOutcomes(), [])
})
