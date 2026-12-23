import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { movementDurationMinutes } from '../src/features/yard-design/movementTiming.js';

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
      confirmedPosInput: '', movementDurationMinutes,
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

function extractHandler(signature, nextMarker, scope) {
  const start = source.indexOf(signature);
  assert.ok(start >= 0, signature);
  const bodyStart = source.indexOf('{', start) + 1;
  const body = source.slice(bodyStart, source.indexOf(nextMarker, bodyStart)).replace(/\s*};\s*$/, '');
  return new AsyncFunction(...Object.keys(scope), body).bind(null, ...Object.values(scope));
}

test('opening create form clears previous selection and defaults to tier 1', async () => {
  const values = {};
  const names = ['DestinationSelected', 'SlotValidation', 'ContainerSearch', 'NewContainerNo', 'NewContainerType', 'NewFromLocation', 'NewTargetTier', 'ContainerPage', 'PickerBlock', 'CreateModalOpen'];
  const scope = Object.fromEntries(names.map(name => [`set${name}`, value => { values[name] = value; }]));
  scope.loadAvailableContainers = () => {};
  await extractHandler('  const handleOpenCreateModal = () => {', '  // Initial load', scope)();
  assert.equal(values.NewContainerNo, '');
  assert.equal(values.NewContainerType, '');
  assert.equal(values.NewFromLocation, '');
  assert.equal(values.NewTargetTier, '1');
  assert.equal(values.DestinationSelected, false);
  assert.equal(values.CreateModalOpen, true);
});

test('bulk start saves each eligible task and preserves selection on partial failure', async () => {
  let tasks = [
    { id: 'one', taskId: '1', status: 'ASSIGNED' },
    { id: 'two', taskId: '2', status: 'READY' },
    { id: 'done', taskId: '3', status: 'COMPLETED' },
  ];
  let selection = ['one', 'two', 'done'];
  const calls = [];
  await extractHandler('  const handleBulkStartTasks = async () => {', '  // 1-Click AI', {
    tasks, selectedTaskIds: selection,
    runTaskAction: (task, action) => action(task),
    yardTaskService: { startLift: async id => { calls.push(id); if (id === '2') throw Error('offline'); return { startTime: '2026-12-22T01:00:00Z' }; } },
    setTasks: update => { tasks = update(tasks); },
    setSelectedTaskIds: update => { selection = update(selection); },
    showToast() {},
  })();
  assert.deepEqual(calls, ['1', '2']);
  assert.equal(tasks[0].status, 'IN PROGRESS');
  assert.equal(tasks[0].startTime, '2026-12-22T01:00:00Z');
  assert.equal(tasks[1].status, 'READY');
  assert.deepEqual(selection, ['two', 'done']);
});

test('rapid repeated movement clicks share a task lock, released after failure', async () => {
  const start = source.indexOf('  const runTaskAction = async (task, action) => {');
  const bodyStart = source.indexOf('{', start) + 1;
  const body = source.slice(bodyStart, source.indexOf('  // Modals & Drawers', bodyStart)).replace(/\s*};\s*$/, '');
  const pendingActions = { current: new Set() };
  const run = new AsyncFunction('pendingActions', 'setPendingActionIds', 'task', 'action', body).bind(null, pendingActions, () => {});
  let release, count = 0;
  const task = { taskId: 'same-task' };
  const first = run(task, () => { count++; return new Promise(resolve => { release = resolve; }); });
  await run(task, () => { count++; });
  assert.equal(count, 1);
  release();
  await first;
  await assert.rejects(run(task, async () => { throw Error('offline'); }));
  await run(task, () => { count++; });
  assert.equal(count, 2);
  assert.equal(pendingActions.current.size, 0);
});
