import test from 'node:test'
import assert from 'node:assert/strict'
import { exportContainerLocation, terminalStatusLabel } from '../src/features/terminal-operations/containerPresentation.js'

test('departure outcomes use Vietnamese labels without exposing enum codes', () => {
  assert.equal(terminalStatusLabel('RETAINED_AT_PORT'), 'Chưa xếp tàu — còn tại cảng')
  assert.equal(terminalStatusLabel('cancelled_no_arrival'), 'Đã hủy — chưa vào cảng')
  assert.equal(terminalStatusLabel('UNKNOWN_CODE'), 'Chưa xác định')
})
test('planned slots do not imply physical port admission', () => {
  assert.equal(exportContainerLocation({ status: 'Expected', reservedSlot: 'A01.01.01.1' }), 'Chưa vào cảng')
  assert.equal(exportContainerLocation({ departure_outcome: 'CANCELLED_NO_ARRIVAL', reservedSlot: 'A01.01.01.1' }), 'Chưa vào cảng')
})
test('received containers with missing positions are not shown outside the port', () => {
  for (const evidence of [{ gate_in_at: '2026-12-22' }, { received_at_port: true }, { departure_outcome: 'RETAINED_AT_PORT' }]) {
    assert.equal(exportContainerLocation(evidence), 'Chờ xác nhận vị trí bãi')
  }
  assert.equal(exportContainerLocation({ yardSlot: 'A01.02.02.1' }), 'A01.02.02.1')
  assert.equal(exportContainerLocation({ status: 'Loaded', yardSlot: 'A01.02.02.1' }), 'Đã rời bãi')
})
