import { useEffect, useState } from 'react'
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Eye,
  FileText,
  Loader2,
  RefreshCw,
  ShieldAlert,
  UserCheck,
  XCircle,
} from 'lucide-react'
import { io } from 'socket.io-client'
import { eportDocCheckService } from '../../services/eportDocCheckService'

const getRealtimeUrl = () => {
  if (import.meta.env.VITE_REALTIME_URL) return import.meta.env.VITE_REALTIME_URL
  if (import.meta.env.VITE_API_URL && import.meta.env.VITE_API_URL.startsWith('http')) {
    return import.meta.env.VITE_API_URL.replace(/\/api\/?$/, '')
  }
  return 'http://localhost:3001'
}

const SERVICE_LABEL = {
  PICKUP_IMPORT_FULL: 'Chiều Nhập (Lấy hàng)',
  DROPOFF_EXPORT_FULL: 'Chiều Xuất (Hạ hàng)',
}

const STATUS_STYLE = {
  PENDING_REVIEW: 'bg-amber-50 text-amber-800 border-amber-200',
  DOC_VALID: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  DOC_INVALID: 'bg-rose-50 text-rose-700 border-rose-200',
  REJECTED_FRAUD: 'bg-red-100 text-red-800 border-red-300',
}

export default function StaffDocReviewQueuePanel() {
  const [queue, setQueue] = useState([])
  const [loading, setLoading] = useState(false)
  const [filterService, setFilterService] = useState('')
  const [filterFraud, setFilterFraud] = useState(false)
  const [filterStatus, setFilterStatus] = useState('')
  const [selectedId, setSelectedId] = useState(null)
  const [detail, setDetail] = useState(null)
  const [loadingDetail, setLoadingDetail] = useState(false)
  const [note, setNote] = useState('')
  const [actionBusy, setActionBusy] = useState(false)
  const [feedback, setFeedback] = useState({ type: '', text: '' })

  const loadQueue = async () => {
    setLoading(true)
    try {
      const data = await eportDocCheckService.listReviewQueue({
        status: filterStatus || undefined,
        serviceType: filterService || undefined,
        fraud: filterFraud ? 'true' : undefined,
      })
      setQueue(Array.isArray(data) ? data : [])
    } catch (err) {
      setFeedback({ type: 'error', text: err?.response?.data?.message || 'Không tải được hàng đợi duyệt chứng từ.' })
    } finally {
      setLoading(false)
    }
  }

  const loadDetail = async (orderId) => {
    if (!orderId) return
    setLoadingDetail(true)
    try {
      const d = await eportDocCheckService.getDocumentCheck(orderId)
      setDetail(d)
    } catch (err) {
      setFeedback({ type: 'error', text: err?.response?.data?.message || 'Không tải được chi tiết hồ sơ.' })
    } finally {
      setLoadingDetail(false)
    }
  }

  useEffect(() => {
    loadQueue()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filterService, filterFraud, filterStatus])

  useEffect(() => {
    const socket = io(getRealtimeUrl(), { transports: ['websocket', 'polling'] })
    const refresh = () => {
      loadQueue()
      if (selectedId) loadDetail(selectedId)
    }
    socket.on('doc.check_completed', refresh)
    socket.on('doc.order_status_changed', refresh)
    socket.on('doc.fraud_suspected', refresh)
    socket.on('doc.review_claimed', refresh)
    return () => {
      socket.off('doc.check_completed', refresh)
      socket.off('doc.order_status_changed', refresh)
      socket.off('doc.fraud_suspected', refresh)
      socket.off('doc.review_claimed', refresh)
      socket.disconnect()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedId])

  const handleSelect = async (item) => {
    setSelectedId(item.id)
    setNote('')
    setFeedback({ type: '', text: '' })
    await loadDetail(item.id)
  }

  const handleClaim = async (orderId) => {
    setActionBusy(true)
    setFeedback({ type: '', text: '' })
    try {
      await eportDocCheckService.claimOrder(orderId)
      setFeedback({ type: 'success', text: 'Đã nhận xử lý hồ sơ (hiệu lực 5 phút).' })
      await loadQueue()
      await loadDetail(orderId)
    } catch (err) {
      setFeedback({ type: 'error', text: err?.response?.data?.message || 'Không thể nhận xử lý đơn này.' })
    } finally {
      setActionBusy(false)
    }
  }

  const handleDecision = async (decision) => {
    if (!detail?.order) return
    setActionBusy(true)
    setFeedback({ type: '', text: '' })
    try {
      await eportDocCheckService.submitDecision(detail.order.id, {
        decision,
        version: detail.order.version,
        note,
      })
      setFeedback({ type: 'success', text: `Đã ghi nhận quyết định ${decision} thành công.` })
      setNote('')
      await loadQueue()
      await loadDetail(detail.order.id)
    } catch (err) {
      const msg = err?.response?.data?.message || 'Thao tác duyệt thất bại.'
      setFeedback({ type: 'error', text: msg })
      // Nếu xung đột optimistic lock (409) → tự tải lại dữ liệu mới nhất
      if (err?.response?.status === 409) {
        await loadQueue()
        await loadDetail(detail.order.id)
      }
    } finally {
      setActionBusy(false)
    }
  }

  return (
    <div className="mt-6 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
        <div>
          <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
            <FileText size={17} className="text-sky-600" />
            Hàng Đợi Duyệt Chứng Từ AI ePort (Chiều Nhập & Chiều Xuất)
          </h3>
          <p className="text-xs text-slate-500">
            Ưu tiên đơn nghi giả mạo (Mức D) và đơn có thời gian dự kiến thực hiện gần nhất. Hỗ trợ Claim & Optimistic Locking.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={filterService}
            onChange={(e) => setFilterService(e.target.value)}
            className="text-xs border border-slate-200 rounded-lg px-2.5 py-1.5 bg-white"
          >
            <option value="">Tất cả luồng (Nhập & Xuất)</option>
            <option value="PICKUP_IMPORT_FULL">Chiều Nhập (Lấy hàng)</option>
            <option value="DROPOFF_EXPORT_FULL">Chiều Xuất (Hạ hàng)</option>
          </select>
          <select
            value={filterStatus}
            onChange={(e) => setFilterStatus(e.target.value)}
            className="text-xs border border-slate-200 rounded-lg px-2.5 py-1.5 bg-white"
          >
            <option value="">Mọi trạng thái</option>
            <option value="PENDING_REVIEW">Chờ duyệt (PENDING_REVIEW)</option>
            <option value="DOC_INVALID">Chứng từ lỗi (DOC_INVALID)</option>
            <option value="DOC_VALID">Hợp lệ (DOC_VALID)</option>
            <option value="REJECTED_FRAUD">Khóa giả mạo (REJECTED_FRAUD)</option>
          </select>
          <label className="inline-flex items-center gap-1.5 text-xs text-rose-700 font-semibold px-2.5 py-1.5 rounded-lg border border-rose-200 bg-rose-50 cursor-pointer">
            <input
              type="checkbox"
              checked={filterFraud}
              onChange={(e) => setFilterFraud(e.target.checked)}
            />
            Chỉ nghi giả mạo (Mức D)
          </label>
          <button
            type="button"
            onClick={loadQueue}
            className="inline-flex items-center gap-1 text-xs px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 cursor-pointer"
          >
            <RefreshCw size={13} className={loading ? 'animate-spin' : ''} /> Làm mới
          </button>
        </div>
      </div>

      {feedback.text && (
        <div
          className={`p-3 rounded-xl text-xs border ${
            feedback.type === 'error'
              ? 'bg-rose-50 border-rose-200 text-rose-700'
              : 'bg-emerald-50 border-emerald-200 text-emerald-700'
          }`}
        >
          {feedback.text}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Danh sách hàng đợi */}
        <div className="lg:col-span-5 space-y-2 max-h-[480px] overflow-y-auto pr-1">
          {loading ? (
            <div className="py-8 flex items-center justify-center gap-2 text-xs text-slate-500">
              <Loader2 size={15} className="animate-spin" /> Đang tải hàng đợi...
            </div>
          ) : queue.length === 0 ? (
            <div className="py-8 text-center text-xs text-slate-400 border border-dashed border-slate-200 rounded-xl">
              Chưa có hồ sơ chứng từ nào trong hàng đợi.
            </div>
          ) : (
            queue.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => handleSelect(item)}
                className={`w-full text-left p-3 rounded-xl border transition-all cursor-pointer ${
                  selectedId === item.id
                    ? 'border-sky-400 bg-sky-50/40 ring-1 ring-sky-200'
                    : 'border-slate-200 hover:border-slate-300 bg-white'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-xs font-bold text-slate-900">{item.orderCode}</span>
                  <div className="flex items-center gap-1">
                    {item.fraudSuspected && (
                      <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-red-100 text-red-700 border border-red-200 inline-flex items-center gap-0.5">
                        <ShieldAlert size={11} /> Nghi giả mạo
                      </span>
                    )}
                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border ${STATUS_STYLE[item.status] || 'bg-slate-100 text-slate-600 border-slate-200'}`}>
                      {item.status}
                    </span>
                  </div>
                </div>
                <div className="mt-1 text-[11px] text-slate-600 flex items-center justify-between">
                  <span>{SERVICE_LABEL[item.serviceType] || item.serviceType}</span>
                  <span className="font-mono">{(item.containerNos || []).join(', ') || '—'}</span>
                </div>
                <div className="mt-1.5 flex items-center justify-between text-[10px] text-slate-400">
                  <span className="flex items-center gap-1">
                    <Clock size={11} />
                    {new Date(item.createdAt).toLocaleString('vi-VN')}
                  </span>
                  {item.claimedByName ? (
                    <span className="text-sky-700 font-semibold flex items-center gap-1">
                      <UserCheck size={11} /> Đang xử lý: {item.claimedByName}
                    </span>
                  ) : (
                    <span>{item.docCount} tệp · {item.errorCount} lỗi</span>
                  )}
                </div>
              </button>
            ))
          )}
        </div>

        {/* Chi tiết hồ sơ & quyết định */}
        <div className="lg:col-span-7 rounded-xl border border-slate-200 bg-slate-50/50 p-4">
          {!selectedId ? (
            <div className="py-12 text-center text-xs text-slate-400">
              Chọn một hồ sơ bên trái để xem chi tiết trường OCR, lỗi phát hiện và ra quyết định duyệt.
            </div>
          ) : loadingDetail ? (
            <div className="py-12 flex items-center justify-center gap-2 text-xs text-slate-500">
              <Loader2 size={16} className="animate-spin" /> Đang tải chi tiết hồ sơ...
            </div>
          ) : detail?.order ? (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-sm font-bold text-slate-900">{detail.order.orderCode}</span>
                    <span className="text-[11px] text-slate-500">v{detail.order.version}</span>
                  </div>
                  <p className="text-xs text-slate-600">
                    Khách hàng: <strong>{detail.order.customerName}</strong> · Cont:{' '}
                    <span className="font-mono">{(detail.order.containerNos || []).join(', ') || '—'}</span>
                  </p>
                </div>
                <button
                  type="button"
                  disabled={actionBusy}
                  onClick={() => handleClaim(detail.order.id)}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-semibold bg-white border border-slate-300 hover:bg-slate-100 text-slate-700 cursor-pointer"
                >
                  <UserCheck size={13} /> Nhận xử lý (Claim)
                </button>
              </div>

              {/* Danh sách lỗi AI phát hiện (đầy đủ cả mức D cho nhân viên) */}
              <div className="space-y-1.5">
                <h5 className="text-xs font-bold text-slate-800 uppercase tracking-wide">
                  Kết quả kiểm tra 6 lớp ({(detail.errors || []).length} lỗi)
                </h5>
                {(detail.errors || []).length === 0 ? (
                  <div className="p-2.5 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-700 flex items-center gap-2">
                    <CheckCircle2 size={14} /> Không phát hiện lỗi trên bộ chứng từ.
                  </div>
                ) : (
                  detail.errors.map((e, idx) => (
                    <div key={idx} className="p-2.5 rounded-lg bg-white border border-slate-200 text-xs space-y-0.5">
                      <div className="flex items-center justify-between">
                        <span className="font-mono font-bold text-rose-700">
                          {e.code} ({e.level})
                        </span>
                        <span className="text-[10px] text-slate-500">Lớp {e.layer}</span>
                      </div>
                      <p className="text-slate-800">{e.messageForStaff || e.messageForCustomer}</p>
                      {(e.actualValue || e.expectedValue) && (
                        <p className="text-[10px] text-slate-500 font-mono">
                          OCR: {e.actualValue || '—'} | Bản gốc/Form: {e.expectedValue || '—'}
                        </p>
                      )}
                    </div>
                  ))
                )}
              </div>

              {/* Bảng trường OCR từng chứng từ */}
              <div className="space-y-2">
                <h5 className="text-xs font-bold text-slate-800 uppercase tracking-wide">
                  Chứng từ đã nộp & trường OCR trích xuất
                </h5>
                {(detail.documents || []).filter((d) => d.isCurrent).map((doc) => (
                  <div key={doc.id} className="p-3 rounded-lg bg-white border border-slate-200 space-y-2">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-bold text-slate-800 flex items-center gap-1.5">
                        <Eye size={13} className="text-sky-600" />
                        {doc.documentType} — {doc.fileName}
                      </span>
                      <span className="text-[10px] font-mono text-slate-500">
                        AI phân loại: {doc.extraction?.detectedType || '—'} (
                        {doc.extraction?.typeConfidence ? `${(doc.extraction.typeConfidence * 100).toFixed(0)}%` : '—'})
                      </span>
                    </div>
                    {doc.extraction?.fields && Object.keys(doc.extraction.fields).length > 0 && (
                      <div className="grid grid-cols-2 gap-1.5 text-[11px]">
                        {Object.entries(doc.extraction.fields).map(([k, v]) => {
                          const conf = typeof v?.confidence === 'number' ? v.confidence : 1
                          const lowConf = conf < 0.9
                          return (
                            <div
                              key={k}
                              className={`px-2 py-1 rounded border ${
                                lowConf ? 'bg-amber-50 border-amber-300' : 'bg-slate-50 border-slate-200'
                              }`}
                            >
                              <span className="text-slate-500">{k}: </span>
                              <span className="font-mono font-semibold text-slate-900">{String(v?.value ?? v ?? '—')}</span>
                              <span className={`ml-1 text-[10px] ${lowConf ? 'text-amber-700 font-bold' : 'text-slate-400'}`}>
                                ({(conf * 100).toFixed(0)}%)
                              </span>
                            </div>
                          )
                        })}
                      </div>
                    )}
                  </div>
                ))}
              </div>

              {/* Khu vực ra quyết định duyệt */}
              <div className="pt-2 border-t border-slate-200 space-y-2.5">
                <textarea
                  rows={2}
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="Nhập ghi chú duyệt (bắt buộc khi duyệt ngoại lệ, từ chối hoặc xử lý nghi giả mạo)..."
                  className="w-full rounded-xl border border-slate-300 bg-white p-2.5 text-xs focus:outline-none focus:ring-2 focus:ring-sky-400"
                />
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={actionBusy}
                    onClick={() => handleDecision('APPROVED')}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white cursor-pointer disabled:opacity-50"
                  >
                    <CheckCircle2 size={14} /> Duyệt hợp lệ
                  </button>
                  <button
                    type="button"
                    disabled={actionBusy}
                    onClick={() => handleDecision('REJECTED')}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-bold bg-rose-600 hover:bg-rose-700 text-white cursor-pointer disabled:opacity-50"
                  >
                    <XCircle size={14} /> Từ chối (Yêu cầu sửa)
                  </button>
                  {detail.order.fraudSuspected && (
                    <>
                      <button
                        type="button"
                        disabled={actionBusy}
                        onClick={() => handleDecision('FRAUD_CLEARED')}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-bold bg-sky-600 hover:bg-sky-700 text-white cursor-pointer disabled:opacity-50"
                      >
                        Gỡ nghi ngờ (Retrain)
                      </button>
                      <button
                        type="button"
                        disabled={actionBusy}
                        onClick={() => handleDecision('FRAUD_CONFIRMED')}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-bold bg-red-700 hover:bg-red-800 text-white cursor-pointer disabled:opacity-50"
                      >
                        <AlertTriangle size={14} /> Xác nhận giả mạo (Khóa đơn)
                      </button>
                    </>
                  )}
                </div>
              </div>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  )
}
