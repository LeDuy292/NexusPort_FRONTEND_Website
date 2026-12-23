import { test } from 'node:test'
import assert from 'node:assert/strict'
import { movementElapsedSeconds, movementDurationMinutes } from '../src/features/yard-design/movementTiming.js'

const start = '2026-12-22T01:00:00Z'
const now = Date.parse(start)
test('movement duration follows saved start time across reloads and delayed ticks', () => {
  assert.equal(movementElapsedSeconds(start, now + 125000), 125)
  assert.equal(movementDurationMinutes(start, now + 125000), 2)
  assert.equal(movementDurationMinutes(start, now + 10000), 1)
})
test('missing, invalid and future timestamps never produce negative or NaN timers', () => {
  for (const value of ['', undefined, 'invalid']) {
    assert.equal(movementElapsedSeconds(value, now), 0)
    assert.equal(movementDurationMinutes(value, now), 1)
  }
  assert.equal(movementElapsedSeconds(start, now - 1000), 0)
})
