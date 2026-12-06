import { verifySession } from './sessionValidation'
import { normalizeYardPositions } from '../utils/yardPosition'

const getApiBaseUrl = () => {
  let raw = '/api'
  try {
    raw = (import.meta.env.VITE_API_URL || '/api').trim().replace(/\/+$/, '')
  } catch {
    raw = '/api'
  }
  if (raw.startsWith('http') && !raw.endsWith('/api')) {
    return `${raw}/api`
  }
  return raw
}
const API_URL = getApiBaseUrl()

const getToken = () => {
  try {
    const stored = localStorage.getItem('user') || sessionStorage.getItem('user')
    return stored ? JSON.parse(stored)?.token : null
  } catch {
    return null
  }
}

const request = async (method, path, body = null) => {
  const token = getToken()
  const headers = {
    'Content-Type': 'application/json',
    ...(token ? { Authorization: `Bearer ${token}` } : {})
  }

  const cleanPath = path.startsWith('/') ? path : `/${path}`
  const url = `${API_URL}${cleanPath}`
  const options = {
    method,
    headers,
    ...(body ? { body: JSON.stringify(body) } : {})
  }

  const res = await fetch(url, options)
  const data = await res.json().catch(() => ({}))

  if (res.status === 401) {
    const state = await verifySession(token)
    const error = new Error(state === 'ended' ? (data?.message || 'Phiên làm việc đã kết thúc.') : 'Dịch vụ hiện chưa xác thực được yêu cầu. Vui lòng thử lại.')
    error.status = 401
    error.data = data
    throw error
  }

  if (!res.ok || data.success === false) {
    const msg = data.message || `Yêu cầu không thành công (HTTP ${res.status})`
    const error = new Error(msg)
    error.status = res.status
    error.data = data
    throw error
  }

  return normalizeYardPositions(data.data !== undefined ? data.data : data)
}

const expressApiClient = {
  get: (path) => request('GET', path),
  post: (path, body) => request('POST', path, body),
  put: (path, body) => request('PUT', path, body),
  patch: (path, body) => request('PATCH', path, body),
  delete: (path) => request('DELETE', path),
}

export default expressApiClient
