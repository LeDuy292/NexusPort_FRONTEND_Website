import test from 'node:test'
import assert from 'node:assert/strict'
import { callState } from '../src/features/terminal-operations/callPriority.js'

test('export-only call is ready for explicit arrival without import allocations', () => {
  assert.equal(callState({counts:{imports:0,allocated:0}},false).status,'ARRIVAL_READY')
})
test('import-only call is ready for manual departure once discharge finishes', () => {
  const call = {arrived:true,counts:{imports:1,exports:0,loaded:0,excluded:0},importsComplete:true}
  assert.equal(callState(call,true).status,'DEPARTURE_READY')
  assert.notEqual(callState({...call,importsComplete:false},true).status,'DEPARTURE_READY')
  assert.equal(callState({...call,departed:true},true).status,'DEPARTED')
})
