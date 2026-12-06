import apiClient from './apiClient'

function readFileAsBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result)
    reader.onerror = reject
    reader.readAsDataURL(file)
  })
}

export const eportDocCheckService = {
  // Danh sách chứng từ yêu cầu (chỉ chiều Nhập & Chiều Xuất)
  async getRequiredDocuments(serviceType, { dg = false } = {}) {
    const res = await apiClient.get(
      `/api/eport/services/${encodeURIComponent(serviceType)}/required-documents`,
      { params: { dg: dg ? 'true' : 'false' } }
    )
    return res?.data?.data ?? res?.data ?? []
  },

  async createOrGetOrder(payload) {
    const res = await apiClient.post('/api/eport/orders', payload)
    return res?.data?.data ?? res?.data
  },

  async uploadDocument(orderId, { documentType, file }) {
    const fileBase64 = file ? await readFileAsBase64(file) : null
    const res = await apiClient.post(`/api/eport/orders/${orderId}/documents`, {
      documentType,
      fileName: file?.name || `${documentType.toLowerCase()}.pdf`,
      mimeType: file?.type || 'application/pdf',
      fileSizeBytes: file?.size || 1024,
      fileBase64,
    })
    return res?.data?.data ?? res?.data
  },

  async removeDocument(orderId, docId) {
    const res = await apiClient.delete(`/api/eport/orders/${orderId}/documents/${docId}`)
    return res?.data?.data ?? res?.data
  },

  async submitDocuments(orderId, { sync = false } = {}) {
    const res = await apiClient.post(`/api/eport/orders/${orderId}/submit-documents`, { sync })
    return res?.data?.data ?? res?.data
  },

  async getDocumentCheck(orderId) {
    const res = await apiClient.get(`/api/eport/orders/${orderId}/document-check`)
    return res?.data?.data ?? res?.data
  },

  async assertPaymentReady(orderId) {
    const res = await apiClient.post(`/api/eport/orders/${orderId}/assert-payment-ready`)
    return res?.data?.data ?? res?.data
  },

  async recheckOrder(orderId) {
    const res = await apiClient.post(`/api/eport/orders/${orderId}/recheck`)
    return res?.data?.data ?? res?.data
  },

  async getProtectedFile(orderId, docId) {
    const res = await apiClient.get(`/api/eport/orders/${orderId}/documents/${docId}/file`)
    return res?.data?.data ?? res?.data
  },

  // Staff Review Queue
  async listReviewQueue(params = {}) {
    const res = await apiClient.get('/api/staff/document-reviews', { params })
    return res?.data?.data ?? res?.data ?? []
  },

  async claimOrder(orderId) {
    const res = await apiClient.post(`/api/staff/document-reviews/${orderId}/claim`)
    return res?.data?.data ?? res?.data
  },

  async submitDecision(orderId, { decision, version, note }) {
    const res = await apiClient.post(`/api/staff/document-reviews/${orderId}/decision`, {
      decision,
      version,
      note,
    })
    return res?.data?.data ?? res?.data
  },

  // Admin Config & KPI
  async listDocRequirements() {
    const res = await apiClient.get('/api/admin/doc-requirements')
    return res?.data?.data ?? res?.data ?? []
  },

  async updateDocRequirement(id, payload) {
    const res = await apiClient.put(`/api/admin/doc-requirements/${id}`, payload)
    return res?.data?.data ?? res?.data
  },

  async getDocRules() {
    const res = await apiClient.get('/api/admin/doc-rules')
    return res?.data?.data ?? res?.data
  },

  async updateDocRules(payload) {
    const res = await apiClient.put('/api/admin/doc-rules', payload)
    return res?.data?.data ?? res?.data
  },

  async listErrorCatalog() {
    const res = await apiClient.get('/api/admin/doc-error-catalog')
    return res?.data?.data ?? res?.data ?? []
  },

  async updateErrorCatalog(code, payload) {
    const res = await apiClient.put(`/api/admin/doc-error-catalog/${encodeURIComponent(code)}`, payload)
    return res?.data?.data ?? res?.data
  },

  async getDocCheckStats(params = {}) {
    const res = await apiClient.get('/api/admin/doc-check-stats', { params })
    return res?.data?.data ?? res?.data
  },
}

export default eportDocCheckService
