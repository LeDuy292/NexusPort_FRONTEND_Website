import apiClient from '../../services/apiClient'
const base = '/node-api/terminal-operations'
const unwrap = response => response.data.data
export const terminalService = {
  overview: (date, signal) => apiClient.get(`${base}/overview`, { params: { date }, signal }).then(unwrap),
  call: (key, signal) => apiClient.get(`${base}/calls/${encodeURIComponent(key)}`, { signal }).then(unwrap),
  act: input => apiClient.post(`${base}/actions`, input).then(unwrap),
}
export const terminalError = error => error.response?.data?.error?.message || error.response?.data?.message || error.message || 'Không thể kết nối dữ liệu. Vui lòng thử lại.'
export const todayVn = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Ho_Chi_Minh' }).format(new Date())
export const timeVn = value => value ? new Intl.DateTimeFormat('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit' }).format(new Date(value)) : 'Chưa có lịch'
export const loadingLabels = { READY: 'Sẵn sàng xếp', BLOCKED: 'Chưa đủ điều kiện', LOADED: 'Đã xếp tàu', DEPARTED: 'Đã rời cảng', CANCELLED_NO_ARRIVAL: 'Đã hủy — chưa vào cảng', RETAINED_AT_PORT: 'Chưa xếp tàu — còn tại cảng', EXCLUDED: 'Đã đóng kế hoạch cũ' }
