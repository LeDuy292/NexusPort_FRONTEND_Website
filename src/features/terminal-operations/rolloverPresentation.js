export const DECISION = { NEXT_VOYAGE: 'Đi chuyến sau', TAKE_BACK: 'Lấy hàng về' }
export const STATUS = {
  PENDING_LINE: ['Chờ hãng tàu xác nhận', 'tvo-pill tvo-scheduled'],
  APPROVED: ['Đã duyệt', 'tvo-pill tvo-ready'],
  REJECTED: ['Hãng tàu từ chối', 'tvo-pill tvo-cancelled_no_arrival'],
  CANCELLED: ['Chủ hàng đã hủy', 'tvo-pill'],
}

export const CARRIER_ROLES = ['Transport Company', 'Carrier Staff', 'Carrier']
export const LINE_ROLE = 'Shipping Line'

/**
 * Giai đoạn xử lý của một cont trên trang "Cont rớt tàu".
 * label: hiển thị; tone: lớp màu của nhãn; actor: bên đang phải làm (CARRIER / LINE / null).
 */
export const STAGES = {
  AWAIT_CARRIER: { label: 'Chờ chủ hàng chọn hướng', tone: 'tvo-scheduled', actor: 'CARRIER' },
  OVERDUE: { label: 'Quá hạn chủ hàng quyết định', tone: 'tvo-cancelled_no_arrival', actor: 'CARRIER' },
  AWAIT_LINE: { label: 'Chờ hãng tàu xác nhận', tone: 'tvo-operating', actor: 'LINE' },
  AWAIT_FEE: { label: 'Chờ thanh toán phí lưu bãi', tone: 'tvo-loading', actor: 'CARRIER' },
  DONE: { label: 'Hãng tàu đã xác nhận', tone: 'tvo-ready', actor: null },
  AWAIT_SCHEDULE: { label: 'Chờ đặt lịch lấy cont', tone: 'tvo-scheduled', actor: 'CARRIER' },
  PICKUP_OVERDUE: { label: 'Quá hạn lấy cont', tone: 'tvo-cancelled_no_arrival', actor: 'CARRIER' },
  PICKUP_SCHEDULED: { label: 'Đã đặt lịch lấy cont', tone: 'tvo-operating', actor: null },
  PICKED_UP: { label: 'Đã lấy cont ra cảng', tone: 'tvo-departed', actor: null },
  NOT_IN_YARD: { label: 'Không còn tại bãi', tone: '', actor: null },
  NOT_ARRIVED: { label: 'Chưa vào cảng · hồ sơ đã hủy', tone: 'tvo-departed', actor: null },
}

/** Tổng phí lưu bãi chưa trả của yêu cầu (gồm các khoản tính bù khi lấy hàng về). */
export function unpaidStorage(r) {
  if (!r) return 0
  if (r.storageCharges) return Number(r.storageCharges.unpaid || 0)
  return r.storageFee > 0 && r.storageChargeStatus !== 'PAID' ? Number(r.storageFee) : 0
}

export function rolloverStage(item) {
  if (item.outcome !== 'RETAINED_AT_PORT') return 'NOT_ARRIVED'
  const r = item.rollover
  if (r?.status === 'PENDING_LINE') return 'AWAIT_LINE'
  if (r?.status === 'APPROVED' && r.decision === 'TAKE_BACK') {
    const t = r.takeBack || {}
    if (t.completedAt) return 'PICKED_UP'
    if (unpaidStorage(r) > 0 && t.booking?.gatedIn) return 'AWAIT_FEE'
    if (t.overdue) return 'PICKUP_OVERDUE'
    if (!t.booking) return 'AWAIT_SCHEDULE'
    return 'PICKUP_SCHEDULED'
  }
  if (r?.status === 'APPROVED') return unpaidStorage(r) > 0 ? 'AWAIT_FEE' : 'DONE'
  if (!item.inYard) return 'NOT_IN_YARD'
  return new Date(item.decisionDeadline) < new Date() ? 'OVERDUE' : 'AWAIT_CARRIER'
}

/** Vai trò hiện tại có việc phải làm với cont này không. */
export function needsMyAction(item, role) {
  const actor = STAGES[rolloverStage(item)].actor
  return (actor === 'CARRIER' && CARRIER_ROLES.includes(role)) || (actor === 'LINE' && role === LINE_ROLE)
}

/** Một dòng trạng thái xử lý ngắn gọn cho danh sách cont rớt tàu. */
export function rolloverSummary(item) {
  if (item.outcome !== 'RETAINED_AT_PORT') return 'Không áp dụng'
  const r = item.rollover
  if (!r || ['REJECTED', 'CANCELLED'].includes(r.status)) return STAGES[rolloverStage(item)].label
  if (r.decision === 'TAKE_BACK') return `${DECISION.TAKE_BACK} · ${STAGES[rolloverStage(item)].label}`
  return `${DECISION[r.decision]}${r.toVoyage ? ` · ${r.toVoyage.voyageNumber}` : ''} · ${STATUS[r.status]?.[0] || r.status}`
}
