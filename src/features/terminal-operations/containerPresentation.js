export const loadingLabels = {
  READY: 'Sẵn sàng xếp', BLOCKED: 'Chưa đủ điều kiện', LOADED: 'Đã xếp tàu',
  DEPARTED: 'Đã rời cảng', CANCELLED_NO_ARRIVAL: 'Đã hủy — chưa vào cảng',
  RETAINED_AT_PORT: 'Chưa xếp tàu — còn tại cảng', EXCLUDED: 'Đã đóng kế hoạch cũ',
}
export function terminalStatusLabel(status) {
  const key = String(status || '').toUpperCase()
  return loadingLabels[key] || ({ SCHEDULED: 'Chờ cập cảng', OPERATING: 'Đang khai thác' })[key] || 'Chưa xác định'
}
export function exportContainerLocation(container) {
  if (container.status === 'Loaded' || ['LOADED', 'DEPARTED'].includes(container.loadingStatus)) return 'Đã rời bãi'
  if (container.departure_outcome === 'CANCELLED_NO_ARRIVAL' || container.loadingStatus === 'CANCELLED_NO_ARRIVAL') return 'Chưa vào cảng'
  if (container.yardSlot) return container.yardSlot
  const received = container.received_at_port || container.gate_in_at || container.position_id
    || container.departure_outcome === 'RETAINED_AT_PORT' || container.loadingStatus === 'RETAINED_AT_PORT'
    || ['GateIn', 'InYard'].includes(container.status)
  return received ? 'Chờ xác nhận vị trí bãi' : 'Chưa vào cảng'
}
