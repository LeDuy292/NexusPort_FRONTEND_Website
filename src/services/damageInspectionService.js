import apiClient from './apiClient'

export const SEVERITY_META = {
  0: { label: 'Mức 0 · Đạt chuẩn', short: 'Mức 0', badge: 'bg-emerald-50 text-emerald-700 border-emerald-200', dot: 'bg-emerald-500' },
  1: { label: 'Mức 1 · Hư hỏng nhẹ', short: 'Mức 1', badge: 'bg-sky-50 text-sky-700 border-sky-200', dot: 'bg-sky-500' },
  2: { label: 'Mức 2 · Trung bình', short: 'Mức 2', badge: 'bg-amber-50 text-amber-800 border-amber-300', dot: 'bg-amber-500' },
  3: { label: 'Mức 3 · Hư hỏng nặng', short: 'Mức 3', badge: 'bg-rose-50 text-rose-800 border-rose-300', dot: 'bg-rose-600' },
}

export const REPORT_STATUS_LABELS = {
  NEW: 'Mới tạo',
  PENDING_VERIFICATION: 'Chờ giám sát xác minh',
  CONFIRMED_SEVERE: 'Đã xác nhận nặng',
  AWAITING_LINE_DECISION: 'Chờ hãng tàu quyết định',
  UNDER_REPAIR: 'Đang sửa chữa / M&R',
  RESOLVED: 'Đã xử lý',
  DOWNGRADED: 'Đã hạ mức',
  REJECTED: 'Hãng tàu từ chối',
  DISPUTED: 'Đang tranh chấp',
  CLOSED: 'Đã đóng',
}

export const DISPOSITION_OPTIONS = [
  { value: 'QUARANTINE', label: 'Cách ly tại bãi' },
  { value: 'SEND_TO_MR', label: 'Đưa xưởng sửa chữa (M&R)' },
  { value: 'SWAP_CONTAINER', label: 'Đổi container thay thế' },
  { value: 'REJECT', label: 'Từ chối nhận container' },
  { value: 'WRITE_OFF', label: 'Loại khỏi khai thác' },
]

export const DAMAGE_TYPE_OPTIONS = [
  { value: 'HOLE', label: 'Thủng vỏ (HOLE)' },
  { value: 'CUT_TEAR', label: 'Rách xuyên vỏ (CUT_TEAR)' },
  { value: 'DENT', label: 'Móp vỏ (DENT)' },
  { value: 'BENT', label: 'Cong khung/vách (BENT)' },
  { value: 'BROKEN', label: 'Gãy bộ phận (BROKEN)' },
  { value: 'CRACK', label: 'Nứt (CRACK)' },
  { value: 'CORROSION', label: 'Rỉ sét (CORROSION)' },
  { value: 'MISSING_PART', label: 'Thiếu bộ phận (MISSING_PART)' },
  { value: 'DOOR_LOCK_DAMAGE', label: 'Hư khóa cửa (DOOR_LOCK_DAMAGE)' },
  { value: 'OLD_DG_LABEL', label: 'Tem DG cũ (OLD_DG_LABEL)' },
]

export const FACE_OPTIONS = [
  { value: 'LEFT', label: 'Mặt trái (LEFT)' },
  { value: 'RIGHT', label: 'Mặt phải (RIGHT)' },
  { value: 'FRONT', label: 'Mặt trước (FRONT)' },
  { value: 'DOOR', label: 'Mặt cửa (DOOR)' },
  { value: 'ROOF', label: 'Mặt nóc (ROOF)' },
  { value: 'UNDERSIDE', label: 'Mặt đáy (UNDERSIDE)' },
]

export const COMPONENT_OPTIONS = [
  { value: 'SIDE_PANEL', label: 'Vách bên (SIDE_PANEL)' },
  { value: 'FRONT_PANEL', label: 'Vách trước (FRONT_PANEL)' },
  { value: 'ROOF_PANEL', label: 'Tấm nóc (ROOF_PANEL)' },
  { value: 'DOOR_PANEL', label: 'Cánh cửa (DOOR_PANEL)' },
  { value: 'CORNER_POST', label: 'Trụ góc — Chịu lực (CORNER_POST)' },
  { value: 'CORNER_CASTING', label: 'Góc gù — Chịu lực (CORNER_CASTING)' },
  { value: 'TOP_RAIL', label: 'Đà trên — Chịu lực (TOP_RAIL)' },
  { value: 'BOTTOM_RAIL', label: 'Đà dưới — Chịu lực (BOTTOM_RAIL)' },
  { value: 'CROSS_MEMBER', label: 'Đà ngang — Chịu lực (CROSS_MEMBER)' },
  { value: 'DOOR_LOCKING_BAR', label: 'Thanh khóa cửa (DOOR_LOCKING_BAR)' },
  { value: 'DOOR_GASKET', label: 'Gioăng cửa (DOOR_GASKET)' },
  { value: 'CSC_PLATE', label: 'Biển CSC (CSC_PLATE)' },
  { value: 'OTHER', label: 'Bộ phận khác' },
]

export const damageInspectionService = {
  async submitGateScan(payload) {
    const res = await apiClient.post('/gate/scans', payload, { timeout: 20000 })
    return res.data?.data
  },

  async getLaneCurrent(laneId) {
    const res = await apiClient.get(`/gate/lanes/${encodeURIComponent(laneId)}/current`)
    return res.data?.data
  },

  async listReports(params = {}) {
    const res = await apiClient.get('/damage-reports', { params })
    return res.data?.data || { items: [], total: 0 }
  },

  async getReportDetail(id) {
    const res = await apiClient.get(`/damage-reports/${encodeURIComponent(id)}`)
    return res.data?.data
  },

  async verifyReport(id, payload) {
    const res = await apiClient.post(`/damage-reports/${encodeURIComponent(id)}/verify`, payload)
    return res.data?.data
  },

  async addManualFinding(id, payload) {
    const res = await apiClient.post(`/damage-reports/${encodeURIComponent(id)}/findings`, payload)
    return res.data?.data
  },

  async applyDisposition(id, payload) {
    const res = await apiClient.post(`/damage-reports/${encodeURIComponent(id)}/disposition`, payload)
    return res.data?.data
  },

  async disputeReport(id, payload) {
    const res = await apiClient.post(`/damage-reports/${encodeURIComponent(id)}/dispute`, payload)
    return res.data?.data
  },

  async getContainerHistory(containerNo) {
    const res = await apiClient.get(`/containers/${encodeURIComponent(containerNo)}/damage-history`)
    return res.data?.data || []
  },

  async getKpis() {
    const res = await apiClient.get('/damage-reports/kpi')
    return res.data?.data
  },

  async getOpenDamagedContainers() {
    const res = await apiClient.get('/damage-reports/open-containers')
    return res.data?.data || []
  },

  async getSeverityRules() {
    const res = await apiClient.get('/admin/severity-rules')
    return res.data?.data || { configs: [], history: [] }
  },

  async saveSeverityRule(payload) {
    const res = await apiClient.put('/admin/severity-rules', payload)
    return res.data?.data
  },
}

export default damageInspectionService
