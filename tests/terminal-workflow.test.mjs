import test from 'node:test'
import assert from 'node:assert/strict'
import { matchesCallView, terminalView } from '../src/features/terminal-operations/callWorkflow.js'
import { callState } from '../src/features/terminal-operations/callPriority.js'

test('defaults to active work and preserves explicit history filters', () => {
  for (const value of [null, undefined, '', 'invalid']) assert.equal(terminalView(value), 'active')
  for (const value of ['active', 'all', 'done']) assert.equal(terminalView(value), value)
})

for (const kind of ['export-only', 'import-only', 'mixed']) {
  test(`${kind}: active work is exclusive while completed steps remain in history`, () => {
    const call = { arrived: false, departed: false, importsComplete: kind === 'export-only', counts: {
      imports: kind === 'export-only' ? 0 : 2, inYard: 0, allocated: 2,
      exports: kind === 'import-only' ? 0 : 2, loaded: 0, excluded: 0,
    } }
    const visible = view => [false, true].map(outgoing => matchesCallView(call, outgoing, view))
    assert.deepEqual(visible('active'), [true, false])
    assert.deepEqual(visible('all'), [true, false])
    assert.deepEqual(visible('done'), [false, false])
    call.arrived = true
    assert.deepEqual(visible('active'), kind === 'export-only' ? [false, true] : [true, false])
    call.importsComplete = true
    call.counts.inYard = call.counts.imports
    assert.deepEqual(visible('active'), [false, true])
    assert.deepEqual(visible('all'), [true, true])
    assert.deepEqual(visible('done'), [true, false])
    call.counts.loaded = call.counts.exports
    // Finished loading still requires an explicit vessel departure.
    assert.deepEqual(visible('active'), [false, true])
    assert.deepEqual(visible('done'), [true, false])
    call.departed = true
    assert.deepEqual(visible('active'), [false, false])
    assert.deepEqual(visible('done'), [true, true])
    assert.deepEqual(visible('all'), [true, true])
    assert.equal(callState(call, false).label, kind === 'export-only' ? 'Đã cập cảng' : 'Hoàn tất dỡ hàng')
    assert.equal(callState(call, true).label, 'Đã rời cảng')
  })
}

test('supports full detail and compact counts without losing the stage boundary', () => {
  const call = { arrived: true, counts: { imports: 1, inYard: 1 } }
  assert.equal(matchesCallView(call, false, 'done'), true)
  assert.equal(matchesCallView({ ...call, imports: [{ dischargeStatus: 'PLANNED' }] }, true, 'all'), false)
})
