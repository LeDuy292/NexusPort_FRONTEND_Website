// Cross-repository integration check. Run npm run test:workspace with NexusPort-App
// checked out beside this repository. The standalone frontend suite needs no sibling repo.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

test('web and mobile use the same graph and recalculation', () => {
  const graph = JSON.parse(fs.readFileSync(new URL('../src/features/yard-design/routeGraph.json', import.meta.url)));
  const source = fs.readFileSync(new URL('../src/features/yard-design/resolveYardRoute.js', import.meta.url), 'utf8');
  const native = JSON.parse(fs.readFileSync(new URL('../../NexusPort-App/src/features/driver/data/tienSaPlan.json', import.meta.url)));
  for (const key of ['version', 'nodes', 'edges', 'stops', 'areas']) assert.deepEqual(native[key], graph[key]);
  const nativeSource = fs.readFileSync(new URL('../../NexusPort-App/src/features/driver/data/resolveYardRoute.js', import.meta.url), 'utf8');
  assert.equal(nativeSource, source.replace('"./routeGraph.json"', '"./tienSaPlan.json"'));
});
