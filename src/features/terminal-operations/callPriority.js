export function callState(call, outgoing) {
  if (call.departed) return { rank: 3, status: 'DEPARTED', label: 'Đã rời cảng' }
  const n = call.counts
  if (!outgoing) {
    if (!call.arrived && n.imports > 0 && n.allocated >= n.imports)
      return { rank: 0, status: 'ARRIVAL_READY', label: 'Sẵn sàng cập cảng' }
    return call.arrived ? { rank: 1, status: 'OPERATING', label: 'Đang khai thác' }
      : { rank: 2, status: 'SCHEDULED', label: 'Chờ cập cảng' }
  }
  const importsDone = call.importsComplete ?? call.imports.every(c => ['IN_YARD','GATED_OUT','DELIVERED'].includes(c.dischargeStatus))
  if (call.arrived && n.exports > 0 && n.loaded + n.excluded >= n.exports && importsDone)
    return { rank: 0, status: 'DEPARTURE_READY', label: 'Sẵn sàng rời cảng' }
  return call.arrived ? { rank: 1, status: 'LOADING', label: 'Chờ xếp hàng' }
    : { rank: 2, status: 'SCHEDULED', label: 'Chờ cập cảng' }
}
export function compareCalls(a, b, outgoing) {
  return callState(a,outgoing).rank - callState(b,outgoing).rank ||
    String(outgoing ? a.etd || '' : a.eta || '').localeCompare(String(outgoing ? b.etd || '' : b.eta || '')) || a.key.localeCompare(b.key)
}
