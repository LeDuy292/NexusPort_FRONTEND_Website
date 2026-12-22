export const DECISION = { NEXT_VOYAGE: 'Đi chuyến sau', TAKE_BACK: 'Lấy hàng về' }
export const STATUS = {
  PENDING_LINE: ['Chờ hãng tàu xác nhận', 'tvo-pill tvo-scheduled'],
  APPROVED: ['Hãng tàu đã xác nhận', 'tvo-pill tvo-loaded'],
  REJECTED: ['Hãng tàu từ chối', 'tvo-pill tvo-blocked'],
  CANCELLED: ['Chủ hàng đã hủy', 'tvo-pill'],
}

/** Một dòng trạng thái xử lý ngắn gọn cho danh sách cont rớt tàu. */
export function rolloverSummary(item) {
  if (item.outcome !== 'RETAINED_AT_PORT') return 'Không áp dụng'
  const r = item.rollover
  if (!r || ['REJECTED', 'CANCELLED'].includes(r.status)) {
    return new Date(item.decisionDeadline) < new Date() ? 'Quá hạn chủ hàng quyết định' : 'Chờ chủ hàng quyết định'
  }
  return `${DECISION[r.decision]}${r.toVoyage ? ` · ${r.toVoyage.voyageNumber}` : ''} · ${STATUS[r.status]?.[0] || r.status}`
}

