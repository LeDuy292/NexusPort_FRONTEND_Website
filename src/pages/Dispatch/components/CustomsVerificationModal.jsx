import React, { useEffect, useMemo, useState } from 'react'
import {
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  FileSearch,
  FileText,
  Loader2,
  RotateCw,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  X,
  XCircle,
  ZoomIn,
  ZoomOut,
} from 'lucide-react'
import { serviceOrdersApi } from '../../../features/service-catalog/serviceOrdersApi'
import { resolveMediaUrl } from '../../../utils/mediaUtils'

const REJECT_PRESETS = [
  'Ảnh/PDF tờ khai bị mờ, không đọc được số tờ khai hoặc mã vạch',
  'Số container trên tờ khai Hải quan không khớp với đơn ePort',
  'Tờ khai chưa có trạng thái thông quan hoặc đang chờ kiểm hóa',
  'Sai chiều tờ khai (nhầm tờ khai Nhập khẩu 10... và Xuất khẩu 30...)',
  'Thiếu Danh sách container đủ điều kiện qua khu vực giám sát (Phiếu mã vạch)',
]

const CHANNEL_OPTIONS = [
  { value: '', label: 'Chưa xác định' },
  { value: 'GREEN', label: 'Luồng Xanh (Miễn kiểm)' },
  { value: 'YELLOW', label: 'Luồng Vàng (Kiểm tra hồ sơ)' },
  { value: 'RED', label: 'Luồng Đỏ (Kiểm hóa thực tế)' },
]

const CLEARANCE_OPTIONS = [
  { value: 'CLEARED', label: 'Đã thông quan' },
  { value: 'ELIGIBLE_SUPERVISION', label: 'Đủ ĐK qua khu vực giám sát' },
  { value: 'RELEASED', label: 'Giải phóng hàng' },
  { value: 'PENDING_INSPECTION', label: 'Chờ kiểm hóa' },
]

const VERDICT_META = {
  AI_PASSED: {
    label: 'AI Đánh giá: Đạt chuẩn',
    cls: 'bg-emerald-50 text-emerald-800 border-emerald-200',
    icon: CheckCircle2,
  },
  AI_WARNING: {
    label: 'AI Đánh giá: Cần kiểm tra kỹ',
    cls: 'bg-amber-50 text-amber-800 border-amber-200',
    icon: AlertTriangle,
  },
  AI_FAILED: {
    label: 'AI Đánh giá: Phát hiện sai lệch',
    cls: 'bg-rose-50 text-rose-800 border-rose-200',
    icon: XCircle,
  },
}

const CUSTOMS_STATUS_META = {
  CUSTOMS_APPROVED: {
    label: 'Đã xác nhận Hải quan hợp lệ',
    cls: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  },
  CUSTOMS_REJECTED: {
    label: 'Từ chối — Yêu cầu bổ sung HQ',
    cls: 'bg-rose-50 text-rose-700 border-rose-200',
  },
  PENDING_REVIEW: {
    label: 'Chờ Dispatcher xác nhận HQ',
    cls: 'bg-amber-50 text-amber-700 border-amber-200',
  },
}

function formatDateTime(val) {
  if (!val) return '—'
  const d = new Date(val)
  if (Number.isNaN(d.getTime())) return '—'
  return d.toLocaleString('vi-VN', { hour12: false })
}

