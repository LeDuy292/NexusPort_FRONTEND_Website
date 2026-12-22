import test from 'node:test'
import assert from 'node:assert/strict'
import { committedTerminalCall } from '../src/features/terminal-operations/terminalMutation.js'
import { terminalCache as cache } from '../src/features/terminal-operations/terminalCache.js'

test('uses the committed version and audit event immediately without duplicating replays', () => {
  const event = { action: 'arrive', actor: 'dispatcher', occurredAt: '2026-12-23T01:00:00Z', count: 0 }
  const result = { call: { key: 'ship', version: 2, arrived: true }, event }
  const previous = { key: 'ship', version: 1, history: [] }
  const committed = committedTerminalCall(result, previous)
  assert.equal(committed.version, 2)
  assert.equal(committed.arrived, true)
  assert.deepEqual(committed.history, [event])
  assert.deepEqual(committedTerminalCall(result, committed).history, [event])
  assert.equal(committedTerminalCall(result, { ...committed, version: 3 }).version, 3)
})

test('invalidates other reads while preserving the committed call and newer concurrent state', async () => {
  cache.clear()
  let finish
  const oldRead = cache.load('staff:ship', () => new Promise(resolve => { finish = resolve }))
  await Promise.resolve()
  cache.put('staff:overview', { old: true })
  const committed = { version: 2, arrived: true, history: [{ action: 'arrive' }] }
  cache.invalidate('staff:ship', committed)
  finish({ version: 1, arrived: false })
  await oldRead
  assert.deepEqual(cache.peek('staff:ship'), committed)
  assert.equal(cache.peek('staff:overview'), undefined)
  cache.put('staff:ship', { version: 3, departed: true })
  cache.invalidate('staff:ship', committed)
  assert.equal(cache.peek('staff:ship').version, 3)
})

test('preserves existing history when an older backend has no audit event in its response', () => {
  const history = [{ action: 'arrive' }]
  assert.deepEqual(committedTerminalCall({ call: { version: 2 } }, { version: 1, history }).history, history)
})
