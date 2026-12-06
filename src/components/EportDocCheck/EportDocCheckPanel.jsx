import { useEffect, useMemo, useRef, useState } from 'react'
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Clock,
  FileCheck2,
  Loader2,
  Lock,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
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

const STATUS_BADGE = {
  DRAFT: { label: 'Bản nháp', cls: 'bg-slate-100 text-slate-700 border-slate-200' },
  DOC_CHECKING: { label: 'AI đang kiểm tra...', cls: 'bg-sky-50 text-sky-700 border-sky-200' },
  DOC_VALID: { label: 'Chứng từ hợp lệ — Mở thanh toán', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  DOC_INVALID: { label: 'Có lỗi cần khắc phục — Khóa thanh toán', cls: 'bg-rose-50 text-rose-700 border-rose-200' },
  PENDING_REVIEW: { label: 'Đang xác minh bởi cảng', cls: 'bg-amber-50 text-amber-800 border-amber-200' },
  REJECTED_FRAUD: { label: 'Hồ sơ bị từ chối / khóa', cls: 'bg-red-100 text-red-800 border-red-300' },
  EXPIRED: { label: 'Hết hạn bổ sung (48h)', cls: 'bg-slate-200 text-slate-700 border-slate-300' },
}

export default function EportDocCheckPanel({
  draftId,
  flow = 'IMPORT',
  containers = [],
  source = {},
  isDangerousGoods = false,
  onDocStatusChange,
}) {
  const serviceType = flow === 'EXPORT' ? 'DROPOFF_EXPORT_FULL' : 'PICKUP_IMPORT_FULL'
  const [requirements, setRequirements] = useState([])
  const [order, setOrder] = useState(null)
  const [checkData, setCheckData] = useState(null)
  const [loading, setLoading] = useState(false)
  const [uploadingType, setUploadingType] = useState(null)
  const [submitting, setSubmitting] = useState(false)
  const [errorMsg, setErrorMsg] = useState('')
  const fileRefs = useRef({})

  const containerNos = useMemo(
    () =>
      (containers || [])
        .map((c) => String(c.containerNumber || c.containerNo || '').trim().toUpperCase())
        .filter(Boolean),
    [containers]
  )

  const hasDG = useMemo(() => {
    if (isDangerousGoods) return true
    return (containers || []).some((c) => Boolean(c.isDangerous || c.isDg || String(c.cargoType || '').toLowerCase().includes('danger')))
  }, [containers, isDangerousGoods])

  const loadOrderAndRequirements = async () => {
    setLoading(true)
    setErrorMsg('')
    try {
      const reqs = await eportDocCheckService.getRequiredDocuments(serviceType, { dg: hasDG })
      setRequirements(Array.isArray(reqs) ? reqs : [])

      const ord = await eportDocCheckService.createOrGetOrder({
        externalOrderId: draftId || undefined,
        serviceType,
        containerNos,
        shippingLineCode: source?.shippingLineCode || source?.carrierCode || undefined,
        isoType: containers?.[0]?.typeCode || containers?.[0]?.isoCode || undefined,
        isDangerousGoods: hasDG,
        consigneeName: source?.consigneeName || undefined,
      })
      setOrder(ord)

      if (ord?.id) {
        const latest = await eportDocCheckService.getDocumentCheck(ord.id)
        setCheckData(latest)
        onDocStatusChange?.(latest?.order?.status || ord.status, Boolean(latest?.order?.canProceedToPayment))
      }
    } catch (err) {
      setErrorMsg(err?.response?.data?.message || err?.message || 'Không tải được cấu hình AI kiểm tra chứng từ.')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadOrderAndRequirements()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [serviceType, draftId, hasDG])

  // Lắng nghe realtime khi AI kiểm tra xong hoặc nhân viên duyệt
  useEffect(() => {
    if (!order?.id) return
    const socket = io(getRealtimeUrl(), { transports: ['websocket', 'polling'] })
    const handleRefresh = (evt) => {
      if (evt?.orderId === order.id) {
        eportDocCheckService.getDocumentCheck(order.id).then((latest) => {
          setCheckData(latest)
          onDocStatusChange?.(latest?.order?.status, Boolean(latest?.order?.canProceedToPayment))
        }).catch(() => {})
      }
    }
    socket.on('doc.check_completed', handleRefresh)
    socket.on('doc.order_status_changed', handleRefresh)
    return () => {
      socket.off('doc.check_completed', handleRefresh)
      socket.off('doc.order_status_changed', handleRefresh)
      socket.disconnect()
    }
  }, [order?.id, onDocStatusChange])

  const currentDocsByType = useMemo(() => {
    const map = {}
    for (const d of checkData?.documents || []) {
      if (d.isCurrent && !map[d.documentType]) {
        map[d.documentType] = d
      }
    }
    return map
  }, [checkData])

  const errorsByDocType = useMemo(() => {
    const map = {}
    for (const e of checkData?.errors || []) {
      const key = e.documentType || 'GENERAL'
      if (!map[key]) map[key] = []
      map[key].push(e)
    }
    return map
  }, [checkData])

  const handleFileSelected = async (docType, file) => {
    if (!file || !order?.id) return
    setUploadingType(docType)
    setErrorMsg('')
    try {
      await eportDocCheckService.uploadDocument(order.id, { documentType: docType, file })
      const latest = await eportDocCheckService.getDocumentCheck(order.id)
      setCheckData(latest)
    } catch (err) {
      setErrorMsg(err?.response?.data?.message || err?.message || 'Tải tệp chứng từ thất bại.')
    } finally {
      setUploadingType(null)
    }
  }

  const handleRemoveDoc = async (docId) => {
    if (!order?.id) return
    setErrorMsg('')
    try {
      await eportDocCheckService.removeDocument(order.id, docId)
      const latest = await eportDocCheckService.getDocumentCheck(order.id)
      setCheckData(latest)
    } catch (err) {
      setErrorMsg(err?.response?.data?.message || err?.message || 'Không thể gỡ chứng từ.')
    }
  }

  const handleSubmitCheck = async () => {
    if (!order?.id) return
    setSubmitting(true)
    setErrorMsg('')
    try {
      await eportDocCheckService.submitDocuments(order.id, { sync: true })
      const latest = await eportDocCheckService.getDocumentCheck(order.id)
      setCheckData(latest)
      onDocStatusChange?.(latest?.order?.status, Boolean(latest?.order?.canProceedToPayment))
    } catch (err) {
      setErrorMsg(err?.response?.data?.message || err?.message || 'Gửi AI kiểm tra thất bại.')
    } finally {
      setSubmitting(false)
    }
  }

  const handleRecheck = async () => {
    if (!order?.id) return
    setSubmitting(true)
    setErrorMsg('')
    try {
      await eportDocCheckService.recheckOrder(order.id)
      const latest = await eportDocCheckService.getDocumentCheck(order.id)
      setCheckData(latest)
      onDocStatusChange?.(latest?.order?.status, Boolean(latest?.order?.canProceedToPayment))
    } catch (err) {
      setErrorMsg(err?.response?.data?.message || err?.message || 'Không thể kiểm tra lại lúc này.')
    } finally {
      setSubmitting(false)
    }
  }

  const status = checkData?.order?.status || order?.status || 'DRAFT'
  const badge = STATUS_BADGE[status] || STATUS_BADGE.DRAFT
  const canPay = Boolean(checkData?.order?.canProceedToPayment)

  return (
    <div className="mt-5 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-sky-50 text-sky-600 flex items-center justify-center border border-sky-100">
            <Sparkles size={18} />
          </div>
          <div>
            <h4 className="text-sm font-bold text-slate-900">
              AI Kiểm Tra Bộ Chứng Từ ePort ({flow === 'EXPORT' ? 'Chiều Xuất — Hạ hàng' : 'Chiều Nhập — Lấy hàng'})
            </h4>
            <p className="text-xs text-slate-500">
              Kiểm tra 6 lớp nội bộ: chất lượng file → đúng loại → đủ trường → tra cứu bản gốc → hiệu lực → khớp chéo đơn.
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <span className={`px-2.5 py-1 rounded-full text-xs font-semibold border ${badge.cls}`}>
            {badge.label}
          </span>
          {status === 'DOC_INVALID' && (
            <button
              type="button"
              onClick={handleRecheck}
              disabled={submitting}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-slate-100 hover:bg-slate-200 text-slate-700 cursor-pointer"
            >
              <RefreshCw size={13} className={submitting ? 'animate-spin' : ''} />
              Kiểm tra lại
            </button>
          )}
          <button
            type="button"
            onClick={handleSubmitCheck}
            disabled={submitting || loading || !order?.id}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-bold bg-sky-600 hover:bg-sky-700 text-white disabled:opacity-50 cursor-pointer"
          >
            {submitting ? <Loader2 size={14} className="animate-spin" /> : <ShieldCheck size={14} />}
            Gửi AI kiểm tra
          </button>
        </div>
      </div>

      {errorMsg && (
        <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs flex items-center gap-2">
          <AlertCircle size={15} />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Thông báo trung lập cho mức D (nghi giả mạo) — ẩn hoàn toàn chi tiết với khách */}
      {checkData?.customerNotice && (
        <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs flex items-center gap-2.5">
          <Clock size={16} className="text-amber-600 shrink-0" />
          <span className="font-medium">{checkData.customerNotice}</span>
        </div>
      )}

      {/* Danh sách ô upload theo cấu hình ServiceDocRequirement */}
      {loading ? (
        <div className="py-6 flex items-center justify-center gap-2 text-xs text-slate-500">
          <Loader2 size={16} className="animate-spin" /> Đang tải danh sách chứng từ yêu cầu...
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {requirements.map((req) => {
            const uploaded = currentDocsByType[req.documentType]
            const docErrors = errorsByDocType[req.documentType] || []
            const hasErr = docErrors.length > 0
            const isUploading = uploadingType === req.documentType

            return (
              <div
                key={req.documentType}
                className={`rounded-xl border p-3.5 transition-all ${
                  hasErr
                    ? 'border-rose-300 bg-rose-50/40'
                    : uploaded
                      ? 'border-emerald-200 bg-emerald-50/30'
                      : 'border-slate-200 bg-slate-50/50'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="text-xs font-bold text-slate-900">{req.displayName}</span>
                      <span
                        className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                          req.required
                            ? 'bg-rose-100 text-rose-700'
                            : 'bg-slate-200 text-slate-600'
                        }`}
                      >
                        {req.required ? 'BẮT BUỘC' : 'CÓ ĐIỀU KIỆN'}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-500 mt-0.5">{req.description}</p>
                    {req.sampleHint && (
                      <p className="text-[10px] text-slate-400 italic mt-0.5">{req.sampleHint}</p>
                    )}
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    <input
                      ref={(el) => { fileRefs.current[req.documentType] = el }}
                      type="file"
                      accept=".pdf,.jpg,.jpeg,.png"
                      className="hidden"
                      onChange={(e) => {
                        const f = e.target.files?.[0]
                        if (f) handleFileSelected(req.documentType, f)
                        e.target.value = ''
                      }}
                    />
                    <button
                      type="button"
                      disabled={isUploading}
                      onClick={() => fileRefs.current[req.documentType]?.click()}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold bg-white border border-slate-300 hover:bg-slate-50 text-slate-700 cursor-pointer"
                    >
                      {isUploading ? <Loader2 size={12} className="animate-spin" /> : <Upload size={12} />}
                      {uploaded ? 'Tải lại' : 'Tải lên'}
                    </button>
                    {uploaded && (status === 'DRAFT' || status === 'DOC_INVALID') && (
                      <button
                        type="button"
                        onClick={() => handleRemoveDoc(uploaded.id)}
                        className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                        title="Gỡ tệp hiện tại"
                      >
                        <Trash2 size={13} />
                      </button>
                    )}
                  </div>
                </div>

                {uploaded && (
                  <div className="mt-2 flex items-center justify-between text-[11px] bg-white rounded-lg px-2.5 py-1.5 border border-slate-200">
                    <span className="truncate font-medium text-slate-700 flex items-center gap-1.5">
                      <FileCheck2 size={13} className="text-emerald-600 shrink-0" />
                      {uploaded.fileName}
                    </span>
                    <span className="text-[10px] text-slate-400 shrink-0 ml-2">
                      {(uploaded.fileSizeBytes / 1024).toFixed(0)} KB
                    </span>
                  </div>
                )}

                {/* Chi tiết lỗi của chứng từ này */}
                {hasErr && (
                  <div className="mt-2 space-y-1.5">
                    {docErrors.map((errItem, idx) => (
                      <div key={idx} className="p-2 rounded-lg bg-white border border-rose-200 text-[11px] space-y-0.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono font-bold text-rose-700">{errItem.code}</span>
                          {errItem.responsibleParty && (
                            <span className="text-[10px] text-slate-500">Bên xử lý: {errItem.responsibleParty}</span>
                          )}
                        </div>
                        <p className="text-slate-800">{errItem.message}</p>
                        {(errItem.actualValue || errItem.expectedValue) && (
                          <p className="text-[10px] text-slate-500 font-mono">
                            Đọc được: {errItem.actualValue || '—'} · Mong đợi: {errItem.expectedValue || '—'}
                          </p>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )
          })}
        </div>
      )}

      {/* Lỗi chung toàn đơn (ví dụ DOC-15 sai check digit container) */}
      {(errorsByDocType.GENERAL || []).length > 0 && (
        <div className="space-y-1.5">
          {errorsByDocType.GENERAL.map((e, i) => (
            <div key={i} className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800 flex items-start gap-2">
              <AlertTriangle size={14} className="shrink-0 mt-0.5" />
              <div>
                <span className="font-mono font-bold mr-1.5">{e.code}</span>
                <span>{e.message}</span>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Trạng thái mở / khóa bước thanh toán */}
      <div
        className={`p-3 rounded-xl border text-xs flex items-center justify-between gap-2 ${
          canPay
            ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
            : 'bg-slate-50 border-slate-200 text-slate-600'
        }`}
      >
        <div className="flex items-center gap-2">
          {canPay ? <CheckCircle2 size={16} className="text-emerald-600" /> : <Lock size={15} className="text-slate-500" />}
          <span>
            {canPay
              ? 'Bộ chứng từ đã đạt chuẩn DOC_VALID. Bạn có thể chuyển sang bước xác nhận & thanh toán.'
              : 'Bước thanh toán / xác nhận đang được khóa cho đến khi bộ chứng từ đạt trạng thái hợp lệ (DOC_VALID).'}
          </span>
        </div>
        {checkData?.checkRun?.durationMs != null && (
          <span className="text-[10px] text-slate-400 font-mono shrink-0">
            AI kiểm tra: {(checkData.checkRun.durationMs / 1000).toFixed(2)}s
          </span>
        )}
      </div>
    </div>
  )
}
