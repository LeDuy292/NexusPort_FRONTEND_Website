import React, { useEffect, useState, useCallback } from 'react'
import { useSearchParams } from 'react-router-dom'
import { cargoNotificationService } from '../../services/cargoNotificationService'
import ElectronicEirReceiptModal from '../../components/Yard/ElectronicEirReceiptModal'

const fmtDateTime = (v) => (v ? new Date(v).toLocaleString('vi-VN') : '—')

export default function CarrierEirPage() {
  const [searchParams, setSearchParams] = useSearchParams()
  const [items, setItems] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [search, setSearch] = useState('')
  const [activityFilter, setActivityFilter] = useState('all') // 'all' | 'out' | 'in'
  const [selectedEir, setSelectedEir] = useState(null)

  const loadDocuments = useCallback(async (q = '') => {
    setLoading(true)
    setError('')
    try {
      const res = await cargoNotificationService.getDocuments({
        type: 'EIR',
        search: q,
        limit: 50,
      })
      const list = Array.isArray(res?.data) ? res.data : Array.isArray(res) ? res : []
      setItems(list)
    } catch (err) {
      setError(err?.response?.data?.message || err?.message || 'Không tải được danh sách phiếu e-EIR.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    loadDocuments('')
  }, [loadDocuments])

  // Tự mở modal khi người dùng bấm từ chuông thông báo (?eir=...)
  useEffect(() => {
    const eirParam = searchParams.get('eir')
    if (!eirParam) return

    const found = items.find(
      (x) =>
        String(x.referenceNo || x.documentNumber || '').toUpperCase() ===
        String(eirParam).trim().toUpperCase(),
    )
    if (found) {
      setSelectedEir(found)
      return
    }
    if (!loading) {
      cargoNotificationService
        .getDocumentDetail('EIR', eirParam)
        .then((detail) => {
          if (detail && !detail.notFound && !detail.error) {
            setSelectedEir(detail)
          }
        })
        .catch(() => {})
    }
  }, [searchParams, items, loading])

  const handleCloseModal = () => {
    setSelectedEir(null)
    if (searchParams.get('eir')) {
      const next = new URLSearchParams(searchParams)
      next.delete('eir')
      setSearchParams(next, { replace: true })
    }
  }

  const filtered = items.filter((item) => {
    if (activityFilter !== 'all') {
      const act = String(item.activity || '').toLowerCase()
      const isOut = act === 'out' || act === 'gate_out'
      if (activityFilter === 'out' && !isOut) return false
      if (activityFilter === 'in' && isOut) return false
    }
    if (!search.trim()) return true
    const q = search.trim().toLowerCase()
    return [
      item.referenceNo,
      item.documentNumber,
      item.containerNo,
      item.containerId,
      item.blBookingNo,
      item.relatedNumber,
      item.truckPlate,
      item.driverName,
    ]
      .filter(Boolean)
      .some((v) => String(v).toLowerCase().includes(q))
  })

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 bg-white border border-chalk rounded-2xl p-5">
        <div>
          <div className="flex items-center gap-2">
            <span className="material-symbols-outlined text-signal-orange text-2xl">receipt_long</span>
            <h1 className="text-xl font-black text-carbon tracking-tight">
              Phiếu Giao Nhận Container Điện Tử (e-EIR)
            </h1>
          </div>
          <p className="text-xs text-slate mt-1">
            Tra cứu, xem bản chuẩn A4 có mã QR và in / tải PDF toàn bộ phiếu e-EIR cảng đã phát hành cho doanh nghiệp của bạn.
          </p>
        </div>

        <button
          type="button"
          onClick={() => loadDocuments(search)}
          disabled={loading}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-carbon text-white text-xs font-bold hover:bg-slate-800 transition cursor-pointer disabled:opacity-50 self-start sm:self-auto"
        >
          <span className={`material-symbols-outlined text-sm ${loading ? 'animate-spin' : ''}`}>refresh</span>
          <span>Làm mới</span>
        </button>
      </div>

      {/* Filter bar */}
      <div className="bg-white border border-chalk rounded-2xl p-4 flex flex-col md:flex-row gap-3 md:items-center md:justify-between">
        <div className="relative flex-1 max-w-md">
          <span className="material-symbols-outlined text-slate text-base absolute left-3 top-1/2 -translate-y-1/2">
            search
          </span>
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Tìm theo số phiếu e-EIR, số container, booking, biển số xe..."
            className="w-full pl-9 pr-3 py-2 text-xs rounded-xl border border-chalk bg-fog/50 focus:bg-white focus:outline-none focus:border-signal-orange"
          />
        </div>

        <div className="flex items-center gap-1.5 text-xs font-bold">
          {[
            { id: 'all', label: `Tất cả (${items.length})` },
            { id: 'out', label: 'Cổng ra (Gate-Out)' },
            { id: 'in', label: 'Cổng vào (Gate-In)' },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActivityFilter(tab.id)}
              className={`px-3 py-1.5 rounded-xl transition cursor-pointer ${
                activityFilter === tab.id
                  ? 'bg-signal-orange text-white shadow-xs'
                  : 'bg-fog text-slate hover:text-carbon'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Error */}
      {error && (
        <div className="p-4 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700 font-semibold">
          {error}
        </div>
      )}

      {/* List */}
      <div className="bg-white border border-chalk rounded-2xl overflow-hidden">
        {loading ? (
          <div className="p-10 text-center text-xs text-slate">Đang tải danh sách phiếu e-EIR...</div>
        ) : filtered.length === 0 ? (
          <div className="p-10 text-center space-y-2">
            <span className="material-symbols-outlined text-4xl text-slate-300">receipt_long</span>
            <p className="text-sm font-bold text-carbon">Chưa có phiếu e-EIR nào</p>
            <p className="text-xs text-slate">
              Khi nhân viên bãi phát hành phiếu e-EIR cho container của công ty bạn, phiếu sẽ tự động hiển thị tại đây.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-fog/70 border-b border-chalk text-[11px] uppercase tracking-wider text-slate font-extrabold">
                  <th className="py-3 px-4">Số phiếu e-EIR</th>
                  <th className="py-3 px-4">Container</th>
                  <th className="py-3 px-4">Booking / B/L</th>
                  <th className="py-3 px-4">Xe &amp; Tài xế</th>
                  <th className="py-3 px-4">Hướng</th>
                  <th className="py-3 px-4">Tình trạng vỏ</th>
                  <th className="py-3 px-4">Thời điểm phát hành</th>
                  <th className="py-3 px-4 text-right">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-chalk/70">
                {filtered.map((item) => {
                  const isOut = String(item.activity || '').toLowerCase() === 'out' || String(item.activity || '').toUpperCase() === 'GATE_OUT'
                  const refNo = item.referenceNo || item.documentNumber
                  return (
                    <tr key={item.id || refNo} className="hover:bg-fog/40 transition">
                      <td className="py-3 px-4 font-mono font-black text-signal-orange whitespace-nowrap">
                        {refNo}
                      </td>
                      <td className="py-3 px-4 font-mono font-bold text-carbon whitespace-nowrap">
                        {item.containerNo || item.containerId || '—'}
                        {item.yardSlot && (
                          <span className="block text-[10px] font-normal text-slate">Ô bãi: {item.yardSlot}</span>
                        )}
                      </td>
                      <td className="py-3 px-4 font-mono text-slate-700 whitespace-nowrap">
                        {item.blBookingNo || item.relatedNumber || '—'}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <span className="font-mono font-bold text-carbon">{item.truckPlate || '—'}</span>
                        {item.driverName && (
                          <span className="block text-[11px] text-slate">{item.driverName}</span>
                        )}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <span
                          className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-extrabold border ${
                            isOut
                              ? 'bg-orange-50 text-orange-700 border-orange-200'
                              : 'bg-blue-50 text-blue-700 border-blue-200'
                          }`}
                        >
                          {isOut ? 'Cổng ra (Gate-Out)' : 'Cổng vào (Gate-In)'}
                        </span>
                      </td>
                      <td className="py-3 px-4">
                        <span
                          className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold ${
                            item.hasDamage
                              ? 'bg-red-50 text-red-700 border border-red-200'
                              : 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                          }`}
                        >
                          {item.condition || (item.hasDamage ? 'Có hư hỏng' : 'Nguyên vẹn')}
                        </span>
                      </td>
                      <td className="py-3 px-4 font-mono text-slate-600 whitespace-nowrap">
                        {fmtDateTime(item.issuedAt || item.issueDate)}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => setSelectedEir(item)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-signal-orange text-white font-bold text-[11px] hover:bg-orange-600 transition cursor-pointer shadow-xs"
                        >
                          <span className="material-symbols-outlined text-sm">print</span>
                          <span>Xem &amp; Tải PDF</span>
                        </button>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Modal e-EIR chuẩn A4 có QR và nút In / Tải PDF */}
      <ElectronicEirReceiptModal
        isOpen={Boolean(selectedEir)}
        onClose={handleCloseModal}
        data={selectedEir}
      />
    </div>
  )
}
