import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const graph = JSON.parse(fs.readFileSync(new URL("../src/features/yard-design/routeGraph.json", import.meta.url)));
const source = fs.readFileSync(new URL("../src/features/yard-design/resolveYardRoute.js", import.meta.url), "utf8");
const { resolveYardRoute } = await import(`data:text/javascript;base64,${Buffer.from(source.replace('import plan from "./routeGraph.json";', `const plan = ${JSON.stringify(graph)};`)).toString("base64")}`);
const navigation = {
  status: "available", origin: { id: "gate:GATE-01", x: -100, y: -100 },
  map: { version: "tien-sa-simple-old", nodes: [], edges: [] },
  waypoints: [{ id: "old-road", x: -100, y: -100 }],
};
const target = { type: "slot", block: "C03", location: "C03.21.04.3", bay: 21, row: 4, tier: 3, source: "operation" };

test("recalculates every block on new roads and reaches its assigned bay", () => {
  for (const area of graph.areas) {
    for (const bay of [1, area.planning.bayModules * 2 - 1]) {
      const assigned = { ...target, block: area.code, bay };
      const route = resolveYardRoute(navigation, assigned);
      assert.equal(route.status, "available", `${area.code}:${bay}`);
      assert.equal(route.map.terminalPlan.version, graph.version);
      assert.equal(route.destinationNode.id, graph.stops[`${area.code}:${bay}`]);
      assert.equal(route.waypoints[0].id, "gate:GATE-01");
      assert.ok(route.waypoints.every(n => graph.nodes.some(p => p.id === n.id && p.x === n.x && p.y === n.y)));
      for (const segment of route.segments) {
        const edge = graph.edges.find(e => e.id === segment.id);
        assert.ok((edge.from === segment.from && edge.to === segment.to) ||
          (edge.bidirectional && edge.from === segment.to && edge.to === segment.from));
      }
      assert.equal(route.distanceMeters, null);
    }
  }
  assert.equal(navigation.waypoints[0].id, "old-road");
});

test("routes from a current stop to the exit and supports handover assignments", () => {
  for (const location of ["A-S1", "A-S2"]) {
    const inbound = resolveYardRoute(navigation, { type: "area", location });
    assert.equal(inbound.status, "available");
    assert.equal(inbound.destinationNode.location, location);
    const outbound = resolveYardRoute({ ...navigation, origin: inbound.destinationNode }, { source: "gate", location: "GATE-02" });
    assert.equal(outbound.status, "available");
    assert.equal(outbound.destinationNode.gateCode, "GATE-02");
  }
});

test("does not fabricate routes for unknown positions, invalid slots or untranslatable conditions", () => {
  for (const nav of [
    { ...navigation, origin: { id: "removed-road" } },
    { ...navigation, map: { ...navigation.map, version: "unrelated-map" } },
    { ...navigation, map: { ...navigation.map, nodes: [{ restricted: true }] } },
    { ...navigation, map: { ...navigation.map, edges: [{ congestion: 0.5 }] } },
    { ...navigation, map: { ...navigation.map, validUntil: "2000-01-01T00:00:00Z" } },
  ]) {
    assert.equal(resolveYardRoute(nav, target).status, "unavailable");
    assert.deepEqual(resolveYardRoute(nav, target).waypoints, []);
  }
  assert.equal(resolveYardRoute(navigation, { ...target, bay: 999 }).status, "unavailable");
  assert.equal(resolveYardRoute(navigation, { ...target, row: 7 }).status, "unavailable");
  assert.equal(resolveYardRoute(navigation, null).status, "unavailable");
});

test("preserves current routes and unavailable server responses", () => {
  const current = { ...navigation, map: { terminalPlan: { version: graph.version } } };
  assert.equal(resolveYardRoute(current, target), current);
  const unavailable = { status: "unavailable", waypoints: [] };
  assert.equal(resolveYardRoute(unavailable, target), unavailable);
});

test("web and mobile use the same graph and recalculation", () => {
  const native = JSON.parse(fs.readFileSync(new URL("../../NexusPort-App/src/features/driver/data/tienSaPlan.json", import.meta.url)));
  for (const key of ["version", "nodes", "edges", "stops", "areas"]) assert.deepEqual(native[key], graph[key]);
  const nativeSource = fs.readFileSync(new URL("../../NexusPort-App/src/features/driver/data/resolveYardRoute.js", import.meta.url), "utf8");
  assert.equal(nativeSource, source.replace('"./routeGraph.json"', '"./tienSaPlan.json"'));
});
