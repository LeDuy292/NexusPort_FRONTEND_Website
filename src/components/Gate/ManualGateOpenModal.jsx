import React, { useState } from 'react'

const normalize = (value) => String(value || '').replace(/[^A-Za-z0-9]/g, '').toUpperCase()

// Xe được chọn ở cổng vào: lịch hẹn đã duyệt; ở cổng ra: xe đang ở trong cảng.
const STATUSES = { checkin: ['approved', 'ready'], checkout: ['checkedin'] }
const STATUS_LABEL = { approved: 'Đã duyệt', ready: 'Sẵn sàng vào', checkedin: 'Đang trong cảng' }
const statusKey = (booking) => String(booking.status || '').replace(/[^A-Za-z]/g, '').toLowerCase()
const time = (value) => (value
  ? new Date(value).toLocaleString('vi-VN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit' })
  : '—')

export default function ManualGateOpenModal({ direction, bookings, initialSearch = '', onClose, onConfirm }) {
  const [search, setSearch] = useState(initialSearch)
  const [selectedId, setSelectedId] = useState(null)
  const [reason, setReason] = useState('')
  const inbound = direction === 'checkin'

  const query = normalize(search)
  const candidates = bookings.filter((booking) => STATUSES[direction].includes(statusKey(booking))
    && booking.vehiclePlate
    && (!query || [booking.vehiclePlate, booking.bookingCode, booking.driverName, ...(booking.containerNumbers || [])]
      .some((value) => normalize(value).includes(query))))
  const selected = candidates.find((booking) => booking.id === selectedId)

  return (
    <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-sm z-50 flex items-center justify-center p-4">
      <div role="dialog" aria-modal="true" aria-label="Mở cổng thủ công"
        className="bg-white rounded-3xl p-6 max-w-2xl w-full max-h-[90vh] flex flex-col gap-4 shadow-2xl border border-slate-200">
        <div>
          <h3 className="text-lg font-bold text-slate-900">
            Mở cổng thủ công: xe {inbound ? 'VÀO' : 'RA'}
          </h3>
          <p className="text-xs text-slate-500">
            Chọn đúng xe {inbound ? 'đang vào cảng' : 'đang rời cảng'} và ghi lý do. Trạng thái lịch hẹn được cập nhật khi xe qua cổng.
          </p>
        </div>

        <input value={search} onChange={(event) => setSearch(event.target.value)}
          placeholder="Tìm theo biển số, mã đăng ký, tài xế hoặc container"
          className="w-full px-3.5 py-2.5 border border-slate-300 rounded-xl text-sm focus:outline-none focus:border-orange-500" />

        <div className="flex-1 min-h-32 overflow-y-auto border border-slate-200 rounded-xl divide-y divide-slate-100">
          {candidates.length === 0 && (
            <p className="p-4 text-sm text-slate-500 text-center">
              Không có xe nào {inbound ? 'đã duyệt chờ vào' : 'đang ở trong cảng'} khớp tìm kiếm.
            </p>
          )}
          {candidates.map((booking) => (
            <button key={booking.id} type="button" onClick={() => setSelectedId(booking.id)}
              aria-pressed={booking.id === selectedId}
              className={`w-full text-left px-4 py-3 cursor-pointer ${booking.id === selectedId ? 'bg-orange-50' : 'hover:bg-slate-50'}`}>
              <div className="flex justify-between gap-3">
                <span className="font-mono font-bold text-sm text-slate-900">{booking.vehiclePlate}</span>
                <span className="text-[11px] font-bold text-slate-600">{STATUS_LABEL[statusKey(booking)]}</span>
              </div>
              <div className="text-xs text-slate-600">
                {booking.bookingCode} · Tài xế: {booking.driverName || '—'} · Container: {booking.containerNumbers?.join(', ') || '—'}
              </div>
              <div className="text-[11px] text-slate-500">
                Giờ hẹn: {time(booking.appointmentStart)} đến {time(booking.appointmentEnd)}
              </div>
            </button>
          ))}
        </div>

        <textarea value={reason} onChange={(event) => setReason(event.target.value)} maxLength={500} rows={2}
          placeholder="Lý do mở thủ công (ví dụ: camera đọc biển số độ tin cậy thấp, trời mưa)"
          className="w-full px-3.5 py-2.5 border border-slate-300 rounded-xl text-sm focus:outline-none focus:border-orange-500" />

        <div className="flex gap-3">
          <button type="button" onClick={onClose}
            className="flex-1 h-11 border border-slate-300 text-slate-700 rounded-xl font-bold text-sm hover:bg-slate-100 cursor-pointer">
            Đóng
          </button>
          <button type="button" disabled={!selected || !reason.trim()}
            onClick={() => onConfirm(selected, reason.trim())}
            className="flex-1 h-11 bg-emerald-600 text-white rounded-xl font-bold text-sm hover:bg-emerald-700 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer">
            {selected ? `Xác nhận ${selected.vehiclePlate} ${inbound ? 'vào' : 'ra'} cổng` : 'Chọn xe để tiếp tục'}
          </button>
        </div>
      </div>
    </div>
  )
}
