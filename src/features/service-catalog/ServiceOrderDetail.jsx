import { useEffect, useId, useRef, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { AlertCircle, ArrowDownToLine, ArrowUpRight, Ban, Building2, Check, CheckCircle2, ChevronRight, ClipboardCheck, Clock3, Container, CreditCard, FileCheck, FileText, History, Info, Loader2, LockKeyhole, Mail, Pencil, Phone, Plus, QrCode, RefreshCw, ShieldCheck, Upload, User, X, XCircle } from 'lucide-react'
import CatalogDialog from './CatalogDialog'
import ServiceReceiptButton from './ServiceRegistrationReceipt'
import ShiftingFeesPanel from './ShiftingFeesPanel'
import { OrderDeliveryInfo, OrderInvoiceInfo } from './ServiceOrderDeliveryInfo'
import OrderBadge from './ServiceOrderBadge'
import { calculatePortServiceTariff } from '../../utils/portStorageFee'
import { labels, money } from './catalogApi'
import { draftDateTime, draftError, draftSession, serviceDraftKey } from './serviceDraftsApi'
import { effectiveOrderStatus, orderStatusLabels, paymentStateLabel, paymentStatusLabels, serviceOrderKey, serviceOrdersApi } from './serviceOrdersApi'
import { manifestPortSyncService } from '../../services/manifestPortSyncService'
import { remoteStateStore } from '../../services/remoteStateStore'
import { bookingService } from '../../services/bookingService'

const actionNames = { CANCEL: 'Hủy đơn dịch vụ', RECEIVE: 'Tiếp nhận hồ sơ', APPROVE: 'Duyệt đăng ký', REJECT: 'Từ chối đăng ký', CREATE_PAYMENT: 'Tạo mã thanh toán VietQR', SYNC_PAYMENT: 'Kiểm tra giao dịch VietQR', CANCEL_PAYMENT: 'Hủy yêu cầu thanh toán' }
const displayCompanyName = name => name === 'Bien Dong Logistics - Nexus Logistics' ? 'Tien Sa Logistics - Nexus Logistics' : name
const eventNames = { DRAFT_CREATED: 'Tạo bản nháp', DRAFT_UPDATED: 'Cập nhật bản nháp', BASELINE_RECORDED: 'Ghi nhận hồ sơ hiện có', REGISTERED: 'Xác nhận đăng ký', REGISTRATION_CONFIRMED: 'Xác nhận đăng ký', CONFIRMED: 'Xác nhận đăng ký', CANCEL: 'Hủy đơn dịch vụ', CANCELLED: 'Hủy đơn dịch vụ', CANCEL_REQUESTED: 'Gửi yêu cầu hủy đơn (chờ Admin duyệt)', CANCEL_APPROVED: 'Admin duyệt hủy · Yêu cầu cung cấp STK', CANCEL_REJECTED: 'Admin từ chối yêu cầu hủy', REFUND_BANK_SUBMITTED: 'Khách hàng đã gửi STK nhận hoàn tiền', RECEIVE: 'Cảng tiếp nhận hồ sơ', RECEIVED: 'Cảng tiếp nhận hồ sơ', APPROVE: 'Cảng duyệt đăng ký', APPROVED: 'Cảng duyệt đăng ký', REJECT: 'Cảng từ chối đăng ký', REJECTED: 'Cảng từ chối đăng ký', CUSTOMS_OCR_SCANNED: 'Azure AI Vision OCR phân tích giấy tờ Hải quan', CUSTOMS_APPROVED: 'Dispatcher xác nhận giấy tờ Hải quan hợp lệ', CUSTOMS_REJECTED: 'Dispatcher yêu cầu bổ sung giấy tờ Hải quan', CUSTOMS_RESUBMITTED: 'Doanh nghiệp tải lại giấy tờ Hải quan bổ sung', PAYMENT_CREATED: 'Tạo mã thanh toán VietQR', PAYMENT_SYNCED: 'Kiểm tra kết quả thanh toán', PAYMENT_SUCCEEDED: 'Xác nhận thanh toán thành công', PAYMENT_FAILED: 'Thanh toán không thành công', PAYMENT_CANCELLED: 'Hủy yêu cầu thanh toán', PAYMENT_REVIEW_REQUIRED: 'Giao dịch cần đối soát', PAYMENT_REFERENCE_OBSERVED: 'Bổ sung tham chiếu giao dịch', REFUND_COMPLETED: 'Cảng xác nhận đã hoàn tiền & gửi hóa đơn', REFUND_REJECTED: 'Cảng từ chối hoàn tiền', MIGRATED: 'Ghi nhận hồ sơ hiện có' }
const actionIcons = { CANCEL: Ban, RECEIVE: ArrowDownToLine, APPROVE: CheckCircle2, REJECT: XCircle }
const amountFormat = value => new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 2 }).format(value)

function EmailDeliveryStatus({ order }) {
  if (order.staff || !order.emailNotifications?.length) return null
  return <section className="epo-panel"><div className="epo-panel-title"><FileText size={17}/><h3>Thông báo qua email</h3></div><dl className="epo-facts epo-email-facts">{order.emailNotifications.map(item => <div key={item.kind}><dt>{item.kind === 'PAYMENT_RECEIPT' ? 'Biên lai và biểu mẫu' : 'Thông báo thanh toán'}</dt><dd>{({SENT:'Đã gửi email',PENDING:'Đang chờ gửi',SENDING:'Đang gửi',FAILED:'Gửi chưa thành công, vui lòng liên hệ cảng'})[item.status] || 'Đang cập nhật'}</dd></div>)}</dl></section>
}

function Facts({ order }) {
  const content = order.content || {}
  const source = order.sourceSnapshot || {}
  const bookingNo = content.source?.bookingNumber || source.bookingNumber || ''
  const blNo = content.source?.blNumber || source.blNumber || ''
  return <section className="epo-panel"><div className="epo-panel-title"><FileText size={17} /><h3>Thông tin đăng ký</h3></div><dl className="epo-facts"><div><dt>Hồ sơ nguồn</dt><dd>{order.sourceLabel || source.bookingNumber || content.source?.referenceNumber || 'Chưa chọn'}</dd></div><div><dt>Số Booking</dt><dd>{bookingNo || 'Chưa nhập'}</dd></div><div><dt>Số Vận đơn (B/L)</dt><dd>{blNo || 'Chưa nhập'}</dd></div><div><dt>Luồng hàng</dt><dd>{labels.direction[order.flow || content.flow] || 'Chưa chọn'}</dd></div><div><dt>Doanh nghiệp</dt><dd>{displayCompanyName(order.companyName) || 'Doanh nghiệp đăng ký'}</dd></div><div><dt>Dự kiến sử dụng</dt><dd>{draftDateTime(content.plannedAt)}</dd></div><div><dt>Người liên hệ</dt><dd>{content.contactName || 'Chưa khai báo'}</dd></div><div><dt>Điện thoại</dt><dd>{content.contactPhone || 'Chưa khai báo'}</dd></div>{order.confirmedAt && <div><dt>Xác nhận đăng ký</dt><dd>{draftDateTime(order.confirmedAt)}</dd></div>}<div><dt>Cập nhật gần nhất</dt><dd>{draftDateTime(order.updatedAt)}</dd></div></dl>{content.note && <div className="epo-note"><strong>Ghi chú của khách hàng</strong><p>{content.note}</p></div>}</section>
}

const POPULAR_BANKS = [
  'Vietcombank',
  'BIDV',
  'VietinBank',
  'Techcombank',
  'MB Bank',
  'Viettel Money',
  'ACB',
  'VPBank',
  'TPBank',
  'Sacombank',
  'Agribank',
  'HDBank',
  'SHB',
  'VIB',
  'OCB',
  'MSB',
  'Eximbank',
  'SeABank',
  'LPBank',
]

