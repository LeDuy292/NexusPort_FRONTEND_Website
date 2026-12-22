import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import assert from 'node:assert/strict';

const source = readFileSync(new URL('../src/pages/Yard/YardMovementOperations.jsx', import.meta.url), 'utf8');
const AsyncFunction = Object.getPrototypeOf(async function() {}).constructor;
function action(name, nextMarker, scope) {
  const start = source.indexOf(`  const ${name} = async (task) => {`);
  assert.ok(start >= 0);
  const bodyStart = source.indexOf('{', start) + 1;
  const end = source.indexOf(nextMarker, bodyStart);
  const body = source.slice(bodyStart, end).replace(/\s*};\s*$/, '');
  return new AsyncFunction(...Object.keys(scope), 'task', body).bind(null, ...Object.values(scope));
}
for (const fails of [false, true]) {
  test(`start lift ${fails ? 'keeps state on API error' : 'advances after API confirmation'}`, async () => {
    let changed = false, calls = 0;
    const run = action('handleStartTask', '  // Handle "ĐÃ ĐẾN', {
      yardTaskService: { startLift: async () => { calls++; if (fails) throw Error('offline'); } },
      showToast() {}, equipments: [], setTasks() { changed = true; }, setActiveTask() {}, setConfirmedPosInput() {},
    });
    await run({ id: 'REL-1', taskId: 'persisted', status: 'Assigned', to: 'B02-02-01-1' });
    assert.equal(calls, 1);
    assert.equal(changed, !fails);
  });
  test(`complete lift ${fails ? 'keeps state on API error' : 'refreshes physical containers after saving'}`, async () => {
    let changed = false, refreshed = false, calls = 0;
    const run = action('handleConfirmComplete', '  // Bulk Start Tasks', {
      confirmedPosInput: '', elapsedSeconds: 60,
      yardTaskService: { completeLift: async (id, payload) => {
        calls++; assert.equal(payload.completedLocation, 'B02-02-01-1'); if (fails) throw Error('occupied');
      } },
      loadAvailableContainers() { refreshed = true; }, showToast() {}, tasks: [],
      setTasks() { changed = true; }, setActiveTask() {}, setConfirmedPosInput() {},
    });
    await run({ id: 'REL-1', taskId: 'persisted', to: 'B02-02-01-1' });
    assert.equal(calls, 1);
    assert.equal(changed, !fails);
    assert.equal(refreshed, !fails);
  });
}
