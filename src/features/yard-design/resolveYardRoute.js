import plan from "./routeGraph.json";

// Rebuild the route on the current road graph. Old drawing coordinates must
// never be scaled or copied onto a different terminal plan.
export function resolveYardRoute(navigation, target) {
  if (navigation?.status !== "available") return navigation;
  if (navigation.map?.terminalPlan?.version === plan.version) return navigation;
  const unavailable = (message) => ({
    ...navigation, status: "unavailable", waypoints: [], message,
  });
  const previous = navigation.map;
  if (!previous?.version?.startsWith("tien-sa-simple-") ||
      (previous.validUntil && Date.parse(previous.validUntil) <= Date.now())) {
    return unavailable("Đang chờ cập nhật tuyến theo mặt bằng mới.");
  }
  // Conditions from an older geometry cannot be assumed to describe new roads.
  if (previous.nodes.some(n => n.restricted) ||
      previous.edges.some(e => e.restricted || e.congestion > 0)) {
    return unavailable("Điều kiện đường đã thay đổi. Vui lòng chờ điều phối cập nhật tuyến trên mặt bằng mới.");
  }
  return routeOnPlan(navigation, navigation.origin?.id, target, unavailable, "Đã cập nhật đường đi theo mặt bằng mới.");
}

// Lộ trình dự kiến cho xe chưa vào bãi: từ cổng vào (mặc định GATE-01) đến ô/khu đích, tính trên đồ thị đường hiện tại.
export function planYardRoute(target, originId = "gate:GATE-01") {
  const unavailable = (message) => ({ status: "unavailable", waypoints: [], message });
  return routeOnPlan({ status: "available" }, originId, target, unavailable, "Lộ trình dự kiến từ cổng vào đến vị trí bãi.");
}

function routeOnPlan(navigation, originId, target, unavailable, message) {
  const nodes = new Map(plan.nodes.map(n => [n.id, n]));
  const origin = nodes.get(originId);
  const area = plan.areas.find(a => a.code === (target?.block || target?.location));
  const bay = target?.bay ?? 1;
  const validSlot = area && Number.isInteger(bay) && bay >= 1 && bay < area.planning.bayModules * 2 &&
    (target?.row == null || (Number.isInteger(target.row) && target.row >= 1 && target.row <= area.planning.rows)) &&
    (target?.tier == null || (Number.isInteger(target.tier) && target.tier >= 1 && target.tier <= area.planning.tiers));
  const destination = target?.source === "gate"
    ? plan.nodes.find(n => n.gateCode === target.location)
    : validSlot ? nodes.get(plan.stops[`${area.code}:${bay}`])
    : !area && target?.location ? plan.nodes.find(n => n.location === target.location) : undefined;
  if (!origin || !destination) {
    return unavailable("Chưa xác định được điểm đầu hoặc điểm đích trên mặt bằng mới. Vui lòng liên hệ điều phối.");
  }
  const adjacency = new Map(plan.nodes.map(n => [n.id, []]));
  for (const edge of plan.edges) {
    if (edge.restricted || nodes.get(edge.from)?.restricted || nodes.get(edge.to)?.restricted) continue;
    adjacency.get(edge.from)?.push({ ...edge, from: edge.from, to: edge.to });
    if (edge.bidirectional) adjacency.get(edge.to)?.push({ ...edge, from: edge.to, to: edge.from });
  }
  const distance = new Map([[origin.id, 0]]), visited = new Set(), via = new Map();
  while (true) {
    let next, best = Infinity;
    for (const [id, cost] of distance) {
      if (!visited.has(id) && cost < best) { next = id; best = cost; }
    }
    if (!next || next === destination.id) break;
    visited.add(next);
    for (const edge of adjacency.get(next) || []) {
      const cost = best + (edge.routingCost || edge.distanceMeters);
      if (cost < (distance.get(edge.to) ?? Infinity)) {
        distance.set(edge.to, cost);
        via.set(edge.to, edge);
      }
    }
  }
  if (!distance.has(destination.id)) return unavailable("Không tìm được đường đi khả dụng trên mặt bằng mới.");
  const waypoints = [destination], segments = [];
  while (waypoints[0].id !== origin.id) {
    const edge = via.get(waypoints[0].id);
    segments.unshift(edge);
    waypoints.unshift(nodes.get(edge.from));
  }
  return {
    ...navigation, map: { ...plan, terminalPlan: { version: plan.version } },
    mapVersion: plan.version, origin, destinationNode: destination, waypoints, segments,
    distanceMeters: null, estimatedSeconds: null,
    message,
  };
}