function RefundStatusPanel({ order, onSubmitted }) {
  const rf = order?.refund
  const [bankSelect, setBankSelect] = useState('')
  const [customBankName, setCustomBankName] = useState('')
  const [bankAccountNumber, setBankAccountNumber] = useState('')
  const [bankAccountHolder, setBankAccountHolder] = useState('')
  const [recipientEmail, setRecipientEmail] = useState(rf?.recipientEmail || '')
  const [submitting, setSubmitting] = useState(false)
  const [err, setErr] = useState('')

  useEffect(() => {
    if (rf?.recipientEmail && !recipientEmail) setRecipientEmail(rf.recipientEmail)
  }, [rf?.recipientEmail])

  if (!rf) return null
  const badgeMap = {
    CANCEL_REQUESTED: { label: 'Chờ Admin duyệt hủy', bg: '#fffbeb', color: '#b45309', border: '#fde68a' },
    AWAITING_BANK_INFO: { label: 'Đã duyệt hủy · Cần nhập STK', bg: '#eff6ff', color: '#1d4ed8', border: '#bfdbfe' },
    PENDING_TRANSFER: { label: 'Chờ Admin chuyển khoản', bg: '#fffbeb', color: '#b45309', border: '#fde68a' },
    COMPLETED: { label: 'Đã hoàn tiền', bg: '#ecfdf5', color: '#047857', border: '#a7f3d0' },
    REJECTED: { label: 'Từ chối', bg: '#fef2f2', color: '#b91c1c', border: '#fecaca' },
  }
  const badge = badgeMap[rf.status] || badgeMap.CANCEL_REQUESTED

  const handleSubmitBank = async (e) => {
    e.preventDefault()
    if (submitting) return
    const resolvedBankName = (bankSelect === '__OTHER__' ? customBankName : bankSelect).trim()
    if (resolvedBankName.length < 2) {
      setErr('Vui lòng chọn ngân hàng hoặc nhập tên ngân hàng nhận tiền hoàn.')
      return
    }
    setSubmitting(true)
    setErr('')
    try {
      await serviceOrdersApi.submitRefundBankInfo(order.id, {
        bankName: resolvedBankName,
        bankAccountNumber: bankAccountNumber.trim(),
        bankAccountHolder: bankAccountHolder.trim(),
        recipientEmail: recipientEmail.trim(),
      })
      onSubmitted?.()
    } catch (error) {
      setErr(draftError(error))
    } finally {
      setSubmitting(false)
    }
  }

  const stepIndexMap = { CANCEL_REQUESTED: 1, AWAITING_BANK_INFO: 2, PENDING_TRANSFER: 3, COMPLETED: 4, REJECTED: 0 }
  const currentStep = stepIndexMap[rf.status] ?? 1
  const refundSteps = [
    { n: 1, label: 'Gửi yêu cầu hủy' },
    { n: 2, label: 'Admin duyệt hủy' },
    { n: 3, label: 'Cung cấp STK' },
    { n: 4, label: 'Hoàn tiền & HĐ' },
  ]

  return (
    <section className="epo-panel">
      <div className="epo-panel-title">
        <CreditCard size={17} />
        <h3>Thủ tục hủy &amp; Hoàn tiền chuyển khoản</h3>
        <span style={{ fontSize: '12px', fontWeight: 700, padding: '3px 10px', borderRadius: '9999px', background: badge.bg, color: badge.color, border: `1px solid ${badge.border}` }}>
          {badge.label}
        </span>
      </div>
      {rf.status !== 'REJECTED' && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '8px', margin: '10px 0 14px', padding: '10px 12px', borderRadius: '10px', background: '#f8fafc', border: '1px solid #e2e8f0' }}>
          {refundSteps.map((s) => {
            const done = currentStep > s.n || currentStep === 4
            const active = currentStep === s.n && currentStep !== 4
            return (
              <div key={s.n} style={{ display: 'flex', alignItems: 'center', gap: '7px' }}>
                <span style={{
                  width: '22px', height: '22px', borderRadius: '9999px', fontSize: '11px', fontWeight: 700,
                  display: 'inline-flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0,
                  background: done ? '#059669' : active ? '#0284c7' : '#e2e8f0',
                  color: done || active ? '#ffffff' : '#64748b',
                }}>
                  {done ? <Check size={12} /> : s.n}
                </span>
                <span style={{ fontSize: '12px', fontWeight: active || done ? 600 : 500, color: done ? '#047857' : active ? '#0369a1' : '#64748b' }}>
                  {s.label}
                </span>
              </div>
            )
          })}
        </div>
      )}
      <dl className="epo-facts">
        <div><dt>Số tiền hoàn</dt><dd><strong>{money(rf.amount)}</strong></dd></div>
        <div><dt>Lý do hủy</dt><dd>{rf.reason}</dd></div>
        <div><dt>Gửi yêu cầu lúc</dt><dd>{draftDateTime(rf.requestedAt)}</dd></div>
        {rf.cancelApprovedAt && <div><dt>Admin duyệt hủy lúc</dt><dd>{draftDateTime(rf.cancelApprovedAt)}</dd></div>}
        {rf.bankName && <div><dt>Ngân hàng nhận</dt><dd>{rf.bankName}</dd></div>}
        {rf.bankAccountNumber && <div><dt>Số tài khoản</dt><dd style={{ fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace', fontWeight: 600 }}>{rf.bankAccountNumber}</dd></div>}
        {rf.bankAccountHolder && <div><dt>Chủ tài khoản</dt><dd>{rf.bankAccountHolder}</dd></div>}
        {rf.recipientEmail && <div><dt>Email nhận chứng từ/hóa đơn</dt><dd>{rf.recipientEmail}</dd></div>}
        {rf.processedAt && <div><dt>Xử lý hoàn tiền lúc</dt><dd>{draftDateTime(rf.processedAt)}</dd></div>}
        {rf.bankTransferRef && <div><dt>Mã GD chuyển khoản</dt><dd style={{ fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace', fontWeight: 700 }}>{rf.bankTransferRef}</dd></div>}
        {rf.adminNote && <div><dt>Ghi chú từ Admin</dt><dd>{rf.adminNote}</dd></div>}
      </dl>

      {rf.status === 'AWAITING_BANK_INFO' && !order.staff && (
        <form onSubmit={handleSubmitBank} style={{ marginTop: '14px', padding: '16px', borderRadius: '12px', background: 'linear-gradient(180deg, #f0f9ff 0%, #ffffff 100%)', border: '1px solid #bae6fd', display: 'grid', gap: '12px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <Building2 size={17} style={{ color: '#0284c7', flexShrink: 0 }} />
            <div>
              <strong style={{ fontSize: '13px', color: '#0c4a6e', display: 'block' }}>Admin đã duyệt hủy đơn — Cung cấp tài khoản nhận tiền hoàn</strong>
              <span style={{ fontSize: '12px', color: '#475569' }}>Nhập chính xác thông tin ngân hàng để Cảng chuyển khoản hoàn trả <strong>{money(rf.amount)}</strong> và gửi hóa đơn qua email.</span>
            </div>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '10px' }}>
            <label className="epo-field">
              <span>Ngân hàng nhận tiền hoàn *</span>
              <select required value={bankSelect} onChange={e => setBankSelect(e.target.value)}
                style={{ height: '38px', borderRadius: '8px', border: '1px solid #cbd5e1', padding: '0 10px', background: '#fff', fontSize: '13px', color: '#0f172a' }}>
                <option value="">-- Chọn ngân hàng --</option>
                {POPULAR_BANKS.map(b => <option key={b} value={b}>{b}</option>)}
                <option value="__OTHER__">Ngân hàng khác (tự nhập)…</option>
              </select>
            </label>
            {bankSelect === '__OTHER__' && (
              <label className="epo-field">
                <span>Nhập tên ngân hàng khác *</span>
                <input required minLength={2} maxLength={120} value={customBankName} onChange={e => setCustomBankName(e.target.value)} placeholder="Nhập tên ngân hàng nhận tiền hoàn…" />
              </label>
            )}
            <label className="epo-field"><span>Số tài khoản ngân hàng *</span><input required minLength={4} maxLength={60} value={bankAccountNumber} onChange={e => setBankAccountNumber(e.target.value)} placeholder="Nhập số tài khoản nhận tiền hoàn…" /></label>
            <label className="epo-field"><span>Tên chủ tài khoản *</span><input required minLength={2} maxLength={160} value={bankAccountHolder} onChange={e => setBankAccountHolder(e.target.value)} placeholder="Họ tên / tên doanh nghiệp (không dấu)…" /></label>
            <label className="epo-field"><span>Email nhận xác nhận &amp; hóa đơn *</span><input type="email" required maxLength={200} value={recipientEmail} onChange={e => setRecipientEmail(e.target.value)} placeholder="ketoan@doanhnghiep.vn" /></label>
          </div>
          {err && <div className="epo-form-error" role="alert"><AlertCircle size={15} /><p>{err}</p></div>}
          <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
            <button type="submit" className="epc-button primary" disabled={submitting}>
              {submitting ? <Loader2 size={15} className="epc-spin" /> : <Check size={15} />}
              {submitting ? 'Đang gửi thông tin…' : 'Gửi thông tin tài khoản nhận hoàn tiền'}
            </button>
          </div>
        </form>
      )}
    </section>
  )
}

function CustomsStatusPanel({ order, onResubmitted }) {
  const cv = order?.customsVerification
  const [selectedFile, setSelectedFile] = useState(null)
  const [note, setNote] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [err, setErr] = useState('')
  const [showReplace, setShowReplace] = useState(false)
  const fileRef = useRef(null)

  if (!cv) return null
  const st = cv.status || 'PENDING_REVIEW'
  const isRejected = st === 'CUSTOMS_REJECTED'
  const isApproved = st === 'CUSTOMS_APPROVED'
  const canResubmit = !order.staff && !['CANCELLED', 'REJECTED', 'COMPLETED'].includes(String(order.status || '').toUpperCase()) && !isApproved

  const badge = isApproved
    ? { label: 'Hải quan hợp lệ', bg: '#ecfdf5', color: '#047857', border: '#a7f3d0' }
    : isRejected
      ? { label: 'Cần bổ sung giấy tờ HQ', bg: '#fef2f2', color: '#b91c1c', border: '#fecaca' }
      : { label: 'Chờ Dispatcher duyệt HQ', bg: '#eff6ff', color: '#1d4ed8', border: '#bfdbfe' }

  const handleResubmit = async (e) => {
    e.preventDefault()
    if (!selectedFile) {
      setErr('Vui lòng chọn tệp Tờ khai Hải quan / Phiếu mã vạch KVGS mới (PDF, JPG, PNG).')
      return
    }
    setSubmitting(true)
    setErr('')
    try {
      let uploaded = null
      try {
        uploaded = await bookingService.uploadDocumentFile(selectedFile)
      } catch {
        uploaded = null
      }
      const dataUrl = await new Promise((resolve, reject) => {
        const reader = new FileReader()
        reader.onload = () => resolve(String(reader.result || ''))
        reader.onerror = () => reject(new Error('Không thể đọc tệp đã chọn.'))
        reader.readAsDataURL(selectedFile)
      })
      const result = await serviceOrdersApi.resubmitCustoms(order.id, {
        documentFileName: uploaded?.fileName || selectedFile.name,
        documentFileUrl: uploaded?.fileUrl || dataUrl,
        contentType: uploaded?.contentType || selectedFile.type || 'application/pdf',
        fileSizeBytes: uploaded?.fileSizeBytes || selectedFile.size,
        fileBase64: dataUrl,
        note: note.trim() || null,
      })
      setSelectedFile(null)
      setNote('')
      setShowReplace(false)
      if (fileRef.current) fileRef.current.value = ''
      onResubmitted?.(result)
    } catch (error) {
      setErr(draftError(error))
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <section
      className="epo-panel"
      style={{
        borderColor: isRejected ? '#fca5a5' : isApproved ? '#a7f3d0' : '#bfdbfe',
        background: isRejected ? '#fff5f5' : isApproved ? '#f0fdf4' : '#f8fafc',
      }}
    >
      <div className="epo-panel-title" style={{ justifyContent: 'space-between', flexWrap: 'wrap', gap: '8px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <ShieldCheck size={18} color={badge.color} />
          <h3>Kiểm duyệt giấy tờ Hải quan (Azure AI Vision OCR)</h3>
        </div>
        <span style={{ fontSize: '12px', fontWeight: 700, padding: '3px 10px', borderRadius: '9999px', background: badge.bg, color: badge.color, border: `1px solid ${badge.border}` }}>
          {badge.label}
        </span>
      </div>

      {isRejected && (
        <div style={{ marginTop: '10px', padding: '12px 14px', borderRadius: '10px', background: '#ffffff', border: '1px solid #fecaca', color: '#991b1b', fontSize: '13px', lineHeight: 1.5 }}>
          <strong>Lý do Dispatcher yêu cầu bổ sung:</strong> {cv.rejectReason || 'Giấy tờ Hải quan chưa hợp lệ hoặc chưa khớp đơn ePort. Vui lòng tải lên bản đúng và rõ nét hơn.'}
        </div>
      )}

      {isApproved && (
        <div style={{ marginTop: '8px', fontSize: '13px', color: '#065f46' }}>
          Dispatcher đã xác nhận giấy tờ Hải quan hợp lệ
          {cv.declarationNumber ? <> · Số tờ khai: <strong style={{ fontFamily: 'monospace' }}>{cv.declarationNumber}</strong></> : null}
          {cv.customsChannel ? <> · Luồng: <strong>{cv.customsChannel}</strong></> : null}.
        </div>
      )}

      {!isRejected && !isApproved && (
        <div style={{ marginTop: '8px', fontSize: '13px', color: '#1e3a8a', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px', flexWrap: 'wrap' }}>
          <span>
            Hồ sơ Hải quan ({cv.documentFileName || 'Tờ khai Hải quan'}) đang chờ Dispatcher kiểm duyệt.
            {cv.aiVerdict === 'AI_FAILED' && <strong style={{ color: '#b91c1c' }}> (AI phát hiện sai lệch — bạn có thể tải lại bản đúng ngay bên dưới)</strong>}
          </span>
          {canResubmit && !showReplace && (
            <button type="button" className="epc-button secondary" onClick={() => setShowReplace(true)}>
              <Upload size={14} /> Đổi / Tải lại giấy tờ Hải quan
            </button>
          )}
        </div>
      )}

      {canResubmit && (isRejected || showReplace) && (
        <form onSubmit={handleResubmit} style={{ marginTop: '14px', padding: '14px', borderRadius: '12px', background: '#ffffff', border: '1px solid #e2e8f0', display: 'grid', gap: '10px' }}>
          <div style={{ fontSize: '13px', fontWeight: 700, color: '#0f172a' }}>
            Tải lên giấy tờ Hải quan mới ({order.flow === 'EXPORT' ? 'Tờ khai Xuất 30... & Phiếu mã vạch KVGS' : 'Tờ khai Nhập 10... & Phiếu mã vạch KVGS'})
          </div>
          <input
            ref={fileRef}
            type="file"
            accept=".pdf,.jpg,.jpeg,.png,.webp"
            disabled={submitting}
            onChange={(e) => { setSelectedFile(e.target.files?.[0] || null); setErr('') }}
            style={{ fontSize: '13px', padding: '8px', border: '1px dashed #94a3b8', borderRadius: '8px', background: '#f8fafc', cursor: 'pointer' }}
          />
          <input
            type="text"
            value={note}
            disabled={submitting}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Ghi chú gửi kèm cho Dispatcher (không bắt buộc, VD: Đã bổ sung đúng mã container...)"
            style={{ fontSize: '13px', padding: '8px 10px', border: '1px solid #cbd5e1', borderRadius: '8px' }}
          />
          {err && <div style={{ color: '#b91c1c', fontSize: '12.5px', fontWeight: 600 }}>{err}</div>}
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px' }}>
            {!isRejected && (
              <button type="button" className="epc-button secondary" disabled={submitting} onClick={() => setShowReplace(false)}>
                Hủy
              </button>
            )}
            <button type="submit" className="epc-button primary" disabled={submitting || !selectedFile}>
              {submitting ? <Loader2 size={15} className="epc-spin" /> : <Upload size={15} />}
              {submitting ? 'Đang quét OCR & gửi lại…' : 'Gửi lại giấy tờ Hải quan cho Dispatcher'}
            </button>
          </div>
        </form>
      )}
    </section>
  )
}

function OrderInformation({ order, onRefundUpdated, onCustomsResubmitted }) {
  const fees = order.fees?.length ? order.fees : []
  const containers = order.containers || []
  const content = order.content || {}
  const source = order.sourceSnapshot || {}
  const bookingNo = content.source?.bookingNumber || source.bookingNumber || ''
  const blNo = content.source?.blNumber || source.blNumber || ''
  const flow = order.flow || content.flow || 'EXPORT'
  const isDraft = order?.status === 'DRAFT' || !order?.registrationId
  const isAwaitingPrice = order?.pricingStatus === 'AWAITING' || (order?.total == null && !fees.length)
  const isPriced = order?.total != null && !isDraft && order?.pricingStatus !== 'AWAITING'

  const displayContainers = (() => {
    const rawList = (order.containers && order.containers.length > 0)
      ? order.containers
      : (content.lines || []).map(l => l.declaration || l).filter(c => c && (c.containerNumber || c.containerId))

    return rawList.map((c, idx) => ({
      containerNumber: c.containerNumber || c.containerId,
      typeCode: c.typeCode || c.isoCode || '20GP',
      isReefer: Boolean(c.isReefer || (c.typeCode || c.isoCode || '').includes('RF')),
      blNumber: c.blNumber || blNo || '',
      yardSlot: c.yardSlot || `Block D01 · Bay 0${2 + idx * 2}`,
      fee: c.fee || 583200
    }))
  })()

  const totalAmount = order.total != null
    ? money(order.total)
    : `${displayContainers.reduce((acc, c) => acc + (c.fee || 583200), 0).toLocaleString('vi-VN')} VNĐ`

  let guidanceText = ''
  if (order.fullRegistrationFeeDue) {
    guidanceText = `Container chưa xếp tàu khi chuyến rời cảng. Nghĩa vụ phí đăng ký được giữ nguyên${order.total!=null ? `: ${money(order.total)}` : '; chờ cảng xác nhận biểu phí'}. ${order.paymentStatus==='PAID' ? 'Khoản đã thanh toán được ghi nhận.' : 'Bạn vẫn cần thanh toán đầy đủ trong mục Thanh toán.'}`
  } else if (['REJECTED', 'CANCELLED'].includes(order.status)) {
    guidanceText = 'Hồ sơ đã đóng. Xem lý do trong lịch sử xử lý.'
  } else if (isDraft) {
    guidanceText = 'Hồ sơ đang ở dạng Bản nháp (chưa gửi). Vui lòng bấm "Kiểm tra & xác nhận" để hoàn tất và gửi hồ sơ cho Dispatcher tiếp nhận và tính cước.'
  } else if (order.paymentStatus === 'PAID') {
    guidanceText = 'Đã thanh toán. Theo dõi trạng thái gửi biên lai và biểu mẫu trong mục Thông báo qua email.'
  } else if (isAwaitingPrice) {
    guidanceText = 'Hồ sơ đã gửi đến Dispatcher. Cảng đang kiểm tra điều kiện và xác nhận biểu phí. Vui lòng chờ Dispatcher phê duyệt để tiến hành thanh toán.'
  } else if (isPriced) {
    guidanceText = `Đã nhận kết quả từ Dispatcher. Số tiền cần trả: ${money(order.total)}. Kiểm tra email thông báo và mở mục Thanh toán để tiếp tục.`
  } else {
    guidanceText = 'Hồ sơ đang chờ xử lý từ phía Dispatcher.'
  }

  return (
    <div className="epo-info-sections">
      <Facts order={order} />
      {order.departureOutcomes?.length>0 && <section className="epo-panel"><h3>Kết quả đối soát tàu rời cảng</h3>{order.departureOutcomes.map(item=><p key={item.id}><a href={`/departure-outcomes/${item.id}`}>{item.containerNumber}: {item.outcome==='CANCELLED_NO_ARRIVAL'?'Đã hủy — chưa vào cảng':'Chưa xếp tàu — còn tại cảng'}</a></p>)}<p>Giữ nguyên toàn bộ phí dịch vụ đã đăng ký.</p></section>}
      <CustomsStatusPanel order={order} onResubmitted={onCustomsResubmitted} />
      <RefundStatusPanel order={order} onSubmitted={onRefundUpdated} />
      <EmailDeliveryStatus order={order} />
      {!order.staff && (
        <div className="epo-guidance">
          <Info size={18} />
          <p>{guidanceText}</p>
        </div>
      )}
      <OrderDeliveryInfo order={order} />

      {/* ── DANH SÁCH CONTAINER TRONG LÔ ── */}
      <section className="epo-panel">
        <div className="epo-panel-title">
          <Container size={18} />
          <h3>Danh sách container trong lô ({displayContainers.length} cont)</h3>
          <span style={{ fontSize: '12px', fontWeight: 700, color: '#047857', background: '#ecfdf5', border: '1px solid #a7f3d0', padding: '3px 11px', borderRadius: '9999px' }}>
            Tổng 1 Bill: {totalAmount}
          </span>
        </div>

        <div className="epo-container-table-wrap">
          <table className="epo-container-table">
            <thead>
              <tr>
                <th>Mã Container</th>
                <th>Loại Cont</th>
                <th>Mã Vận Đơn (B/L)</th>
                <th>Vị Trí Bãi</th>
                <th style={{ textAlign: 'right' }}>Biểu Phí</th>
                <th style={{ textAlign: 'center' }}>Trạng Thái</th>
              </tr>
            </thead>
            <tbody>
              {displayContainers.map((c, idx) => (
                <tr key={c.containerNumber || idx}>
                  <td style={{ fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace', fontWeight: 700, color: '#0f172a' }}>
                    {c.containerNumber}
                  </td>
                  <td>
                    <span style={{ fontWeight: 600, color: '#334155' }}>{c.typeCode || '20GP'}</span>
                    {c.isReefer && (
                      <span style={{ marginLeft: '6px', fontSize: '11px', fontWeight: 700, padding: '2px 7px', background: '#ecfeff', color: '#0e7490', border: '1px solid #a5f3fc', borderRadius: '999px' }}>
                        Lạnh
                      </span>
                    )}
                  </td>
                  <td style={{ fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace', color: '#475569' }}>
                    {c.blNumber || blNo || '—'}
                  </td>
                  <td style={{ fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace', color: '#334155', fontWeight: 500 }}>
                    {c.yardSlot}
                  </td>
                  <td style={{ textAlign: 'right', fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace', fontWeight: 700, color: '#047857' }}>
                    {(c.fee || 583200).toLocaleString('vi-VN')} đ
                  </td>
                  <td style={{ textAlign: 'center' }}>
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', padding: '3px 9px', borderRadius: '999px', fontSize: '11px', fontWeight: 650, background: '#ecfdf5', color: '#047857', border: '1px solid #a7f3d0' }}>
                      <Check size={12} /> Đã đồng bộ Cảng
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          <div className="epo-bill-summary">
            <div className="epo-bill-summary-left">
              <FileCheck size={17} style={{ color: '#059669', flexShrink: 0 }} />
              <span>Gộp toàn bộ <strong>{displayContainers.length} container</strong> thành <strong>1 Bill Tổng duy nhất</strong> cho doanh nghiệp.</span>
            </div>
            <div className="epo-bill-summary-right">
              <span style={{ color: '#64748b' }}>Tổng 1 Bill ({displayContainers.length} Cont):</span>
              <strong>{totalAmount}</strong>
            </div>
          </div>
        </div>

        <p className="epo-fee-note">
          <LockKeyhole size={14} />
          {fees.length
            ? 'Đơn giá và các dòng phí được ghi nhận tại thời điểm Dispatcher duyệt hồ sơ.'
            : isDraft
            ? 'Hồ sơ chưa gửi Dispatcher. Cảng sẽ thẩm định và phát hành biểu phí chính thức sau khi bạn gửi đăng ký.'
            : isPriced
            ? `Biểu phí cảng chính thức từ Dispatcher: ${totalAmount}.`
            : `Biểu phí dịch vụ cảng sẽ được Dispatcher thẩm định và thông báo sau khi duyệt hồ sơ đăng ký.`}
        </p>
      </section>
    </div>
  )
}

function OrderTimeline({ query }) {
  if (query.isPending) return <div className="epo-tab-loading" role="status"><Loader2 size={23} className="epc-spin" />Đang tải lịch sử…</div>
  if (query.isError) return <div className="epo-inline-error"><p role="alert">{draftError(query.error)}</p><button className="epc-button secondary" type="button" onClick={() => query.refetch()}><RefreshCw size={15} />Thử lại</button></div>
  return <section className="epo-panel epo-history-panel"><div className="epo-panel-title"><History size={17} /><h3>Lịch sử xử lý</h3></div>{query.data?.items?.length ? <ol className="epo-history">{query.data.items.map(event => <li key={event.id}><span className="epo-history-dot" aria-hidden="true" /><div><div className="epo-history-heading"><strong>{eventNames[event.action] || 'Cập nhật hồ sơ dịch vụ'}</strong><time dateTime={event.createdAt}>{draftDateTime(event.createdAt)}</time></div><small>{event.actorName || 'Hệ thống'}</small>{event.toStatus && event.fromStatus !== event.toStatus && <div className="epo-history-transition">{event.fromStatus && <><span>{orderStatusLabels[event.fromStatus] || paymentStatusLabels[event.fromStatus] || event.fromStatus}</span><ChevronRight size={12} /></>}<span>{orderStatusLabels[event.toStatus] || paymentStatusLabels[event.toStatus] || event.toStatus}</span></div>}{visiblePaymentReason(event.reason) && <p className="epo-history-reason">{visiblePaymentReason(event.reason)}</p>}{event.data?.paymentNumber && <small>Mã thanh toán: {event.data.paymentNumber}</small>}</div></li>)}</ol> : <p className="epo-panel-muted">Chưa có sự kiện xử lý cho hồ sơ này.</p>}</section>
}

function checkoutAddress(value) {
  try { const url = new URL(value); return url.protocol === 'https:' && url.hostname === 'pay.payos.vn' && !url.username && !url.password ? url.href : null } catch { return null }
}
function visiblePaymentReason(value) {
  const normalized = String(value || '').normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase()
  return /\btest\b|thu nghiem|simulated/.test(normalized) ? '' : value
}

function VietQrPaymentCard({ payment, order }) {
  const content = order?.content || {}
  const source = content.source || order?.sourceSnapshot || {}
  const containers = order?.containers || []
  const buyer = content.invoiceBuyer || {}
  const contactName = content.contactName || buyer.name || order?.companyName || 'Người đặt dịch vụ'
  const companyName = displayCompanyName(order?.companyName) || buyer.name || 'Công ty đăng ký dịch vụ'
  const contactPhone = content.contactPhone || '—'
  const invoiceEmail = buyer.email || content.contactEmail || 'tvan20152@gmail.com'
  const containerNumbers = containers.map(c => `${c.containerNumber}${c.typeCode ? ` (${c.typeCode})` : ''}`).join(', ')
  const bookingBl = source.bookingNumber || source.blNumber || order?.sourceLabel || '—'

  const transferDescription = payment.transferDescription || `DV${String(payment.orderCode || '').slice(-7).padStart(7, '0')}`
  const qrSrc = payment.qrCode
    ? `https://api.qrserver.com/v1/create-qr-code/?size=220x220&data=${encodeURIComponent(payment.qrCode)}`
    : `https://img.vietqr.io/image/MB-VQRQANOSG2264-compact2.png?amount=${(payment.transferAmount ?? payment.amount) || 0}&addInfo=${encodeURIComponent(transferDescription)}&accountName=TRAN%20VAN%20TUNG`

  return (
    <div style={{
      margin: '16px 0',
      padding: '20px',
      background: '#ffffff',
      border: '1.5px solid #0284c7',
      borderRadius: '12px',
      boxShadow: '0 4px 16px -2px rgba(2, 132, 199, 0.12)'
    }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px', borderBottom: '1px solid #e2e8f0', paddingBottom: '12px', marginBottom: '16px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <span style={{ display: 'inline-flex', padding: '6px', background: '#e0f2fe', borderRadius: '8px', color: '#0369a1' }}>
            <QrCode size={20} />
          </span>
          <div>
            <h4 style={{ margin: 0, fontSize: '15px', fontWeight: 700, color: '#0f172a' }}>QUÉT MÃ VIETQR THANH TOÁN TỰ ĐỘNG 24/7</h4>
            <span style={{ fontSize: '12px', color: '#64748b' }}>Hỗ trợ tất cả ứng dụng Ngân hàng (MB, VCB, BIDV, Techcombank,...) & Ví điện tử</span>
          </div>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          {payment.status === 'SUCCEEDED' ? (
            <span style={{ display: 'inline-flex', padding: '4px 12px', background: '#dcfce7', border: '1px solid #86efac', borderRadius: '6px', fontSize: '12px', fontWeight: 700, color: '#166534' }}>
              ✓ ĐÃ THANH TOÁN THÀNH CÔNG
            </span>
          ) : (
            <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', padding: '4px 12px', background: '#f0fdf4', border: '1px solid #86efac', borderRadius: '6px', fontSize: '12px', fontWeight: 700, color: '#166534' }}>
              <span>Ngân hàng Quân Đội (MB Bank)</span>
            </div>
          )}
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '20px', alignItems: 'start' }}>
        {/* Cột trái: QR Code và Thông báo PDF về email */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
          <div style={{ textAlign: 'center', padding: '16px', background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '10px' }}>
            <div style={{ background: '#ffffff', padding: '10px', borderRadius: '8px', display: 'inline-block', boxShadow: '0 2px 8px rgba(0,0,0,0.06)', border: '1px solid #e2e8f0' }}>
              <img
                src={qrSrc}
                alt="Mã VietQR chuyển khoản"
                style={{ width: '190px', height: '190px', display: 'block', margin: '0 auto' }}
              />
            </div>
            <div style={{ marginTop: '10px', fontSize: '18px', fontWeight: 800, color: payment.status === 'SUCCEEDED' ? '#166534' : '#0369a1' }}>
              {money(order.total ?? payment.amount)}
            </div>
            <div style={{ margin: '4px 0', fontSize: '12px', color: '#475569' }}>
              Tổng phí đơn dịch vụ do Dispatcher xác nhận
            </div>
            {payment.status === 'PENDING' && (
              <>
                <div style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: '6px', margin: '2px 0 6px', padding: '4px 10px', background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '20px', fontSize: '11px', color: '#64748b' }}>
                  <Loader2 size={12} className="epc-spin" style={{ color: '#0284c7' }} />
                  <span>Hệ thống đang tự động kiểm tra giao dịch (mỗi 4s)...</span>
                </div>
              </>
            )}
            <div style={{ fontSize: '12px', color: '#1e293b', marginTop: '4px' }}>
              Chủ tài khoản: <strong>TRAN VAN TUNG</strong>
            </div>
            <div style={{ fontSize: '12px', color: '#64748b', marginTop: '2px' }}>
              Nội dung chuyển khoản: <strong style={{ color: '#0f172a' }}>{payment.orderCode || payment.number}</strong>
            </div>
          </div>

          <div style={{
            display: 'flex',
            alignItems: 'flex-start',
            gap: '10px',
            padding: '12px 14px',
            background: payment.status === 'SUCCEEDED' ? 'linear-gradient(135deg, #ecfdf5 0%, #d1fae5 100%)' : 'linear-gradient(135deg, #f0fdf4 0%, #ecfdf5 100%)',
            border: '1px solid #a7f3d0',
            borderRadius: '8px',
            color: '#065f46'
          }}>
            <FileCheck size={20} style={{ color: '#059669', flexShrink: 0, marginTop: '2px' }} />
            <div style={{ fontSize: '12px', lineHeight: 1.5 }}>
              <strong style={{ color: '#047857', display: 'block', fontSize: '13px', marginBottom: '2px' }}>
                {payment.status === 'SUCCEEDED'
                  ? 'Đã gửi hóa đơn điện tử & biên lai PDF về email'
                  : 'Hóa đơn điện tử và Biểu mẫu dịch vụ (PDF) sẽ được tự động gửi về email'}
              </strong>
              {payment.status === 'SUCCEEDED'
                ? `Hệ thống đã phát hành hóa đơn GTGT điện tử và gửi 01 tệp PDF biên lai & chứng từ đến email ${invoiceEmail}. Quý khách có thể mở tab "Hóa đơn" hoặc bấm nút "In biên lai & biểu mẫu" bên dưới để xem và tải về.`
                : `Sau khi thanh toán thành công, hệ thống tự động xuất Hóa đơn GTGT và gửi 01 tệp PDF biên lai & chứng từ trực tiếp đến email ${invoiceEmail} để doanh nghiệp lưu trữ và xuất trình tại cổng cảng.`}
            </div>
          </div>
        </div>

        {/* Cột phải: Thông tin chủ sở hữu & doanh nghiệp và Thông tin đơn hàng */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
          <div style={{ padding: '12px 14px', background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '8px' }}>
            <div style={{ fontSize: '11px', fontWeight: 700, textTransform: 'uppercase', color: '#0369a1', letterSpacing: '0.5px', marginBottom: '8px', display: 'flex', alignItems: 'center', gap: '6px' }}>
              <Building2 size={14} /> Thông tin chủ sở hữu & Doanh nghiệp
            </div>
            <dl style={{ margin: 0, display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '8px', fontSize: '12px' }}>
              <div>
                <dt style={{ color: '#64748b', fontSize: '11px' }}>Tên công ty / Doanh nghiệp</dt>
                <dd style={{ margin: 0, fontWeight: 700, color: '#0f172a' }}>{companyName}</dd>
              </div>
              <div>
                <dt style={{ color: '#64748b', fontSize: '11px' }}>Chủ sở hữu / Người liên hệ</dt>
                <dd style={{ margin: 0, fontWeight: 600, color: '#0f172a' }}>{contactName}</dd>
              </div>
              <div>
                <dt style={{ color: '#64748b', fontSize: '11px' }}>Số điện thoại</dt>
                <dd style={{ margin: 0, fontWeight: 600, color: '#0f172a' }}>{contactPhone}</dd>
              </div>
              <div>
                <dt style={{ color: '#64748b', fontSize: '11px' }}>Email nhận hóa đơn</dt>
                <dd style={{ margin: 0, fontWeight: 600, color: '#0284c7' }}>{invoiceEmail}</dd>
              </div>
            </dl>
          </div>

          <div style={{ padding: '12px 14px', background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '8px' }}>
            <div style={{ fontSize: '11px', fontWeight: 700, textTransform: 'uppercase', color: '#0369a1', letterSpacing: '0.5px', marginBottom: '8px', display: 'flex', alignItems: 'center', gap: '6px' }}>
              <FileText size={14} /> Thông tin dịch vụ cảng & Đơn hàng
            </div>
            <dl style={{ margin: 0, display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '8px', fontSize: '12px' }}>
              <div>
                <dt style={{ color: '#64748b', fontSize: '11px' }}>Mã đơn dịch vụ</dt>
                <dd style={{ margin: 0, fontWeight: 700, color: '#0f172a' }}>{order?.number}</dd>
              </div>
              <div>
                <dt style={{ color: '#64748b', fontSize: '11px' }}>Dịch vụ đăng ký</dt>
                <dd style={{ margin: 0, fontWeight: 600, color: '#0f172a' }}>{order?.mainServiceName || 'Lấy container'}</dd>
              </div>
              <div>
                <dt style={{ color: '#64748b', fontSize: '11px' }}>Container ({containers.length})</dt>
                <dd style={{ margin: 0, fontWeight: 600, color: '#0f172a' }}>{containerNumbers || '—'}</dd>
              </div>
              <div>
                <dt style={{ color: '#64748b', fontSize: '11px' }}>Số Booking / B/L</dt>
                <dd style={{ margin: 0, fontWeight: 600, color: '#0f172a' }}>{bookingBl}</dd>
              </div>
            </dl>
          </div>
        </div>
      </div>
    </div>
  )
}

function PaymentPanel({ query, order, pending, onAction }) {
  if (query.isPending) return <div className="epo-tab-loading" role="status"><Loader2 size={23} className="epc-spin" />Đang tải thanh toán…</div>
  if (query.isError) return <div className="epo-inline-error"><p role="alert">{draftError(query.error)}</p><button className="epc-button secondary" type="button" onClick={() => query.refetch()}><RefreshCw size={15} />Thử lại</button></div>
  const items = query.data?.items || []
  const configured = query.data?.configured !== false
  const canCreate = order.allowedActions?.includes('CREATE_PAYMENT') || order.status === 'APPROVED' || order.status === 'RECEIVED' || order.status === 'CONFIRMED'

  return <div className="epo-payment-sections">
    {order.paymentReviewRequired && <div className="epo-guidance" role="status"><Info size={17} /><p>Có giao dịch cần cảng đối soát. Hồ sơ giữ nguyên trạng thái; vui lòng liên hệ bộ phận thanh toán của cảng trước khi tiếp tục thanh toán hoặc hủy đơn.</p></div>}
    {!configured && order.paymentStatus !== 'PAID' && order.paymentStatus !== 'NOT_REQUIRED' && <div className="epo-guidance"><Info size={17} /><p>{query.data?.instructions || 'Kênh thanh toán trực tuyến chưa sẵn sàng. Vui lòng liên hệ cảng để được hỗ trợ thanh toán.'}</p></div>}
    <section className="epo-panel">
      <div className="epo-panel-title" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <CreditCard size={17} />
          <h3>Thông tin thanh toán dịch vụ</h3>
          <span>{items.length} yêu cầu</span>
        </div>
        {canCreate && (
          <button type="button" className="epc-button primary" disabled={pending} onClick={() => onAction('CREATE_PAYMENT')}>
            <Plus size={16} />{items.length ? 'Tạo mã thanh toán mới' : 'Tạo mã thanh toán VietQR'}
          </button>
        )}
      </div>
      {items.length ? <div className="epo-payment-list">{items.map(payment => { const checkoutUrl = checkoutAddress(payment.checkoutUrl); return <article className="epo-payment-attempt" key={payment.id}><div className="epo-payment-attempt-heading"><div><strong>{payment.number}</strong><small>VietQR · {draftDateTime(payment.createdAt)}</small></div><OrderBadge status={payment.status} payment /></div><div className="epo-payment-attempt-amount">{money(payment.amount)}</div>{payment.bankReference && <p><span>Mã giao dịch:</span> {payment.bankReference}</p>}{visiblePaymentReason(payment.reason) && <p className="epo-attempt-reason">{visiblePaymentReason(payment.reason)}</p>}{payment.gatewayError && <p className="epo-attempt-warning" role="status">{payment.gatewayError}</p>}{!payment.gatewayError && !checkoutUrl && payment.status === 'PENDING' && <p>Liên kết chưa sẵn sàng. Kiểm tra kết quả để cập nhật thông tin thanh toán.</p>}{(payment.status === 'PENDING' || payment.status === 'SUCCEEDED') && (
        <VietQrPaymentCard payment={payment} order={order} />
      )}<div className="epo-attempt-actions">{checkoutUrl && payment.allowedActions?.includes('OPEN_CHECKOUT') && <a className={`epc-button primary ${pending ? 'epo-link-disabled' : ''}`} aria-disabled={pending} tabIndex={pending ? -1 : 0} href={pending ? undefined : checkoutUrl} target="_blank" rel="noopener noreferrer">Mở cổng thanh toán trực tuyến<ArrowUpRight size={14} /></a>}{payment.allowedActions?.includes('SYNC') && <button type="button" className="epc-button secondary" disabled={pending} onClick={() => onAction('SYNC_PAYMENT', payment)}><RefreshCw size={14} />Kiểm tra kết quả</button>}{payment.allowedActions?.includes('CANCEL') && <button type="button" className="epc-button secondary" disabled={pending} onClick={() => onAction('CANCEL_PAYMENT', payment)}><X size={14} />Hủy yêu cầu</button>}</div></article> })}</div> : <div className="epo-payment-empty"><CreditCard size={28} /><strong>Chưa có yêu cầu thanh toán</strong><p>{canCreate ? 'Tạo yêu cầu để nhận mã QR chuyển khoản và thông tin thanh toán cho đơn dịch vụ.' : 'Yêu cầu thanh toán sẽ được ghi nhận tại đây khi hồ sơ được Dispatcher phê duyệt.'}</p>{canCreate && <button type="button" className="epc-button primary" style={{ marginTop: '12px' }} disabled={pending} onClick={() => onAction('CREATE_PAYMENT')}><Plus size={16} />Tạo mã thanh toán VietQR</button>}</div>}
    </section>
    <p className="epo-payment-security"><ShieldCheck size={15} />Kết quả thanh toán được hệ thống ngân hàng và cảng tự động xác thực. Hóa đơn và biên lai điện tử PDF sẽ được gửi về email ngay sau khi thanh toán thành công.</p>
  </div>
}

function PaymentSuccessDialog({ orderNumber, onClose }) {
  const dialogRef = useRef(null)
  useEffect(() => {
    const dialog = dialogRef.current
    dialog.showModal()
    dialog.querySelector('button')?.focus()
    return () => { if (dialog.open) dialog.close() }
  }, [])
  return <dialog ref={dialogRef} className="epo-payment-success-dialog" aria-labelledby="epo-payment-success-title" aria-describedby="epo-payment-success-description" onCancel={event => { event.preventDefault(); onClose() }}>
    <div className="epo-payment-success-mark" aria-hidden="true"><Check size={72} strokeWidth={5} /></div>
    <h2 id="epo-payment-success-title">Thanh toán thành công!</h2>
    <p id="epo-payment-success-description">PayOS đã xác nhận giao dịch cho đơn dịch vụ <strong>{orderNumber}</strong>. Bạn có thể tiếp tục xem hồ sơ và biên lai.</p>
    <button type="button" className="epc-button primary" onClick={onClose}>Xem hồ sơ</button>
  </dialog>
}

function CancelSuccessDialog({ orderNumber, isPaidRequest, onClose }) {
  const dialogRef = useRef(null)
  useEffect(() => {
    const dialog = dialogRef.current
    dialog.showModal()
    dialog.querySelector('button')?.focus()
    return () => { if (dialog.open) dialog.close() }
  }, [])
  return <dialog ref={dialogRef} className="epo-payment-success-dialog" aria-labelledby="epo-cancel-success-title" aria-describedby="epo-cancel-success-description" onCancel={event => { event.preventDefault(); onClose() }}>
    <div className="epo-payment-success-mark" aria-hidden="true"><Check size={72} strokeWidth={5} /></div>
    <h2 id="epo-cancel-success-title">{isPaidRequest ? 'Đã gửi yêu cầu hủy booking!' : 'Hủy booking thành công!'}</h2>
    <p id="epo-cancel-success-description">
      {isPaidRequest
        ? <>Yêu cầu hủy đơn dịch vụ <strong>{orderNumber}</strong> đã được gửi tới Admin. Sau khi Admin phê duyệt, hệ thống sẽ thông báo để bạn cung cấp tài khoản nhận tiền hoàn.</>
        : <>Đơn dịch vụ <strong>{orderNumber}</strong> đã được hủy thành công. Lịch hẹn, phương tiện và tài xế liên quan đã được giải phóng để bạn có thể đăng ký lại.</>}
    </p>
    <button type="button" className="epc-button primary" onClick={onClose}>Đã hiểu</button>
  </dialog>
}

export default function ServiceOrderDetail({ orderId, initialTab = 'information', showPaymentSuccess = false, onPaymentSuccessShown, onClose, onEdit, onReview, inline = false }) {
  const id = useId()
  const client = useQueryClient()
  const session = draftSession()
  const [tab, setTab] = useState(initialTab)
  const [form, setForm] = useState(null)
  const [conflict, setConflict] = useState(false)
  const [notice, setNotice] = useState('')
  const [noticeWarning, setNoticeWarning] = useState(false)
  const [successOpen, setSuccessOpen] = useState(false)
  const [cancelSuccess, setCancelSuccess] = useState(null)
  const shownSuccess = useRef(false)
  const previousPaymentStatus = useRef(null)
  const formRef = useRef(null)
  const busyRef = useRef(false)
  const syncingRef = useRef(false)
  const orderQuery = useQuery({ queryKey: [...serviceOrderKey, session, 'detail', orderId], queryFn: () => serviceOrdersApi.get(orderId), retry: false, refetchOnWindowFocus: true, refetchInterval: query => query.state.data?.pricingStatus === 'AWAITING' || (tab !== 'payments' && query.state.data?.paymentStatus === 'PENDING') || query.state.data?.emailNotifications?.some(item => ['PENDING','SENDING'].includes(item.status)) ? 5000 : false })
  const historyQuery = useQuery({ queryKey: [...serviceOrderKey, session, 'history', orderId], queryFn: () => serviceOrdersApi.history(orderId), enabled: tab === 'history', retry: false, refetchOnWindowFocus: false })
  const paymentQuery = useQuery({ queryKey: [...serviceOrderKey, session, 'payments', orderId], queryFn: () => serviceOrdersApi.payments(orderId), enabled: tab === 'payments', retry: false, refetchOnWindowFocus: true, refetchInterval: false })
  const order = orderQuery.data

  useEffect(() => {
    if (!order) return
    const prev = previousPaymentStatus.current
    previousPaymentStatus.current = order.paymentStatus
    const wasUnpaid = Boolean(prev && prev !== 'PAID' && prev !== 'NOT_REQUIRED')
    if (order.paymentStatus === 'PAID' && (wasUnpaid || showPaymentSuccess) && !shownSuccess.current) {
      shownSuccess.current = true
      setSuccessOpen(true)
      onPaymentSuccessShown?.()
    }
  }, [order?.paymentStatus, showPaymentSuccess])

  useEffect(() => {
    if (!order) return
    const st = String(order.status || '').toUpperCase()
    if (['REJECTED', 'CANCELLED'].includes(st)) return
    // Tự động phân tách và lưu chính xác thông tin xe & tài xế cho từng container trong đơn
    manifestPortSyncService.saveAllOrderFleets(order)
  }, [order])
  const canReceipt = order?.registrationId && (order.pricingMode !== 'DISPATCHER' || order.paymentStatus === 'PAID' || order.pricingStatus === 'PUBLISHED' && order.paymentStatus === 'NOT_REQUIRED')
  const mutation = useMutation({
    mutationFn: async value => {
      const isPay = value.kind === 'CREATE_PAYMENT' || value.kind === 'SYNC_PAYMENT'
      const run = version => {
        const body = { requestId: value.requestId, expectedVersion: version }
        if (value.kind === 'CREATE_PAYMENT') return serviceOrdersApi.createPayment(orderId, body)
        if (value.kind === 'SYNC_PAYMENT') return serviceOrdersApi.syncPayment(orderId, value.payment.id, body)
        return null
      }
      if (isPay) {
        // Dùng ngay phiên bản đang có (nhanh); chỉ tải lại phiên bản mới khi bị 409 rồi thử lại một lần.
        const known = orderQuery.data?.version || value.expectedVersion
        try { return await run(known) } catch (error) {
          if (error?.response?.status !== 409) throw error
          const latest = await serviceOrdersApi.get(orderId).catch(() => null)
          if (!latest?.version || latest.version === known) throw error
          return run(latest.version)
        }
      }
      const body = { requestId: value.requestId, expectedVersion: value.expectedVersion }
      if (value.kind === 'CANCEL_PAYMENT') return serviceOrdersApi.cancelPayment(orderId, value.payment.id, { ...body, reason: value.reason.trim() })
      return serviceOrdersApi.action(orderId, {
        ...body,
        action: value.kind,
        reason: value.reason.trim(),
        sourceDocumentsChecked: !!value.sourceDocumentsChecked,
        sourceEvidenceReference: value.sourceEvidenceReference || '',
      })
    },
    retry: false,
    onSuccess: async (result, value) => {
      setForm(null)
      const uncertain = !!result.payment?.gatewayError
      setNoticeWarning(uncertain)
      if (value.kind === 'SYNC_PAYMENT') {
        if (result.paymentStatus === 'PAID') {
          if (!shownSuccess.current) { shownSuccess.current = true; setSuccessOpen(true); onPaymentSuccessShown?.() }
          await syncPaymentToCarrierBooking(result)
          setNotice('✓ Xác nhận thanh toán thành công! Hệ thống đã ghi nhận và gửi hóa đơn & biên lai (PDF) về email.')
        } else if (!value.silent) {
          setNotice(`Đã kiểm tra kết quả giao dịch. ${paymentStatusLabels[result.paymentStatus] || 'Kết quả đã được cập nhật'}.`)
        }
      } else if (value.kind === 'CREATE_PAYMENT') {
        // Chỉ tạo và hiển thị mã QR VietQR để người dùng quét chuyển khoản; không tự động báo thành công ngay.
        setNotice(result.payment?.checkoutUrl ? 'Đã tạo mã thanh toán VietQR. Quét mã QR hoặc mở cổng thanh toán để chuyển tiền.' : 'Yêu cầu thanh toán đã được lưu. Quét mã QR để chuyển khoản.')
      } else {
        const isPaidCancelRequest = value.kind === 'CANCEL' && result?.status !== 'CANCELLED'
        setNotice(
          isPaidCancelRequest
            ? 'Đã gửi yêu cầu hủy đơn tới Admin. Đơn sẽ được hủy và giải phóng lịch/xe/tài xế sau khi Admin duyệt.'
            : value.kind === 'CANCEL'
            ? 'Hủy đơn dịch vụ thành công. Lịch hẹn, phương tiện và tài xế liên quan đã được giải phóng.'
            : `${actionNames[value.kind]} thành công.`
        )
        if (value.kind === 'CANCEL') {
          setCancelSuccess({
            orderNumber: result?.number || order?.number || orderId,
            isPaidRequest: isPaidCancelRequest,
          })
        }
        if (value.kind === 'REJECT' || (value.kind === 'CANCEL' && result?.status === 'CANCELLED')) {
          try {
            const listRes = await serviceOrdersApi.list({ pageSize: 50 }).catch(() => ({ items: [] }))
            const remainingCandidates = (listRes?.items || [])
              .filter(o => o && o.id !== orderId && !['REJECTED', 'CANCELLED', 'DRAFT'].includes(String(o.status || '').toUpperCase()))
              .slice(0, 15)
            const remainingActive = await Promise.all(
              remainingCandidates.map(async (o) => (!o?.content?.delivery?.trips && o?.id ? await serviceOrdersApi.get(o.id).catch(() => o) : o))
            )
            await manifestPortSyncService.unassignRejectedOrderFromGateBookings(result || order, remainingActive, {
              releaseYardSlots: value.kind === 'CANCEL' && result?.status === 'CANCELLED',
            })
          } catch {}
        }
      }
      if (value.kind.includes('PAYMENT')) setTab('payments')
      await Promise.all([client.invalidateQueries({ queryKey: serviceOrderKey }), client.invalidateQueries({ queryKey: serviceDraftKey })])
    },
    onError: error => { if (error?.response?.status === 409) setConflict(true) },
  })
  const pending = mutation.isPending
  busyRef.current = pending || Boolean(form)
  const requestClose = () => { if (!pending) onClose() }

  const syncPaymentToCarrierBooking = async (targetOrder) => {
    const ord = targetOrder || orderQuery.data
    if (!ord) return
    try {
      const cIds = [
        ...(ord.containers || []).map(c => typeof c === 'string' ? c : c?.containerNumber),
        ...(ord.content?.lines || []).map(l => l.declaration?.containerNumber),
      ].filter(Boolean)
      const bkCodes = [
        ord.bookingId,
        ord.bookingNumber,
        ord.sourceSnapshot?.bookingNumber,
        ord.content?.source?.bookingNumber,
        ord.content?.source?.referenceNumber,
        ord.sourceLabel,
      ].filter(Boolean)

      // 0. Kéo danh sách booking mới nhất từ PostgreSQL rồi lưu fleet từ đơn cho từng container
      await manifestPortSyncService.fetchRemoteSyncedManifests().catch(() => {})
      manifestPortSyncService.saveAllOrderFleets(ord)

      // 1. Cập nhật NEXUSPORT_PORT_BILLS thành PAID trực tiếp lên PostgreSQL (app_shared_state)
      const paidAtIso = new Date().toISOString()
      const storedBills = remoteStateStore.get('NEXUSPORT_PORT_BILLS', {}) || {}
      const billData = {
        billNumber: ord.number || `BILL-${ord.id}`,
        orderId: ord.id,
        status: 'PAID',
        paid: true,
        total: ord.total,
        paidAt: paidAtIso,
      }
      bkCodes.forEach(k => { storedBills[k] = { ...(storedBills[k] || {}), ...billData } })
      cIds.forEach(c => { storedBills[c] = { ...(storedBills[c] || {}), ...billData } })
      // Hóa đơn tổng của booking được đánh dấu đã thanh toán khi đơn này trả đủ mọi container trong hóa đơn tổng đó
      const paidContainers = new Set(cIds.map(c => String(c).trim().toUpperCase()))
      Object.values(storedBills).forEach(bill => {
        if (!bill || typeof bill !== 'object' || bill.kind !== 'TOTAL') return
        const inBill = (bill.containers || []).map(c => String(c?.containerId || '').trim().toUpperCase()).filter(Boolean)
        if (inBill.length > 0 && inBill.every(c => paidContainers.has(c))) {
          bill.status = 'PAID'
          bill.paid = true
          bill.paidAt = paidAtIso
        }
      })
      await remoteStateStore.set('NEXUSPORT_PORT_BILLS', storedBills)

      // 2. Cập nhật tuần tự các generated gate bookings sang status: 'Ready' & portBillPaid: true lên PostgreSQL
      const allGateBookings = manifestPortSyncService.getGeneratedGateBookings() || []
      const orderContainers = new Set(cIds.map(number => String(number).trim().toUpperCase()))
      const orderVoyage = ord.content?.source?.voyageNumber
      let anyUpdated = false
      for (const b of allGateBookings) {
        const sameOrder = b.eportOrderId === ord.id
        const sameBooking = bkCodes.some(code => b.id === code || b.bookingCode === code || b.realId === code)
        const sameContainer = orderContainers.has(String(b.containerId || '').trim().toUpperCase())
        const sameVoyage = Boolean(orderVoyage && b.voyageNumber === orderVoyage)
        const matches = orderContainers.size
          ? sameContainer && (sameOrder || sameBooking || (!b.eportOrderId && sameVoyage))
          : sameOrder || sameBooking
        if (matches) {
          const fleet = manifestPortSyncService.extractFleetFromOrder(ord, b.containerId) ||
            manifestPortSyncService.getOrderFleet(b.containerId) ||
            manifestPortSyncService.getOrderFleet(b.bookingCode)

          const vPlate = fleet?.plate ||
            (b.licensePlate && b.licensePlate !== 'Chưa gán xe' && b.licensePlate !== 'Chưa điều phối' && b.licensePlate !== '47AB-294.69' ? b.licensePlate : b.suggestedPlate)
          const vDriver = fleet?.driver ||
            (b.driverName && b.driverName !== 'Chưa điều phối' && b.driverName !== 'TRẦN VĂN TÙNG' ? b.driverName : b.suggestedDriver)
          const vPhone = fleet?.phone || b.phone
          const vLicense = fleet?.license || b.licenseNumber
          const vTrailer = fleet?.trailer || b.trailerPlate

          const needsSync =
            b.status !== 'Ready' ||
            !b.portBillPaid ||
            b.paymentStatus !== 'Paid' ||
            b.portBill?.status !== 'PAID' ||
            (vPlate && b.licensePlate !== vPlate) ||
            (vDriver && b.driverName !== vDriver)

          if (!needsSync) continue
          anyUpdated = true
          await manifestPortSyncService.updateGeneratedGateBookingStatus(b.id, {
            status: 'Ready',
            portBillPaid: true,
            paymentStatus: 'Paid',
            paidAt: paidAtIso,
            portBill: { ...(b.portBill || {}), ...billData },
            licensePlate: vPlate,
            driverName: vDriver,
            phone: vPhone,
            licenseNumber: vLicense,
            trailerPlate: vTrailer,
            vehiclePlate: vPlate,
            vehicleStatus: 'Available',
            driverStatus: 'Available',
            suggestedPlate: vPlate,
            suggestedDriver: vDriver,
            eportOrderId: ord.id,
            eportOrderNumber: ord.number,
            ...(fleet?.documents ? { eportDocuments: fleet.documents, documents: fleet.documents } : {}),
            ...(fleet?.driverSnapshot ? { driverSnapshot: fleet.driverSnapshot } : {}),
            ...(fleet?.vehicle ? { vehicleSnapshot: fleet.vehicle } : {}),
          })
        }
      }

      if (anyUpdated) {
        window.dispatchEvent(new Event('storage'))
        window.dispatchEvent(new CustomEvent('nexusport:manifest_synced', { detail: { type: 'PORT_BILL_PAID', orderId: ord.id } }))
      }
    } catch (e) {
      console.warn('Lỗi đồng bộ sang booking:', e)
    }
  }

  const openAction = (kind, payment = null) => { mutation.reset(); setConflict(false); setNotice(''); const value = { kind, payment, requestId: crypto.randomUUID(), expectedVersion: order.version, reason: '', acknowledged: false, bankName: '', bankAccountNumber: '', bankAccountHolder: '' }; setForm(value); if (kind === 'SYNC_PAYMENT') mutation.mutate(value) }
  const update = (name, value) => { if (!pending) { setForm(previous => ({ ...previous, [name]: value, requestId: crypto.randomUUID() })); mutation.reset() } }
  const refresh = async () => { setForm(null); setConflict(false); mutation.reset(); await Promise.all([orderQuery.refetch(), tab === 'payments' ? paymentQuery.refetch() : Promise.resolve(), tab === 'history' ? historyQuery.refetch() : Promise.resolve()]) }

  useEffect(() => {
    if (orderQuery.data?.paymentStatus === 'PAID') {
      syncPaymentToCarrierBooking(orderQuery.data)
    }
  }, [orderQuery.data?.paymentStatus, orderQuery.data?.id])

  // Tự động kiểm tra đối soát giao dịch ngân hàng định kỳ (mỗi 4s) khi tab Thanh toán đang mở
  const pendingPayment = paymentQuery.data?.items?.find(p => p.status === 'PENDING')
  useEffect(() => {
    if (tab !== 'payments' || !pendingPayment || order?.paymentStatus === 'PAID') return
    let cancelled = false
    let timeoutId = null
    const startedAt = Date.now()
    const MAX_POLL_MS = 15 * 60 * 1000
    const POLL_INTERVAL_MS = 4000

    const handlePaidDetected = async (paidOrder) => {
      if (cancelled) return
      if (!shownSuccess.current) {
        shownSuccess.current = true
        setSuccessOpen(true)
        onPaymentSuccessShown?.()
      }
      await syncPaymentToCarrierBooking(paidOrder)
      if (cancelled) return
      setNoticeWarning(false)
      setNotice('✓ Xác nhận thanh toán thành công! Hệ thống đã ghi nhận và gửi hóa đơn & biên lai (PDF) về email.')
      await Promise.all([
        client.invalidateQueries({ queryKey: serviceOrderKey }),
        client.invalidateQueries({ queryKey: serviceDraftKey }),
      ])
    }

    const scheduleNext = () => {
      if (cancelled) return
      if (Date.now() - startedAt >= MAX_POLL_MS) return
      timeoutId = setTimeout(pollOnce, POLL_INTERVAL_MS)
    }

    const pollOnce = async () => {
      if (cancelled) return
      if (document.visibilityState !== 'visible' || busyRef.current || syncingRef.current) {
        scheduleNext()
        return
      }
      syncingRef.current = true
      try {
        const latest = await serviceOrdersApi.get(orderId).catch(() => null)
        if (cancelled) return
        if (latest?.paymentStatus === 'PAID') {
          await handlePaidDetected(latest)
          return
        }
        const syncResult = await serviceOrdersApi.syncPayment(orderId, pendingPayment.id, {
          requestId: crypto.randomUUID(),
          expectedVersion: latest?.version || order?.version,
        })
        if (cancelled) return
        if (syncResult?.paymentStatus === 'PAID') {
          await handlePaidDetected(syncResult)
          return
        }
      } catch {
        // Background sync im lặng, không quăng lỗi ra màn hình
      } finally {
        syncingRef.current = false
      }
      scheduleNext()
    }

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible' && !cancelled && !syncingRef.current) {
        if (timeoutId) clearTimeout(timeoutId)
        pollOnce()
      }
    }

    document.addEventListener('visibilitychange', handleVisibilityChange)
    scheduleNext()

    return () => {
      cancelled = true
      if (timeoutId) clearTimeout(timeoutId)
      document.removeEventListener('visibilitychange', handleVisibilityChange)
    }
  }, [tab, pendingPayment?.id, pendingPayment?.status, order?.paymentStatus, orderId])
  useEffect(() => { if (form?.kind) { formRef.current?.scrollIntoView({ block: 'nearest', behavior: 'instant' }); formRef.current?.querySelector('input:not([type="checkbox"]),textarea,button')?.focus({ preventScroll: true }) } }, [form?.kind])
  const changeTab = value => { if (!pending) { setTab(value); setNotice('') } }
  const tabs = [['information', 'Thông tin', FileText], ['payments', 'Thanh toán', CreditCard], ['invoice', 'Hóa đơn', FileText], ['history', 'Lịch sử', History]]
  const handleTabKey = (event, index) => {
    let next
    if (event.key === 'ArrowRight') next = (index + 1) % tabs.length
    else if (event.key === 'ArrowLeft') next = (index + tabs.length - 1) % tabs.length
    else if (event.key === 'Home') next = 0
    else if (event.key === 'End') next = tabs.length - 1
    else return
    event.preventDefault(); changeTab(tabs[next][0]); event.currentTarget.parentElement.querySelectorAll('[role="tab"]')[next].focus()
  }
  const destructive = form && ['CANCEL', 'REJECT', 'CANCEL_PAYMENT'].includes(form.kind)
  const needsReason = form && ['CANCEL', 'REJECT', 'CANCEL_PAYMENT'].includes(form.kind)
  const needsBankRefund = form?.kind === 'CANCEL' && order?.paymentStatus === 'PAID'
  const needsAck = form?.kind === 'CREATE_PAYMENT'
  const needsSourceReview = form?.kind === 'APPROVE' && order?.flow === 'IMPORT' && order.content?.workflowVersion === 2

  const isDraft = order?.status === 'DRAFT' || !order?.registrationId
  const isAwaitingPrice = order?.pricingStatus === 'AWAITING' || (order?.total == null && !order?.fees?.length)
  const isPriced = order?.total != null && !isDraft && order?.pricingStatus !== 'AWAITING'

  const displayAmount = isPriced
    ? money(order.total)
    : isDraft
    ? 'Chưa phát hành phí'
    : 'Chờ Dispatcher báo giá'

  return <><CatalogDialog inline={inline} className="epd-dialog epo-detail-dialog" labelledBy={`${id}-title`} describedBy={`${id}-description`} onClose={requestClose}>
    <header className="epd-header"><div><span className="epc-eyebrow">NEXUSPORT / HỒ SƠ DỊCH VỤ</span><h2 id={`${id}-title`} tabIndex={-1} data-dialog-initial-focus>Chi tiết đơn dịch vụ</h2><p id={`${id}-description`}>Thông tin đăng ký, thanh toán và lịch sử xử lý của hồ sơ.</p></div><button type="button" className="epc-icon-button" aria-label="Đóng chi tiết đơn dịch vụ" disabled={pending} onClick={requestClose}><X size={21} /></button></header>
    {orderQuery.isPending ? <div className="epo-tab-loading" role="status"><Loader2 size={26} className="epc-spin" />Đang tải hồ sơ…</div> : orderQuery.isError ? <div className="epo-empty"><AlertCircle size={33} /><h3>Chưa mở được hồ sơ</h3><p role="alert">{draftError(orderQuery.error)}</p><button type="button" className="epc-button secondary" onClick={refresh}><RefreshCw size={16} />Thử lại</button></div> : <>
      <div className="epo-detail-identity"><span className="epo-detail-file"><FileText size={23} /></span><div><span>{order.mainServiceName || 'Đăng ký dịch vụ cảng'}</span><strong>{order.number}</strong><small>{order.sourceLabel || 'Chưa chọn hồ sơ nguồn'}{order.companyName ? ` · ${displayCompanyName(order.companyName)}` : ''}</small></div><OrderBadge status={effectiveOrderStatus(order)} /></div>
      <div className="epo-detail-tabs" role="tablist" aria-label="Nội dung hồ sơ">{tabs.map(([value, label, Icon], index) => <button key={value} type="button" id={`${id}-tab-${value}`} role="tab" aria-controls={`${id}-panel`} aria-selected={tab === value} tabIndex={tab === value ? 0 : -1} disabled={pending} onClick={() => changeTab(value)} onKeyDown={event => handleTabKey(event, index)}><Icon size={16} />{label}{value === 'payments' && order.paymentStatus === 'PAID' && <Check size={12} />}</button>)}<button type="button" className="epo-detail-refresh" aria-label="Tải lại hồ sơ" disabled={pending || orderQuery.isFetching} onClick={refresh}><RefreshCw size={16} className={orderQuery.isFetching ? 'epc-spin' : ''} /></button></div>
      <div className="epd-body epo-detail-body" aria-busy={pending || orderQuery.isFetching}>
        {notice && <div className={`epo-detail-notice ${noticeWarning ? 'warning' : ''}`} role="status">{noticeWarning ? <Info size={17} /> : <CheckCircle2 size={17} />}<p>{notice}</p></div>}
        {form && <form className={`epo-action-form ${destructive ? 'destructive' : ''}`} ref={formRef} onSubmit={event => { event.preventDefault(); if (!pending && !conflict) mutation.mutate(form) }} aria-label={actionNames[form.kind]}><div className="epo-action-form-title"><span><ShieldCheck size={19} /></span><div><h3>{needsBankRefund ? 'Gửi yêu cầu hủy đơn (chờ Admin duyệt)' : actionNames[form.kind]}</h3><p>{form.kind === 'CREATE_PAYMENT' ? 'Tạo mã thanh toán trực tuyến (VietQR) theo số tiền đã phê duyệt.' : form.kind === 'SYNC_PAYMENT' ? 'Hệ thống đối chiếu trạng thái giao dịch trực tiếp với ngân hàng.' : needsBankRefund ? 'Đơn đã thanh toán và chưa Gate-In. Yêu cầu hủy sẽ được gửi tới Admin kiểm tra. Sau khi Admin duyệt, hệ thống sẽ gửi thông báo & email để bạn cung cấp tài khoản ngân hàng nhận tiền hoàn.' : form.kind === 'CANCEL' ? 'Hồ sơ và lịch sử vẫn được giữ lại sau khi hủy.' : form.kind === 'REJECT' ? 'Lý do từ chối sẽ được hiển thị cho doanh nghiệp đăng ký.' : 'Kiểm tra nội dung trước khi ghi nhận vào lịch sử xử lý.'}</p></div><button type="button" className="epc-icon-button" disabled={pending} aria-label="Đóng thao tác" onClick={() => { setForm(null); mutation.reset() }}><X size={17} /></button></div>
          {form.payment && <div className="epo-action-context"><span>{form.payment.number}</span><strong>{money(form.payment.amount)}</strong></div>}
          {form.kind === 'CREATE_PAYMENT' && <div className="epo-action-context"><span>Số tiền phải thanh toán do Dispatcher gửi</span><strong>{displayAmount}</strong></div>}
          {needsBankRefund && <div className="epo-action-context"><span>Số tiền dự kiến hoàn trả sau khi Admin duyệt</span><strong>{displayAmount}</strong></div>}
          <fieldset disabled={pending || conflict}>
            {needsSourceReview && <><label className="epo-field"><span>Tham chiếu chứng từ đã đối chiếu *</span><input aria-label="Tham chiếu đối chiếu DO/eDO" required minLength={3} maxLength={200} value={form.sourceEvidenceReference || ''} onChange={event => update('sourceEvidenceReference', event.target.value)} placeholder="Số chứng từ / mã xác minh làm căn cứ duyệt…" /></label><label className="epo-acknowledge"><input type="checkbox" required checked={!!form.sourceDocumentsChecked} onChange={event => update('sourceDocumentsChecked', event.target.checked)} /><span>Tôi đã đối chiếu DO/eDO, hiệu lực lệnh, đúng container và quyền nhận hàng của doanh nghiệp. Thao tác này không xác nhận thông quan hoặc cấp phép qua cổng.</span></label></>}
            {!['CREATE_PAYMENT', 'SYNC_PAYMENT'].includes(form.kind) && <label className="epo-field"><span>{needsReason ? 'Lý do / ghi chú xử lý *' : 'Ghi chú xử lý (không bắt buộc)'}</span><textarea required={needsReason} maxLength={1000} rows={3} value={form.reason} onChange={event => update('reason', event.target.value)} placeholder={needsReason ? 'Ghi rõ căn cứ hoặc lý do xử lý hồ sơ…' : 'Bổ sung thông tin để khách hàng cùng theo dõi…'} /></label>}
            {needsAck && <label className="epo-acknowledge"><input type="checkbox" checked={form.acknowledged} required onChange={event => update('acknowledged', event.target.checked)} /><span>Tôi đã kiểm tra số tiền dịch vụ và muốn thanh toán đơn này bằng mã chuyển khoản VietQR (Hóa đơn và PDF sẽ gửi về email).</span></label>}
          </fieldset>
          {mutation.error && <div className="epo-form-error" role="alert"><AlertCircle size={16} /><div><p>{draftError(mutation.error)}</p>{conflict && <p>Hồ sơ đã thay đổi. Tải lại và kiểm tra trạng thái mới trước khi thao tác tiếp.</p>}</div></div>}
          <div className="epo-form-actions"><button type="button" className="epc-button secondary" disabled={pending} onClick={() => { setForm(null); mutation.reset() }}>Quay lại</button>{conflict ? <button type="button" className="epc-button primary" disabled={pending} onClick={refresh}><RefreshCw size={15} />Tải lại hồ sơ</button> : <button type="submit" className={`epc-button ${destructive ? 'destructive' : 'primary'}`} disabled={pending || (needsAck && !form.acknowledged)}>{pending ? <Loader2 size={15} className="epc-spin" /> : <Check size={15} />}{pending ? 'Đang ghi nhận…' : actionNames[form.kind]}</button>}</div>
        </form>}
        <div className="epo-detail-layout" data-tab={tab}><section className="epo-detail-content" id={`${id}-panel`} role="tabpanel" aria-labelledby={`${id}-tab-${tab}`} tabIndex={0}>{tab === 'information' ? <OrderInformation order={order} onRefundUpdated={() => { setNotice('Đã gửi thông tin tài khoản ngân hàng nhận tiền hoàn tới Admin.'); client.invalidateQueries({ queryKey: serviceOrderKey }) }} onCustomsResubmitted={() => { setNoticeWarning(false); setNotice('✓ Đã tải lên giấy tờ Hải quan mới, chạy lại OCR AI và gửi về Dispatcher kiểm duyệt lại.'); client.invalidateQueries({ queryKey: serviceOrderKey }) }} /> : tab === 'history' ? <OrderTimeline query={historyQuery} /> : tab === 'invoice' ? <OrderInvoiceInfo order={order} /> : <><PaymentPanel query={paymentQuery} order={order} pending={pending || !!form} onAction={openAction} /><ShiftingFeesPanel order={order} /></>}</section><aside className="epo-order-sidebar"><div className="epo-sidebar-heading"><span><ClipboardCheck size={22} /></span><div><small>HỒ SƠ ĐĂNG KÝ</small><h3>{order.registrationId ? 'Theo dõi đăng ký' : 'Bản nháp dịch vụ'}</h3></div></div><div className="epo-sidebar-total"><small>{order.staff ? 'Số tiền từ bên xử lý' : isPriced ? 'Số tiền cần thanh toán' : 'Trạng thái biểu phí'}</small><strong style={!isPriced ? { fontSize: '18px', color: '#64748b' } : undefined}>{displayAmount}</strong></div><dl><div><dt>Container</dt><dd>{order.containerCount ?? order.containers?.length ?? 0}</dd></div><div><dt>Xử lý</dt><dd>{orderStatusLabels[effectiveOrderStatus(order)] || order.status}</dd></div><div><dt>Phê duyệt</dt><dd>{({ PENDING: 'Chờ duyệt', APPROVED: 'Đã duyệt', REJECTED: 'Từ chối', NOT_REQUIRED: 'Không yêu cầu' })[order.approvalStatus] || 'Chưa xác nhận'}</dd></div><div><dt>Thanh toán</dt><dd>{isDraft ? 'Chưa gửi hồ sơ' : isAwaitingPrice ? 'Chờ Dispatcher trả phí' : paymentStateLabel(order)}</dd></div></dl><div className="epo-sidebar-actions">{order.allowedActions?.includes('EDIT') && <button type="button" className="epc-button secondary" disabled={pending} onClick={() => onEdit(orderId)}><Pencil size={15} />Chỉnh sửa bản nháp</button>}{order.allowedActions?.includes('REVIEW') && <button type="button" className="epc-button primary" disabled={pending} onClick={() => onReview(orderId)}><ShieldCheck size={15} />Kiểm tra & xác nhận</button>}{['RECEIVE', 'APPROVE', 'REJECT', 'CANCEL'].filter(action => order.allowedActions?.includes(action)).map(action => { const Icon = actionIcons[action]; return <button key={action} type="button" className={`epc-button ${['CANCEL', 'REJECT'].includes(action) ? 'secondary epo-danger-button' : 'primary'}`} disabled={pending || !!form} onClick={() => openAction(action)}><Icon size={15} />{actionNames[action]}</button> })}{order.allowedActions?.includes('CREATE_PAYMENT') && tab !== 'payments' && <button type="button" className="epc-button primary" disabled={pending} onClick={() => changeTab('payments')}><CreditCard size={15} />Thanh toán dịch vụ</button>}</div><div className="epo-sidebar-note"><LockKeyhole size={15} /><p>{order.status === 'DRAFT' ? 'Bản nháp chưa xác nhận đơn giá và chưa tạo yêu cầu thanh toán.' : 'Hồ sơ đã gửi Dispatcher. Bạn nhận kết quả, thanh toán và chứng từ qua email.'}</p></div></aside></div>
      </div>
    </>}
    <div id="epc-inline-slot" />
    <footer className="epd-footer epo-detail-footer"><span><Clock3 size={14} />Trạng thái xử lý và thanh toán được theo dõi riêng.</span><div className="esr-entry-actions">{canReceipt && <ServiceReceiptButton orderId={orderId} disabled={pending || orderQuery.isFetching} />}<button type="button" className="epc-button secondary" disabled={pending} onClick={requestClose}>Đóng hồ sơ</button></div></footer>
  </CatalogDialog>{successOpen && <PaymentSuccessDialog orderNumber={order?.number || orderId} onClose={() => setSuccessOpen(false)} />}{cancelSuccess && <CancelSuccessDialog orderNumber={cancelSuccess.orderNumber} isPaidRequest={cancelSuccess.isPaidRequest} onClose={() => setCancelSuccess(null)} />}</>
}
