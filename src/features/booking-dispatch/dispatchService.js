import { io } from 'socket.io-client'
import apiClient from '../../services/apiClient'

export async function getDispatchBoard(date, filter, page, signal) {
  const response = await apiClient.get('/booking-dispatch/board', { params: { date, filter, page }, signal })
  const data = response.data.data
  if (!data?.pagination) throw new Error('Dịch vụ điều phối chưa hỗ trợ phân trang. Vui lòng cập nhật backend.')
  return data
}
export async function getDispatchBooking(date, selection, signal) {
  const response = await apiClient.get('/booking-dispatch/board/booking', { params: { ...selection, date }, signal })
  return response.data.data
}
export async function setAutomaticAdmission(automatic) {
  const { data } = await apiClient.put('/booking-dispatch/automatic-admission', { automatic })
  return data.data
}
export async function updateDispatch(booking, action, values = {}) {
  const response = await apiClient.post('/booking-dispatch/' + booking.id + '/' + action,
    { ...values, expectedVersion: booking.dispatch?.version || 0 })
  return response.data.data.booking
}
export async function getVehicleDwell(view, page, signal, filters = {}) {
  const { data } = await apiClient.get('/booking-dispatch/vehicle-dwell', { params: { view, page, ...filters }, signal })
  return data.data
}
export async function reviewVehicleDwell(visit, amountVnd, reason) {
  await apiClient.post(`/booking-dispatch/vehicle-dwell/${visit.id}/review`, {
    revision: visit.revision, amountVnd, reason,
  })
}
export function connectDispatchBoard({ onChange, onAdmissionChange, onConnected, onDisconnected }) {
  let token
  try { token = JSON.parse(localStorage.getItem('user') || sessionStorage.getItem('user') || '{}').token } catch { return () => {} }
  if (!token) return () => {}
  const url = import.meta.env.VITE_DISPATCH_SOCKET_URL ||
    new URL(import.meta.env.VITE_API_URL || '/api', window.location.origin).origin
  const socket = io(url, { auth: { token }, transports: ['websocket', 'polling'], reconnection: true })
  socket.on('booking:dispatch_updated', onChange)
  socket.on('yard:admission_updated', onAdmissionChange)
  socket.on('yard.operation.completed', onChange)
  socket.on('dispatcher.status.updated', onChange)
  socket.on('connect', onConnected)
  socket.on('disconnect', onDisconnected)
  socket.on('connect_error', onDisconnected)
  return () => { socket.removeAllListeners(); socket.disconnect() }
}

export function connectYardMonitor(onChange, onConnected) {
  let token
  try { token = JSON.parse(localStorage.getItem('user') || sessionStorage.getItem('user') || '{}').token } catch { return () => {} }
  if (!token) return () => {}
  const socket = io(
    import.meta.env.VITE_NODE_REALTIME_URL || import.meta.env.VITE_REALTIME_URL || 'http://localhost:4000',
    { auth: { token }, transports: ['websocket', 'polling'], reconnection: true }
  )
  socket.on('connect', onConnected)
  socket.on('dispatcher.status.updated', onChange)
  socket.on('yard.operation.completed', onChange)
  return () => { socket.removeAllListeners(); socket.disconnect() }
}
