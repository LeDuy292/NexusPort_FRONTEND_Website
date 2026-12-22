import React, { useEffect, useMemo, useState } from 'react'
import {
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  FileSearch,
  FileText,
  Loader2,
  Lock,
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
    label: 'Hợp lệ',
    cls: 'bg-emerald-50 text-emerald-800 border-emerald-200',
    icon: CheckCircle2,
  },
  AI_WARNING: {
    label: 'Cần kiểm tra',
    cls: 'bg-amber-50 text-amber-800 border-amber-200',
    icon: AlertTriangle,
  },
  AI_FAILED: {
    label: 'Sai lệch',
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
  onApproved,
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
    const wasAlreadyApproved = currentStatus === 'CUSTOMS_APPROVED'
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
      setNotice(wasAlreadyApproved
        ? 'Đã cập nhật xác nhận Hải quan! Đang chuyển sang màn hình đối chiếu & duyệt cont...'
        : 'Đã xác nhận giấy tờ Hải quan hợp lệ! Đang chuyển sang màn hình đối chiếu & duyệt cont...')
      onUpdated?.(data)
      onApproved?.(data, wasAlreadyApproved)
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
        <div className="px-6 py-4 bg-gradient-to-r from-white via-slate-50 to-sky-50/70 border-b border-slate-200 text-slate-900 flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center justify-center text-emerald-600 shadow-2xs">
              <ShieldCheck size={20} />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="text-sm sm:text-base font-bold tracking-tight text-slate-900">
                  Kiểm Duyệt & Xác Nhận Hải Quan (OCR)
                </h3>
                <span className="px-2 py-0.5 rounded-md bg-slate-100 border border-slate-200 text-slate-800 font-mono text-[11px] font-bold">
                  {reviewData?.orderNumber || orderNumberHint || '—'}
                </span>
                {reviewData?.flow && (
                  <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                    reviewData.flow === 'IMPORT'
                      ? 'bg-sky-50 text-sky-700 border-sky-200'
                      : 'bg-orange-50 text-orange-700 border-orange-200'
                  }`}>
                    {reviewData.flow === 'IMPORT' ? 'Hàng Nhập (10...)' : 'Hàng Xuất (30...)'}
                  </span>
                )}
              </div>
              <p className="text-[11px] text-slate-500 mt-0.5">
                {reviewData?.companyName ? `${reviewData.companyName} · ` : ''}
                Chứng từ nguồn: <strong className="font-mono text-slate-800">{reviewData?.sourceLabel || '—'}</strong>
                {reviewData?.expectedContainers?.length > 0 && (
                  <> · Container: <strong className="font-mono text-slate-800">{reviewData.expectedContainers.join(', ')}</strong></>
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
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white font-bold text-xs cursor-pointer transition shadow-2xs"
            >
              {scanning ? <Loader2 size={14} className="animate-spin" /> : <Sparkles size={14} />}
              <span>{scanning ? 'Đang quét OCR...' : verification?.scannedAt ? 'Quét lại OCR' : 'Phân tích OCR'}</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="w-8 h-8 rounded-lg bg-slate-100 hover:bg-slate-200 border border-slate-200 flex items-center justify-center text-slate-600 hover:text-slate-900 cursor-pointer transition"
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
                    <span className="font-bold text-slate-900">Kết quả đối chiếu OCR</span>
                  </div>
                  {verdictMeta ? (
                    <span className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full border text-[11px] font-bold ${verdictMeta.cls}`}>
                      <verdictMeta.icon size={12} />
                      {verdictMeta.label}
                    </span>
                  ) : (
                    <span className="text-[11px] text-slate-500">Chưa quét OCR</span>
                  )}
                </div>

                {verification?.scannedAt ? (
                  <>
                    {/* Kết luận gọn & dễ đọc */}
                    <div className={`rounded-xl border p-3 space-y-2 ${
                      verification.aiVerdict === 'AI_PASSED'
                        ? 'bg-emerald-50 border-emerald-200 text-emerald-950'
                        : verification.aiVerdict === 'AI_FAILED'
                          ? 'bg-rose-50 border-rose-200 text-rose-950'
                          : 'bg-amber-50 border-amber-200 text-amber-950'
                    }`}>
                      <div className="flex items-center justify-between gap-2">
                        <div className="font-bold text-xs">
                          {verification.aiVerdict === 'AI_PASSED'
                            ? '✓ Hồ sơ Hải quan hợp lệ'
                            : verification.aiVerdict === 'AI_FAILED'
                              ? '✕ Phát hiện sai lệch'
                              : '⚠ Cần kiểm tra thủ công'}
                        </div>
                        <span className="text-[10.5px] font-mono tabular-nums px-2 py-0.5 rounded-full bg-white/85 border border-current/15 shrink-0 font-bold">
                          {passCount}/{totalChecks} đạt ({matchScore}%)
                        </span>
                      </div>

                      {ocrExt.imageCaption && (
                        <div className="text-[11px] px-2.5 py-1.5 rounded-lg bg-white/75 border border-current/15">
                          <strong>Nội dung ảnh:</strong> <span className="italic">"{ocrExt.imageCaption}"</span>
                        </div>
                      )}

                      {aiIssues.length > 0 && (
                        <div className="space-y-1.5 pt-1.5 border-t border-current/10">
                          <ul className="space-y-1 text-[11px] leading-snug">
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
                            <div className="pt-1">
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
                                className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-[11px] font-bold cursor-pointer transition"
                              >
                                Dùng lý do này để Từ chối →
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
                      <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
                        <table className="w-full text-left border-collapse text-[11px]">
                          <thead>
                            <tr className="bg-slate-50 text-slate-500 text-[10px] uppercase tracking-wider border-b border-slate-200">
                              <th className="py-2 px-3">Tiêu chí đối chiếu</th>
                              <th className="py-2 px-2.5">OCR đọc được</th>
                              <th className="py-2 px-2.5">Đơn ePort</th>
                              <th className="py-2 px-2.5 text-center w-14">KQ</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {aiChecks.map((chk) => (
                              <tr key={chk.key} title={chk.note} className="hover:bg-slate-50/60">
                                <td className="py-2 px-3 font-semibold text-slate-800">
                                  <div>{chk.label}</div>
                                  <div className="text-[10px] font-normal text-slate-500 leading-snug mt-0.5">{chk.note}</div>
                                </td>
                                <td className="py-2 px-2.5 font-mono text-slate-800">{chk.ocrValue || '—'}</td>
                                <td className="py-2 px-2.5 font-mono text-slate-500">{chk.expectedValue || '—'}</td>
                                <td className="py-2 px-2.5 text-center">
                                  {chk.status === 'PASS' ? (
                                    <span className="inline-flex px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 font-bold border border-emerald-200 text-[10px]">Đạt</span>
                                  ) : chk.status === 'FAIL' ? (
                                    <span className="inline-flex px-2 py-0.5 rounded-full bg-rose-50 text-rose-700 font-bold border border-rose-200 text-[10px]">Lệch</span>
                                  ) : (
                                    <span className="inline-flex px-2 py-0.5 rounded-full bg-amber-50 text-amber-700 font-bold border border-amber-200 text-[10px]">Xem</span>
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
                  <div className="rounded-xl bg-white p-5 border border-dashed border-indigo-200 text-center space-y-3">
                    <div className="w-11 h-11 rounded-2xl bg-indigo-50 text-indigo-600 mx-auto flex items-center justify-center border border-indigo-100">
                      <Sparkles size={20} />
                    </div>
                    <div className="space-y-1 max-w-sm mx-auto">
                      <div className="font-bold text-slate-900 text-xs">Chưa có dữ liệu phân tích OCR AI</div>
                      <p className="text-[11px] text-slate-500 leading-relaxed">
                        Bấm <strong>Phân tích OCR AI</strong> để Azure AI Vision tự động trích xuất số tờ khai 12 số, MST, phân luồng, trạng thái thông quan và đối chiếu với đơn ePort. Thông tin trích xuất sẽ hiển thị ở chế độ chỉ đọc ngay sau khi quét.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={handleRunOcr}
                      disabled={scanning || docsList.length === 0}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white font-bold text-xs cursor-pointer shadow-sm transition"
                    >
                      {scanning ? <Loader2 size={14} className="animate-spin" /> : <Sparkles size={14} />}
                      <span>{scanning ? 'Đang phân tích OCR AI...' : 'Phân tích OCR AI ngay'}</span>
                    </button>
                  </div>
                )}
              </div>

              {/* Thông tin trích xuất từ OCR (CHỈ HIỂN THỊ SAU KHI QUÉT OCR & CHỈ ĐỌC - KHÔNG CHO CHỈNH SỬA) */}
              {verification?.scannedAt && (() => {
                const channelLabel = CHANNEL_OPTIONS.find((o) => o.value === customsChannel)?.label || 'Chưa xác định'
                const channelTone = customsChannel === 'GREEN'
                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                  : customsChannel === 'YELLOW'
                    ? 'bg-amber-50 text-amber-800 border-amber-200'
                    : customsChannel === 'RED'
                      ? 'bg-rose-50 text-rose-700 border-rose-200'
                      : 'bg-slate-100 text-slate-600 border-slate-200'
                const clearanceLabel = CLEARANCE_OPTIONS.find((o) => o.value === clearanceStatus)?.label || 'Chưa xác định'
                const clearanceTone = clearanceStatus === 'PENDING_INSPECTION'
                  ? 'bg-rose-50 text-rose-700 border-rose-200'
                  : clearanceStatus
                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                    : 'bg-slate-100 text-slate-600 border-slate-200'

                return (
                  <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-3.5 shadow-2xs">
                    <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-slate-100">
                      <div className="flex items-center gap-2">
                        <h4 className="font-bold text-slate-900 text-xs tracking-tight">
                          Thông tin xác nhận Hải quan (Dispatcher)
                        </h4>
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 border border-slate-200 text-[10px] font-semibold">
                          <Lock size={10} />
                          <span>Từ OCR · Chỉ đọc</span>
                        </span>
                      </div>
                      {verification?.verifiedAt && (
                        <span className="text-[10.5px] text-slate-500">
                          Cập nhật bởi <strong className="text-slate-700">{verification.verifiedByName || 'Dispatcher'}</strong> · {formatDateTime(verification.verifiedAt)}
                        </span>
                      )}
                    </div>

                    {/* Lưới 4 ô dữ liệu chỉ đọc gọn đẹp */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <div className="rounded-xl bg-slate-50/90 border border-slate-200/80 px-3 py-2.5">
                        <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                          Số tờ khai Hải quan (12 số VNACCS)
                        </div>
                        <div className="mt-1 font-mono tabular-nums text-[13px] font-bold text-slate-900">
                          {declarationNumber || <span className="text-slate-400 font-sans font-normal text-xs">Chưa trích xuất được</span>}
                        </div>
                      </div>

                      <div className="rounded-xl bg-slate-50/90 border border-slate-200/80 px-3 py-2.5">
                        <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                          Mã số thuế doanh nghiệp (MST)
                        </div>
                        <div className="mt-1 font-mono tabular-nums text-[13px] font-bold text-slate-900">
                          {taxCode || <span className="text-slate-400 font-sans font-normal text-xs">Chưa trích xuất được</span>}
                        </div>
                      </div>

                      <div className="rounded-xl bg-slate-50/90 border border-slate-200/80 px-3 py-2.5">
                        <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                          Phân luồng tờ khai
                        </div>
                        <div className="mt-1.5">
                          <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full border text-[11px] font-bold ${channelTone}`}>
                            {channelLabel}
                          </span>
                        </div>
                      </div>

                      <div className="rounded-xl bg-slate-50/90 border border-slate-200/80 px-3 py-2.5">
                        <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                          Trạng thái thông quan
                        </div>
                        <div className="mt-1.5">
                          <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full border text-[11px] font-bold ${clearanceTone}`}>
                            {clearanceLabel}
                          </span>
                        </div>
                      </div>
                    </div>

                    {/* Ghi chú nội bộ của Dispatcher */}
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                        Ghi chú kiểm duyệt Hải quan <span className="font-normal text-slate-400">(không bắt buộc)</span>
                      </label>
                      <textarea
                        rows={2}
                        value={dispatcherNote}
                        onChange={(e) => setDispatcherNote(e.target.value)}
                        placeholder="Ghi chú nội bộ khi đối chiếu tờ khai & mã vạch qua khu vực giám sát..."
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-50/50 focus:bg-white text-xs focus:outline-none focus:border-indigo-500 resize-none transition"
                      />
                    </div>
                  </div>
                )
              })()}

              {/* Khung nhập lý do từ chối nếu mở (hoạt động cả trước và sau khi quét OCR) */}
              {showRejectBox && (
                <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 space-y-2.5">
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
        )}

        {/* Footer Actions */}
        <div className="px-6 py-3.5 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2 shrink-0">
          <div className="text-[11px] text-slate-500">
            {verification?.scannedAt
              ? 'Xác nhận Hải quan là bước kiểm duyệt độc lập trước khi duyệt lịch hẹn & cấp lệnh vào cổng.'
              : 'Vui lòng bấm Phân tích OCR AI để trích xuất thông tin trước khi xác nhận Hải quan hợp lệ.'}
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
                  disabled={submitting || loading || !verification?.scannedAt}
                  title={!verification?.scannedAt ? 'Vui lòng chạy Phân tích OCR AI trước khi xác nhận Hải quan hợp lệ' : ''}
                  onClick={handleApprove}
                  className={`px-4 py-2 rounded-lg disabled:opacity-45 disabled:cursor-not-allowed text-white font-bold text-xs cursor-pointer transition inline-flex items-center gap-1.5 shadow-sm ${
                    currentStatus === 'CUSTOMS_APPROVED'
                      ? 'bg-blue-600 hover:bg-blue-700'
                      : 'bg-emerald-600 hover:bg-emerald-700'
                  }`}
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