export default function CustomsVerificationModal({
  isOpen,
  orderId,
  orderNumberHint,
  onClose,
  onUpdated,
}) {
  const [loading, setLoading] = useState(false)
  const [scanning, setScanning] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [reviewData, setReviewData] = useState(null)

  const [selectedDocIdx, setSelectedDocIdx] = useState(0)
  const [zoom, setZoom] = useState(1)
  const [rotation, setRotation] = useState(0)
  const [showRawText, setShowRawText] = useState(false)

  // Form xác nhận riêng của Dispatcher
  const [declarationNumber, setDeclarationNumber] = useState('')
  const [customsChannel, setCustomsChannel] = useState('')
  const [clearanceStatus, setClearanceStatus] = useState('CLEARED')
  const [taxCode, setTaxCode] = useState('')
  const [dispatcherNote, setDispatcherNote] = useState('')

  // Form từ chối / yêu cầu bổ sung
  const [showRejectBox, setShowRejectBox] = useState(false)
  const [rejectReason, setRejectReason] = useState('')

  const syncFormFromData = (data) => {
    const v = data?.verification || {}
    const ext = v?.ocrExtracted || {}
    setDeclarationNumber(v.declarationNumber || ext.declarationNumber || '')
    setCustomsChannel(v.customsChannel || ext.customsChannel || '')
    setClearanceStatus(v.clearanceStatus && v.clearanceStatus !== 'UNKNOWN' ? v.clearanceStatus : 'CLEARED')
    setTaxCode(v.taxCode || ext.taxCode || '')
    setDispatcherNote(v.dispatcherNote || '')
    setRejectReason(v.rejectReason || '')
  }

  const loadReview = async () => {
    if (!orderId) return
    setLoading(true)
    setError('')
    try {
      const data = await serviceOrdersApi.getCustomsReview(orderId)
      setReviewData(data)
      syncFormFromData(data)
      setSelectedDocIdx(0)
    } catch (err) {
      setError(err?.response?.data?.message || err?.message || 'Không thể tải hồ sơ Hải quan.')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    if (isOpen && orderId) {
      setNotice('')
      setShowRejectBox(false)
      setZoom(1)
      setRotation(0)
      void loadReview()
    }
  }, [isOpen, orderId])

  const docsList = useMemo(() => {
    const customs = reviewData?.customsDocuments || []
    const all = reviewData?.allDocuments || []
    if (customs.length > 0) {
      const rest = all.filter((d) => !customs.some((c) => c.fileUrl === d.fileUrl && c.documentType === d.documentType))
      return [...customs, ...rest]
    }
    return all
  }, [reviewData])

  const activeDoc = docsList[selectedDocIdx] || null
  const activeUrl = activeDoc?.fileUrl ? resolveMediaUrl(activeDoc.fileUrl) : ''
  const isPdfDoc = Boolean(
    activeDoc?.contentType?.includes('pdf') ||
    /\.pdf($|\?)/i.test(activeDoc?.fileName || '') ||
    /\.pdf($|\?)/i.test(activeUrl || '') ||
    String(activeUrl).startsWith('data:application/pdf')
  )

  const verification = reviewData?.verification || null
  const currentStatus = verification?.status || 'PENDING_REVIEW'
  const statusMeta = CUSTOMS_STATUS_META[currentStatus] || CUSTOMS_STATUS_META.PENDING_REVIEW
  const verdictMeta = verification?.aiVerdict ? VERDICT_META[verification.aiVerdict] : null
  const ocrConfidencePct = Math.round((Number(verification?.ocrConfidence || 0)) * 100)
  const aiChecks = Array.isArray(verification?.aiChecks) ? verification.aiChecks : []
  const ocrExt = verification?.ocrExtracted || {}
  const passCount = typeof ocrExt.passCount === 'number'
    ? ocrExt.passCount
    : aiChecks.filter((c) => c.status === 'PASS').length
  const totalChecks = typeof ocrExt.totalChecks === 'number' ? ocrExt.totalChecks : aiChecks.length
  const matchScore = typeof ocrExt.matchScore === 'number'
    ? ocrExt.matchScore
    : (totalChecks > 0 ? Math.round((passCount / totalChecks) * 100) : 0)
  const aiIssues = Array.isArray(ocrExt.issues)
    ? ocrExt.issues
    : aiChecks
        .filter((c) => c.status === 'FAIL' || c.status === 'WARN')
        .map((c) => ({ severity: c.status, title: c.label, detail: c.note }))
  const aiSummaryText = ocrExt.summaryText || (
    verification?.aiVerdict === 'AI_PASSED'
      ? `Hồ sơ Hải quan HỢP LỆ (${passCount}/${totalChecks} tiêu chí khớp với đơn ePort).`
      : verification?.aiVerdict === 'AI_FAILED'
        ? `KHÔNG HỢP LỆ: Phát hiện sai lệch nghiêm trọng (${passCount}/${totalChecks} tiêu chí đạt).`
        : verification?.aiVerdict === 'AI_WARNING'
          ? `Cần Dispatcher đối chiếu trực tiếp bản gốc (${passCount}/${totalChecks} tiêu chí khớp tự động).`
          : ''
  )

  const handleRunOcr = async () => {
    if (!orderId) return
    setScanning(true)
    setError('')
    setNotice('')
    try {
      const payload = activeDoc
        ? {
            documentFileUrl: activeDoc.fileUrl,
            documentFileName: activeDoc.fileName,
            documentType: activeDoc.documentType || 'CustomsDeclaration',
          }
        : {}
      const data = await serviceOrdersApi.scanCustomsOcr(orderId, payload)
      setReviewData(data)
      syncFormFromData(data)
      setNotice('Đã hoàn tất phân tích OCR bằng Azure AI Vision.')
      onUpdated?.(data)
    } catch (err) {
      setError(err?.response?.data?.message || err?.message || 'Lỗi khi gọi Azure AI Vision OCR.')
    } finally {
      setScanning(false)
    }
  }

  const handleApprove = async () => {
    if (!orderId) return
    setSubmitting(true)
    setError('')
    setNotice('')
    try {
      const data = await serviceOrdersApi.approveCustoms(orderId, {
        declarationNumber: declarationNumber.trim() || null,
        customsChannel: customsChannel || null,
        clearanceStatus: clearanceStatus || 'CLEARED',
        taxCode: taxCode.trim() || null,
        dispatcherNote: dispatcherNote.trim() || null,
      })
      setReviewData(data)
      syncFormFromData(data)
      setShowRejectBox(false)
      setNotice('Đã xác nhận giấy tờ Hải quan hợp lệ! Bạn có thể tiếp tục duyệt lệnh cổng cho đơn này.')
      onUpdated?.(data)
    } catch (err) {
      setError(err?.response?.data?.message || err?.message || 'Không thể xác nhận Hải quan.')
    } finally {
      setSubmitting(false)
    }
  }

  const handleReject = async () => {
    if (!orderId) return
    const trimmed = rejectReason.trim()
    if (trimmed.length < 3) {
      setError('Vui lòng chọn hoặc nhập lý do yêu cầu bổ sung giấy tờ Hải quan (ít nhất 3 ký tự).')
      return
    }
    setSubmitting(true)
    setError('')
    setNotice('')
    try {
      const data = await serviceOrdersApi.rejectCustoms(orderId, {
        reason: trimmed,
        dispatcherNote: dispatcherNote.trim() || null,
      })
      setReviewData(data)
      syncFormFromData(data)
      setShowRejectBox(false)
      setNotice('Đã ghi nhận từ chối và gửi thông báo yêu cầu bổ sung giấy tờ Hải quan cho doanh nghiệp.')
      onUpdated?.(data)
    } catch (err) {
      setError(err?.response?.data?.message || err?.message || 'Không thể từ chối hồ sơ Hải quan.')
    } finally {
      setSubmitting(false)
    }
  }

  if (!isOpen) return null

  return (
    <div className="fixed inset-0 z-[85] bg-slate-950/65 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5">
      <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-6xl max-h-[92vh] flex flex-col overflow-hidden text-xs font-sans">
        {/* Header */}
        <div className="px-6 py-4 bg-gradient-to-r from-slate-900 via-slate-800 to-slate-900 text-white flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-emerald-500/20 border border-emerald-400/30 flex items-center justify-center text-emerald-300">
              <ShieldCheck size={20} />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="text-sm sm:text-base font-bold tracking-tight">
                  Kiểm Duyệt & Xác Nhận Hải Quan (Azure AI Vision OCR)
                </h3>
                <span className="px-2 py-0.5 rounded-md bg-white/10 font-mono text-[11px] font-bold">
                  {reviewData?.orderNumber || orderNumberHint || '—'}
                </span>
                {reviewData?.flow && (
                  <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                    reviewData.flow === 'IMPORT'
                      ? 'bg-sky-500/20 text-sky-200 border border-sky-400/30'
                      : 'bg-orange-500/20 text-orange-200 border border-orange-400/30'
                  }`}>
                    {reviewData.flow === 'IMPORT' ? 'Hàng Nhập (10...)' : 'Hàng Xuất (30...)'}
                  </span>
                )}
              </div>
              <p className="text-[11px] text-slate-300 mt-0.5">
                {reviewData?.companyName ? `${reviewData.companyName} · ` : ''}
                Chứng từ nguồn: <strong className="font-mono text-white">{reviewData?.sourceLabel || '—'}</strong>
                {reviewData?.expectedContainers?.length > 0 && (
                  <> · Container: <strong className="font-mono text-white">{reviewData.expectedContainers.join(', ')}</strong></>
                )}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <span className={`px-2.5 py-1 rounded-full text-[11px] font-bold border ${statusMeta.cls}`}>
              {statusMeta.label}
            </span>
            <button
              type="button"
              onClick={handleRunOcr}
              disabled={scanning || loading || docsList.length === 0}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-500 hover:bg-indigo-600 disabled:opacity-50 text-white font-bold text-xs cursor-pointer transition"
            >
              {scanning ? <Loader2 size={14} className="animate-spin" /> : <Sparkles size={14} />}
              <span>{scanning ? 'Đang quét OCR...' : verification?.scannedAt ? 'Quét lại OCR AI' : 'Phân tích OCR AI'}</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="w-8 h-8 rounded-lg bg-white/10 hover:bg-white/20 flex items-center justify-center text-white cursor-pointer transition"
              aria-label="Đóng"
            >
              <X size={16} />
            </button>
          </div>
        </div>

        {/* Alerts */}
        {(error || notice) && (
          <div className="px-6 pt-3 shrink-0 space-y-2">
            {error && (
              <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 flex items-center gap-2 font-medium">
                <ShieldAlert size={16} className="shrink-0" />
                <span>{error}</span>
              </div>
            )}
            {notice && (
              <div className="p-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 flex items-center gap-2 font-medium">
                <CheckCircle2 size={16} className="shrink-0" />
                <span>{notice}</span>
              </div>
            )}
          </div>
        )}

        {/* Body 2 cột */}
        {loading ? (
          <div className="flex-1 flex flex-col items-center justify-center py-16 text-slate-500 gap-2">
            <Loader2 size={28} className="animate-spin text-indigo-600" />
            <span>Đang tải hồ sơ chứng từ Hải quan...</span>
          </div>
        ) : (
          <div className="flex-1 grid grid-cols-1 lg:grid-cols-12 overflow-hidden divide-y lg:divide-y-0 lg:divide-x divide-slate-200">
            {/* CỘT TRÁI: XEM CHỨNG TỪ GỐC */}
            <div className="lg:col-span-6 flex flex-col bg-slate-50 overflow-hidden">
              <div className="px-4 py-2.5 bg-white border-b border-slate-200 flex items-center justify-between gap-2 flex-wrap">
                <div className="flex items-center gap-1.5 flex-wrap">
                  {docsList.length === 0 ? (
                    <span className="text-slate-400 italic">Chưa có tệp chứng từ nào được tải lên</span>
                  ) : (
                    docsList.map((doc, idx) => {
                      const isCustoms = String(doc.documentType || '').toLowerCase().includes('customs')
                      return (
                        <button
                          key={`${doc.documentType}-${idx}`}
                          type="button"
                          onClick={() => { setSelectedDocIdx(idx); setZoom(1); setRotation(0) }}
                          className={`px-2.5 py-1 rounded-lg border text-[11px] font-semibold cursor-pointer transition inline-flex items-center gap-1 ${
                            idx === selectedDocIdx
                              ? 'bg-slate-900 text-white border-slate-900'
                              : isCustoms
                                ? 'bg-indigo-50 text-indigo-700 border-indigo-200 hover:bg-indigo-100'
                                : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-100'
                          }`}
                        >
                          <FileText size={12} />
                          <span>{doc.title || doc.documentType}</span>
                        </button>
                      )
                    })
                  )}
                </div>

                {activeUrl && (
                  <div className="flex items-center gap-1">
                    {!isPdfDoc && (
                      <>
                        <button
                          type="button"
                          onClick={() => setZoom((z) => Math.max(0.75, Number((z - 0.25).toFixed(2))))}
                          className="p-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-slate-600 cursor-pointer"
                          title="Thu nhỏ"
                        >
                          <ZoomOut size={13} />
                        </button>
                        <span className="text-[11px] font-mono tabular-nums text-slate-600 w-10 text-center">
                          {Math.round(zoom * 100)}%
                        </span>
                        <button
                          type="button"
                          onClick={() => setZoom((z) => Math.min(2.5, Number((z + 0.25).toFixed(2))))}
                          className="p-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-slate-600 cursor-pointer"
                          title="Phóng to"
                        >
                          <ZoomIn size={13} />
                        </button>
                        <button
                          type="button"
                          onClick={() => setRotation((r) => (r + 90) % 360)}
                          className="p-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-slate-600 cursor-pointer"
                          title="Xoay 90°"
                        >
                          <RotateCw size={13} />
                        </button>
                      </>
                    )}
                    <a
                      href={activeUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="p-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-slate-600 inline-flex items-center"
                      title="Mở tab mới"
                    >
                      <ExternalLink size={13} />
                    </a>
                  </div>
                )}
              </div>

              <div className="flex-1 overflow-auto p-4 flex items-center justify-center min-h-[280px]">
                {!activeUrl ? (
                  <div className="text-center text-slate-400 space-y-2 max-w-xs">
                    <FileSearch size={36} className="mx-auto opacity-50" />
                    <p className="font-semibold text-slate-600">Chưa có bản chụp / PDF tờ khai Hải quan</p>
                    <p className="text-[11px]">Doanh nghiệp cần tải lên Tờ khai Hải quan (VNACCS) hoặc Phiếu mã vạch qua khu vực giám sát ở bước Hồ sơ & Chứng từ.</p>
                  </div>
                ) : isPdfDoc ? (
                  <iframe
                    src={activeUrl}
                    title={activeDoc?.fileName || 'Customs PDF'}
                    className="w-full h-full min-h-[420px] rounded-xl border border-slate-200 bg-white"
                  />
                ) : (
                  <div className="overflow-auto w-full h-full flex items-center justify-center">
                    <img
                      src={activeUrl}
                      alt={activeDoc?.fileName || 'Chứng từ Hải quan'}
                      style={{
                        transform: `scale(${zoom}) rotate(${rotation}deg)`,
                        transformOrigin: 'center center',
                        transition: 'transform 150ms ease',
                      }}
                      className="max-w-full max-h-[520px] rounded-lg shadow-md border border-slate-200 bg-white"
                    />
                  </div>
                )}
              </div>

              {/* Raw OCR Text Toggle */}
              {verification?.ocrRawText && (
                <div className="border-t border-slate-200 bg-white px-4 py-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => setShowRawText((s) => !s)}
                    className="text-[11px] font-semibold text-indigo-600 hover:text-indigo-800 cursor-pointer"
                  >
                    {showRawText ? '▼ Ẩn văn bản OCR trích xuất' : '▶ Xem toàn văn bản OCR trích xuất từ Azure AI Vision'}
                  </button>
                  {showRawText && (
                    <pre className="mt-2 p-2.5 rounded-lg bg-slate-900 text-slate-100 text-[10px] font-mono max-h-36 overflow-auto whitespace-pre-wrap">
                      {verification.ocrRawText}
                    </pre>
                  )}
                </div>
              )}
            </div>

            {/* CỘT PHẢI: KẾT QUẢ OCR AI + XÁC NHẬN RIÊNG CỦA DISPATCHER */}
            <div className="lg:col-span-6 flex flex-col overflow-y-auto p-5 space-y-4 bg-white">
              {/* Khối kết quả OCR AI */}
              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 space-y-3">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div className="flex items-center gap-2">
                    <Sparkles size={15} className="text-indigo-600" />
                    <span className="font-bold text-slate-900">Phân tích tự động Azure AI Vision OCR</span>
                  </div>
                  {verdictMeta ? (
                    <span className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full border text-[11px] font-bold ${verdictMeta.cls}`}>
                      <verdictMeta.icon size={12} />
                      {verdictMeta.label}
                    </span>
                  ) : (
                    <span className="text-[11px] text-slate-500">Chưa chạy phân tích OCR</span>
                  )}
                </div>

                {verification?.scannedAt ? (
                  <>
                    {/* Kết luận tổng hợp Hợp lệ / Sai lệch chi tiết */}
                    <div className={`rounded-xl border p-3 space-y-2 ${
                      verification.aiVerdict === 'AI_PASSED'
                        ? 'bg-emerald-50 border-emerald-200 text-emerald-950'
                        : verification.aiVerdict === 'AI_FAILED'
                          ? 'bg-rose-50 border-rose-200 text-rose-950'
                          : 'bg-amber-50 border-amber-200 text-amber-950'
                    }`}>
                      <div className="flex items-start justify-between gap-2">
                        <div className="font-bold text-xs leading-snug">
                          {verification.aiVerdict === 'AI_PASSED'
                            ? '✓ KẾT LUẬN AI: CHỨNG TỪ HẢI QUAN HỢP LỆ'
                            : verification.aiVerdict === 'AI_FAILED'
                              ? '✕ KẾT LUẬN AI: PHÁT HIỆN SAI LỆCH / KHÔNG HỢP LỆ'
                              : '⚠ KẾT LUẬN AI: CẦN DISPATCHER KIỂM TRA THỦ CÔNG'}
                        </div>
                        <span className="text-[10px] font-mono tabular-nums px-2 py-0.5 rounded-full bg-white/80 border border-current/15 shrink-0 font-bold">
                          {passCount}/{totalChecks} tiêu chí đạt ({matchScore}%)
                        </span>
                      </div>

                      {aiSummaryText && (
                        <p className="text-[11px] leading-relaxed">{aiSummaryText}</p>
                      )}

                      {ocrExt.imageCaption && (
                        <div className="text-[11px] px-2.5 py-1.5 rounded-lg bg-white/75 border border-current/15">
                          <strong>AI nhìn thấy trong ảnh:</strong> <span className="italic">"{ocrExt.imageCaption}"</span>
                          {Array.isArray(ocrExt.imageTags) && ocrExt.imageTags.length > 0 && (
                            <span className="text-[10px] opacity-75"> ({ocrExt.imageTags.slice(0, 6).join(', ')})</span>
                          )}
                        </div>
                      )}

                      {aiIssues.length > 0 && (
                        <div className="space-y-1 pt-1 border-t border-current/10">
                          <div className="text-[10px] font-bold uppercase tracking-wide opacity-80">
                            Chi tiết các điểm sai lệch / cần lưu ý ({aiIssues.length}):
                          </div>
                          <ul className="space-y-1 text-[11px]">
                            {aiIssues.map((iss, idx) => (
                              <li key={`${iss.title}-${idx}`} className="flex items-start gap-1.5">
                                <span className={`font-bold shrink-0 ${iss.severity === 'FAIL' ? 'text-rose-700' : 'text-amber-700'}`}>
                                  {iss.severity === 'FAIL' ? '• [Lệch]' : '• [Xem]'}
                                </span>
                                <span>
                                  <strong>{iss.title}:</strong> {iss.detail}
                                </span>
                              </li>
                            ))}
                          </ul>
                          {verification.aiVerdict === 'AI_FAILED' && reviewData?.canApprove && (
                            <div className="pt-1.5">
                              <button
                                type="button"
                                onClick={() => {
                                  const autoReason = aiIssues
                                    .filter((i) => i.severity === 'FAIL')
                                    .map((i) => `${i.title}: ${i.detail}`)
                                    .slice(0, 3)
                                    .join(' | ')
                                  setRejectReason(autoReason || aiSummaryText)
                                  setShowRejectBox(true)
                                }}
                                className="px-2.5 py-1 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-[11px] font-bold cursor-pointer transition"
                              >
                                Dùng kết quả sai lệch AI để Từ chối / Yêu cầu bổ sung →
                              </button>
                            </div>
                          )}
                        </div>
                      )}
                    </div>

                    {/* Thanh điểm hợp lệ + độ rõ nét OCR tách biệt */}
                    <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-600">
                      <span>Mức độ khớp hồ sơ:</span>
                      <div className="flex-1 h-2 rounded-full bg-slate-200 overflow-hidden max-w-[160px]">
                        <div
                          className={`h-full rounded-full ${
                            matchScore >= 80 ? 'bg-emerald-500' : matchScore >= 50 ? 'bg-amber-500' : 'bg-rose-500'
                          }`}
                          style={{ width: `${Math.min(100, Math.max(4, matchScore))}%` }}
                        />
                      </div>
                      <strong className="font-mono tabular-nums text-slate-900">{matchScore}%</strong>
                      <span className="text-slate-400">· Độ rõ chữ OCR: {ocrConfidencePct}%</span>
                      <span className="text-slate-400 ml-auto">Quét lúc {formatDateTime(verification.scannedAt)}</span>
                    </div>

                    {/* Checklist đối chiếu tự động */}
                    {aiChecks.length > 0 && (
                      <div className="rounded-lg border border-slate-200 bg-white overflow-hidden">
                        <table className="w-full text-left border-collapse text-[11px]">
                          <thead>
                            <tr className="bg-slate-100/80 text-slate-600 text-[10px] uppercase">
                              <th className="py-1.5 px-2.5">Tiêu chí</th>
                              <th className="py-1.5 px-2.5">OCR đọc được</th>
                              <th className="py-1.5 px-2.5">Đơn ePort</th>
                              <th className="py-1.5 px-2 text-center">KQ</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {aiChecks.map((chk) => (
                              <tr key={chk.key} title={chk.note}>
                                <td className="py-1.5 px-2.5 font-semibold text-slate-800">
                                  <div>{chk.label}</div>
                                  <div className="text-[10px] font-normal text-slate-500">{chk.note}</div>
                                </td>
                                <td className="py-1.5 px-2.5 font-mono text-slate-800">{chk.ocrValue || '—'}</td>
                                <td className="py-1.5 px-2.5 font-mono text-slate-600">{chk.expectedValue || '—'}</td>
                                <td className="py-1.5 px-2 text-center">
                                  {chk.status === 'PASS' ? (
                                    <span className="inline-flex px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 font-bold border border-emerald-200">Đạt</span>
                                  ) : chk.status === 'FAIL' ? (
                                    <span className="inline-flex px-1.5 py-0.5 rounded bg-rose-50 text-rose-700 font-bold border border-rose-200">Lệch</span>
                                  ) : (
                                    <span className="inline-flex px-1.5 py-0.5 rounded bg-amber-50 text-amber-700 font-bold border border-amber-200">Xem</span>
                                  )}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </>
                ) : (
                  <div className="flex items-center justify-between gap-3 bg-white p-3 rounded-lg border border-dashed border-indigo-200">
                    <p className="text-[11px] text-slate-600">
                      Bấm <strong>Phân tích OCR AI</strong> để Azure AI Vision tự động đọc số tờ khai 12 số, phân luồng, trạng thái thông quan và đối chiếu số container.
                    </p>
                    <button
                      type="button"
                      onClick={handleRunOcr}
                      disabled={scanning || docsList.length === 0}
                      className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white font-bold text-[11px] shrink-0 cursor-pointer"
                    >
                      {scanning ? 'Đang quét...' : 'Quét ngay'}
                    </button>
                  </div>
                )}
              </div>

              {/* Form xác nhận độc lập của Dispatcher */}
              <div className="rounded-xl border border-slate-200 p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <h4 className="font-bold text-slate-900 text-xs uppercase tracking-wide">
                    Thông tin xác nhận Hải quan (Dispatcher)
                  </h4>
                  {verification?.verifiedAt && (
                    <span className="text-[11px] text-slate-500">
                      Cập nhật bởi <strong>{verification.verifiedByName || 'Dispatcher'}</strong> · {formatDateTime(verification.verifiedAt)}
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      Số tờ khai Hải quan (12 số VNACCS)
                    </label>
                    <input
                      type="text"
                      value={declarationNumber}
                      onChange={(e) => setDeclarationNumber(e.target.value)}
                      placeholder={reviewData?.flow === 'EXPORT' ? 'VD: 306123456789' : 'VD: 106123456789'}
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 font-mono text-xs focus:outline-none focus:border-indigo-500"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      Mã số thuế doanh nghiệp (MST)
                    </label>
                    <input
                      type="text"
                      value={taxCode}
                      onChange={(e) => setTaxCode(e.target.value)}
                      placeholder="VD: 0400123456"
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 font-mono text-xs focus:outline-none focus:border-indigo-500"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      Phân luồng tờ khai
                    </label>
                    <select
                      value={customsChannel}
                      onChange={(e) => setCustomsChannel(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs bg-white focus:outline-none focus:border-indigo-500"
                    >
                      {CHANNEL_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>{opt.label}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      Trạng thái thông quan
                    </label>
                    <select
                      value={clearanceStatus}
                      onChange={(e) => setClearanceStatus(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs bg-white focus:outline-none focus:border-indigo-500"
                    >
                      {CLEARANCE_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>{opt.label}</option>
                      ))}
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Ghi chú kiểm duyệt Hải quan
                  </label>
                  <textarea
                    rows={2}
                    value={dispatcherNote}
                    onChange={(e) => setDispatcherNote(e.target.value)}
                    placeholder="Ghi chú nội bộ khi đối chiếu tờ khai & mã vạch qua khu vực giám sát..."
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs focus:outline-none focus:border-indigo-500 resize-none"
                  />
                </div>

                {/* Khung nhập lý do từ chối nếu mở */}
                {showRejectBox && (
                  <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 space-y-2">
                    <div className="font-bold text-rose-800 text-[11px]">
                      Chọn hoặc nhập lý do từ chối / yêu cầu bổ sung giấy tờ Hải quan:
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {REJECT_PRESETS.map((preset) => (
                        <button
                          key={preset}
                          type="button"
                          onClick={() => setRejectReason(preset)}
                          className={`px-2 py-1 rounded-md text-[10px] border cursor-pointer text-left transition ${
                            rejectReason === preset
                              ? 'bg-rose-600 text-white border-rose-600 font-semibold'
                              : 'bg-white text-rose-700 border-rose-200 hover:bg-rose-100'
                          }`}
                        >
                          {preset}
                        </button>
                      ))}
                    </div>
                    <textarea
                      rows={2}
                      value={rejectReason}
                      onChange={(e) => setRejectReason(e.target.value)}
                      placeholder="Nhập lý do cụ thể gửi về cho Doanh nghiệp vận tải..."
                      className="w-full px-3 py-2 rounded-lg border border-rose-300 bg-white text-xs focus:outline-none focus:border-rose-500 resize-none"
                    />
                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setShowRejectBox(false)}
                        className="px-3 py-1.5 rounded-lg bg-white border border-slate-300 text-slate-700 font-semibold cursor-pointer"
                      >
                        Hủy
                      </button>
                      <button
                        type="button"
                        disabled={submitting}
                        onClick={handleReject}
                        className="px-3.5 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white font-bold cursor-pointer disabled:opacity-50"
                      >
                        {submitting ? 'Đang gửi...' : 'Xác nhận Từ chối Hải quan'}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Footer Actions */}
        <div className="px-6 py-3.5 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2 shrink-0">
          <div className="text-[11px] text-slate-500">
            Xác nhận Hải quan là bước kiểm duyệt độc lập trước khi duyệt lịch hẹn & cấp lệnh vào cổng.
          </div>
          <div className="flex items-center gap-2">
            {reviewData?.canApprove && (
              <>
                <button
                  type="button"
                  disabled={submitting || loading}
                  onClick={() => setShowRejectBox((v) => !v)}
                  className="px-3.5 py-2 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 font-bold text-xs cursor-pointer transition inline-flex items-center gap-1.5"
                >
                  <XCircle size={14} />
                  <span>Yêu cầu bổ sung HQ</span>
                </button>
                <button
                  type="button"
                  disabled={submitting || loading}
                  onClick={handleApprove}
                  className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-bold text-xs cursor-pointer transition inline-flex items-center gap-1.5 shadow-sm"
                >
                  {submitting ? <Loader2 size={14} className="animate-spin" /> : <ShieldCheck size={15} />}
                  <span>
                    {currentStatus === 'CUSTOMS_APPROVED'
                      ? 'Cập nhật xác nhận Hải quan'
                      : 'Xác nhận Hải quan hợp lệ'}
                  </span>
                </button>
              </>
            )}
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg bg-slate-900 hover:bg-black text-white font-semibold text-xs cursor-pointer"
            >
              Đóng
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
