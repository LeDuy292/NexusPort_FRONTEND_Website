import apiClient from '../../services/apiClient'

const root = '/v1/ServiceOrders'
export const serviceOrderKey = ['eport-service-orders']
// Đơn đã duyệt và mọi container đã rời cảng được hiển thị là "Đã hoàn tất" (trạng thái này suy ra từ dữ liệu cổng/bãi, không lưu riêng)
const markCompleted = order => (order && order.isCompleted && order.status === 'APPROVED' ? { ...order, workflowStatus: order.status, status: 'COMPLETED' } : order)
export const serviceOrdersApi = {
  list: async params => { const data = (await apiClient.get(root, { params })).data; return data?.items ? { ...data, items: data.items.map(markCompleted) } : data },
  get: async id => markCompleted((await apiClient.get(`${root}/${id}`)).data),
  receipt: async (id, sourceContainerId) => (await apiClient.get(`${root}/${id}/receipt`, { params: { sourceContainerId: sourceContainerId || undefined } })).data,
  history: async id => (await apiClient.get(`${root}/${id}/history`)).data,
  billingResult: async (id, body) => (await apiClient.post(`${root}/${id}/billing-result`, body)).data,
  action: async (id, body) => (await apiClient.post(`${root}/${id}/actions`, body)).data,
  payments: async id => (await apiClient.get(`${root}/${id}/payments`)).data,
  resolvePaymentReturn: async orderCode => (await apiClient.get(`${root}/payments/return/${encodeURIComponent(orderCode)}`)).data,
  createPayment: async (id, body) => (await apiClient.post(`${root}/${id}/payments`, body)).data,
  syncPayment: async (id, paymentId, body) => (await apiClient.post(`${root}/${id}/payments/${paymentId}/sync`, body)).data,
  cancelPayment: async (id, paymentId, body) => (await apiClient.post(`${root}/${id}/payments/${paymentId}/cancel`, body)).data,
  listRefunds: async params => (await apiClient.get(`${root}/refunds`, { params })).data,
  approveRefundCancel: async (refundId, body) => (await apiClient.post(`${root}/refunds/${refundId}/approve-cancel`, body)).data,
  submitRefundBankInfo: async (orderId, body) => (await apiClient.post(`${root}/${orderId}/refund-bank-info`, body)).data,
  processRefund: async (refundId, body) => (await apiClient.post(`${root}/refunds/${refundId}/process`, body)).data,
  createRefundPayOsQr: async refundId => (await apiClient.post(`${root}/refunds/${refundId}/payos-qr`)).data,
  syncRefundPayOs: async (refundId, body) => (await apiClient.post(`${root}/refunds/${refundId}/payos-sync`, body)).data,
  executeRefundPayout: async (refundId, body) => (await apiClient.post(`${root}/refunds/${refundId}/payout`, body || {})).data,
  getCustomsReview: async id => (await apiClient.get(`${root}/${id}/customs-review`)).data,
  scanCustomsOcr: async (id, body) => (await apiClient.post(`${root}/${id}/customs-review/scan`, body || {})).data,
  approveCustoms: async (id, body) => (await apiClient.post(`${root}/${id}/customs-review/approve`, body || {})).data,
  rejectCustoms: async (id, body) => (await apiClient.post(`${root}/${id}/customs-review/reject`, body)).data,
  resubmitCustoms: async (id, body) => (await apiClient.post(`${root}/${id}/customs-review/resubmit`, body)).data,
}

export const customsReviewStatusLabels = {
  PENDING_REVIEW: 'Chờ duyệt Hải quan',
  CUSTOMS_APPROVED: 'Hải quan hợp lệ',
  CUSTOMS_REJECTED: 'HQ cần bổ sung',
}

export const orderStatusLabels = {
  DRAFT: 'Bản nháp', CONFIRMED: 'Đã xác nhận', PENDING_APPROVAL: 'Chờ Dispatcher xác nhận',
  RECEIVED: 'Đã tiếp nhận', APPROVED: 'Đã duyệt', COMPLETED: 'Đã hoàn tất', REJECTED: 'Đã từ chối', CANCELLED: 'Đã hủy',
  CANCEL_REQUESTED: 'Chờ duyệt hủy',
}
export const paymentStatusLabels = {
  NOT_REQUIRED: 'Không phát sinh phí', UNPAID: 'Chưa thanh toán', PENDING: 'Chờ thanh toán',
  CREATING: 'Đang tạo liên kết', SUBMITTED: 'Đang đối chiếu', PAID: 'Đã thanh toán', SUCCEEDED: 'Đã thanh toán', FAILED: 'Không thành công', CANCELLED: 'Đã hủy yêu cầu', EXPIRED: 'Đã hết hạn',
}
export const refundPaymentLabels = {
  CANCEL_REQUESTED: 'Đang đợi Admin phê duyệt hủy',
  AWAITING_BANK_INFO: 'Cần cập nhật thông tin STK',
  PENDING_TRANSFER: 'Chờ Admin chuyển khoản hoàn tiền',
  COMPLETED: 'Đã hoàn tiền',
  REJECTED: 'Từ chối hủy / hoàn tiền',
}
export const refundPaymentTones = {
  CANCEL_REQUESTED: 'orange',
  AWAITING_BANK_INFO: 'blue',
  PENDING_TRANSFER: 'orange',
  COMPLETED: 'green',
  REJECTED: 'red',
}
export const effectiveOrderStatus = order => (order?.refund?.status === 'CANCEL_REQUESTED' ? 'CANCEL_REQUESTED' : order?.status)
export const paymentStateLabel = order => order?.refund?.status && refundPaymentLabels[order.refund.status]
  ? refundPaymentLabels[order.refund.status]
  : order.pricingStatus === 'AWAITING' ? 'Chờ Dispatcher trả phí' : order.paymentReviewRequired
  ? 'Cần cảng đối soát'
  : order.registrationId ? paymentStatusLabels[order.paymentStatus] || order.paymentStatus || 'Chưa xác nhận' : 'Chưa xác nhận phí'
export const paymentStateTone = order => order?.refund?.status && refundPaymentTones[order.refund.status]
  ? refundPaymentTones[order.refund.status]
  : order?.paymentReviewRequired ? 'orange' : statusTone(order?.paymentStatus)
export function statusTone(status) {
  const tones = {
    DRAFT: 'orange',
    CONFIRMED: 'blue',
    PENDING_APPROVAL: 'yellow',
    RECEIVED: 'teal',
    APPROVED: 'green',
    COMPLETED: 'neutral',
    REJECTED: 'red',
    CANCELLED: 'red',
    CANCEL_REQUESTED: 'yellow',
    // payment
    NOT_REQUIRED: 'neutral',
    UNPAID: 'yellow',
    PENDING: 'orange',
    CREATING: 'orange',
    SUBMITTED: 'purple',
    PAID: 'green',
    SUCCEEDED: 'green',
    FAILED: 'red',
    CANCELLED: 'red',
    EXPIRED: 'red',
  }
  return tones[status] || 'blue'
}
