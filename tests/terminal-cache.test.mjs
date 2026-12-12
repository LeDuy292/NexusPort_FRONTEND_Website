import test from 'node:test'
import assert from 'node:assert/strict'
import { terminalCache as cache } from '../src/features/terminal-operations/terminalCache.js'
import { rememberTerminalCall } from '../src/features/terminal-operations/terminalNavigation.js'
test('coalesces concurrent GETs and isolates sessions', async () => {
  cache.clear()
  let calls = 0
  const load = async () => { calls++; return { version: 1 } }
  await Promise.all([cache.load('session-a:call', load), cache.load('session-a:call', load)])
  assert.equal(calls, 1)
  assert.deepEqual(cache.peek('session-a:call'), { version: 1 })
  assert.equal(cache.peek('session-b:call'), undefined)
})
test('mutation invalidation prevents an older in-flight response repopulating the cache', async () => {
  cache.clear()
  let finish
  const old = cache.load('call', () => new Promise(resolve => { finish = resolve }))
  await Promise.resolve()
  cache.clear()
  await cache.load('call', async () => ({ version: 2 }))
  finish({ version: 1 })
  await old
  assert.deepEqual(cache.peek('call'), { version: 2 })
  cache.put('call', { version: 1 })
  assert.deepEqual(cache.peek('call'), { version: 2 })
})
test('failed GETs are retryable and memory is bounded', async () => {
  cache.clear()
  await assert.rejects(cache.load('call', async () => { throw new Error('offline') }))
  assert.equal(cache.peek('call'), undefined)
  assert.equal(await cache.load('call', async () => 'recovered'), 'recovered')
  for (let i = 0; i < 30; i++) cache.put(`call-${i}`, i)
  assert.equal(cache.peek('call-0'), undefined)
  assert.equal(cache.peek('call-29'), 29)
})

test('overview navigation renders the selected call without losing newer data or session isolation', () => {
  cache.clear()
  globalThis.localStorage = { getItem: () => JSON.stringify({ token: 'staff-a' }) }
  const call={key:'export:ship-a',version:2,exports:[{containerNumber:'BOX1'}]}
  rememberTerminalCall(call)
  assert.equal(cache.peek('staff-a:export:ship-a').exports[0].containerNumber,'BOX1')
  cache.put('staff-a:export:ship-a',{...call,version:3,history:[{action:'load'}]})
  rememberTerminalCall(call)
  assert.equal(cache.peek('staff-a:export:ship-a').version,3)
  assert.equal(cache.peek('staff-a:export:ship-a').history[0].action,'load')
  globalThis.localStorage = { getItem: () => JSON.stringify({ token: 'staff-b' }) }
  assert.equal(cache.peek('staff-b:export:ship-a'),undefined)
  delete globalThis.localStorage
})
