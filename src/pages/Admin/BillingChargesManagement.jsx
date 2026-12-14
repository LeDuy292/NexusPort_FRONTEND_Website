import React, { useCallback, useEffect, useState } from 'react'
import { Building2, CheckCircle2, Clock3, Copy, Check, CreditCard, QrCode, RefreshCw, ShieldCheck, X, XCircle } from 'lucide-react'
import Select from '../../components/ui/Select'
import { Card, Stat, Pill, Empty, ErrorBox, money, num, fmtDateTime, useAdminData } from '../../components/admin/AdminUi'
import { serviceOrdersApi } from '../../features/service-catalog/serviceOrdersApi'

const PAY_STATUS = {
  SUCCEEDED: { label: 'Đã thanh toán', tone: 'green' }, PENDING: { label: 'Chờ thanh toán', tone: 'amber' }, SUBMITTED: { label: 'Đang xử lý', tone: 'blue' },
  FAILED: { label: 'Thất bại', tone: 'red' }, CANCELLED: { label: 'Đã hủy', tone: 'slate' },
}
const REFUND_STATUS = {
  CANCEL_REQUESTED: { label: 'Chờ duyệt hủy', tone: 'amber' },
  AWAITING_BANK_INFO: { label: 'Chờ khách điền STK', tone: 'blue' },
  PENDING_TRANSFER: { label: 'Chờ chuyển khoản', tone: 'amber' },
  COMPLETED: { label: 'Đã hoàn tiền', tone: 'green' },
  REJECTED: { label: 'Đã từ chối', tone: 'red' },
}

const BANK_BIN_MAP = [
  [/viettel|mb\s*bank|^mb$/i, '970422'],
  [/vietcombank|vcb/i, '970436'],
  [/bidv/i, '970418'],
  [/vietinbank|ctg/i, '970415'],
  [/techcombank|tcb/i, '970407'],
  [/acb/i, '970416'],
  [/vpbank|vpb/i, '970432'],
  [/tpbank|tpb/i, '970423'],
  [/sacombank|stb/i, '970403'],
  [/agribank/i, '970405'],
  [/hdbank|hdb/i, '970437'],
  [/shb/i, '970443'],
  [/vib/i, '970441'],
  [/ocb/i, '970448'],
  [/msb|maritime/i, '970426'],
  [/eximbank|eib/i, '970431'],
  [/seabank/i, '970440'],
  [/lpbank|lienviet/i, '970449'],
  [/nam\s*a/i, '970428'],
  [/scb/i, '970429'],
]

function resolveBankBin(bankName, accountNumber) {
  const name = String(bankName || '').trim()
  for (const [pattern, bin] of BANK_BIN_MAP) {
    if (pattern.test(name)) return bin
  }
  const digits = String(accountNumber || '').replace(/\D/g, '')
  if (digits.startsWith('9704') && digits.length >= 6) return digits.slice(0, 6)
  return '970422'
}

function buildTransportVietQrUrl(refund, transferAmount = 2000) {
  if (!refund?.bankAccountNumber) return ''
  const bin = resolveBankBin(refund.bankName, refund.bankAccountNumber)
  const acc = encodeURIComponent(String(refund.bankAccountNumber).trim())
  const holder = encodeURIComponent(String(refund.bankAccountHolder || '').trim())
  const shortOrder = String(refund.orderNumber || '').replace(/^DV-/, '').slice(0, 12)
  const addInfo = encodeURIComponent(`HOAN TIEN ${shortOrder}`)
  return `https://img.vietqr.io/image/${bin}-${acc}-compact2.png?amount=${transferAmount}&addInfo=${addInfo}&accountName=${holder}`
}

export default function BillingChargesManagement() {
  const [status, setStatus] = useState('')
  const [tab, setTab] = useState('payments')
  const [refundFilter, setRefundFilter] = useState('')
  const [refundData, setRefundData] = useState({ items: [], summary: { cancelRequestedCount: 0, awaitingBankCount: 0, pendingTransferCount: 0, pendingAmount: 0, completedCount: 0, completedAmount: 0, rejectedCount: 0 } })
  const [refundLoading, setRefundLoading] = useState(false)
  const [refundError, setRefundError] = useState('')
  const [activeRefund, setActiveRefund] = useState(null)
  const [modalAction, setModalAction] = useState('APPROVE_CANCEL') // APPROVE_CANCEL | REJECT_CANCEL | COMPLETE_TRANSFER | REJECT_TRANSFER
  const [transferRef, setTransferRef] = useState('')
  const [adminNote, setAdminNote] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [submitError, setSubmitError] = useState('')
  const [payOsQr, setPayOsQr] = useState(null)
  const [payOsLoading, setPayOsLoading] = useState(false)
  const [payOsChecking, setPayOsChecking] = useState(false)
  const [payOsMessage, setPayOsMessage] = useState('')
  const [manualMode, setManualMode] = useState(false)
  const [refundSuccess, setRefundSuccess] = useState(null)
  const [copiedAcc, setCopiedAcc] = useState(false)
  const { data, loading, error } = useAdminData('/billing', status ? { status } : undefined, { refreshMs: 30000 })

  const copyAccount = (acc) => {
    if (!acc) return
    navigator.clipboard?.writeText(acc).then(() => {
      setCopiedAcc(true)
      setTimeout(() => setCopiedAcc(false), 1800)
    }).catch(() => {})
  }

  const loadRefunds = useCallback(async () => {
    setRefundLoading(true)
    setRefundError('')
    try {
      const res = await serviceOrdersApi.listRefunds(refundFilter ? { status: refundFilter } : undefined)
      setRefundData(res || { items: [], summary: {} })
    } catch (e) {
      setRefundError(e?.response?.data?.message || e?.message || 'Không tải được danh sách hoàn tiền.')
    } finally {
      setRefundLoading(false)
    }
  }, [refundFilter])

  useEffect(() => { loadRefunds() }, [loadRefunds])

  const openProcessModal = async (item, action) => {
    setActiveRefund(item)
    setModalAction(action)
    setTransferRef('')
    setAdminNote('')
    setSubmitError('')
    setPayOsQr(null)
    setPayOsMessage('')
    setManualMode(false)
    if (action === 'COMPLETE_TRANSFER') {
      setPayOsLoading(true)
      try {
        const qr = await serviceOrdersApi.createRefundPayOsQr(item.id)
        setPayOsQr(qr)
      } catch (err) {
        setSubmitError(err?.response?.data?.message || err?.message || 'Không tạo được mã QR PayOS.')
      } finally {
        setPayOsLoading(false)
      }
    }
  }

  const checkPayOsOnce = useCallback(async (silent = false) => {
    if (!activeRefund || !payOsQr?.orderCode || payOsChecking) return
    setPayOsChecking(true)
    if (!silent) setPayOsMessage('')
    try {
      const res = await serviceOrdersApi.syncRefundPayOs(activeRefund.id, {
        orderCode: payOsQr.orderCode,
        adminNote: adminNote.trim(),
      })
      if (res?.paid) {
        setRefundSuccess({
          orderNumber: activeRefund.orderNumber,
          companyName: activeRefund.companyName,
          amount: activeRefund.amount,
          bankName: activeRefund.bankName,
          bankAccountNumber: activeRefund.bankAccountNumber,
          bankAccountHolder: activeRefund.bankAccountHolder,
          bankTransferRef: res.bankTransferRef,
        })
        setActiveRefund(null)
        setPayOsQr(null)
        await loadRefunds()
      } else if (!silent) {
        setPayOsMessage(`Chưa ghi nhận thanh toán trên PayOS (trạng thái: ${res?.payOsStatus || 'PENDING'}).`)
      }
    } catch (err) {
      if (!silent) setSubmitError(err?.response?.data?.message || err?.message || 'Không kiểm tra được giao dịch PayOS.')
    } finally {
      setPayOsChecking(false)
    }
  }, [activeRefund, payOsQr?.orderCode, payOsChecking, adminNote, loadRefunds])

  useEffect(() => {
    if (!activeRefund || modalAction !== 'COMPLETE_TRANSFER' || !payOsQr?.orderCode || manualMode) return
    const timer = setInterval(() => { checkPayOsOnce(true) }, 3500)
    return () => clearInterval(timer)
  }, [activeRefund, modalAction, payOsQr?.orderCode, manualMode, checkPayOsOnce])

  const handlePayOsPayout = async () => {
    if (!activeRefund || submitting) return
    setSubmitting(true)
    setSubmitError('')
    try {
      const res = await serviceOrdersApi.executeRefundPayout(activeRefund.id, { adminNote: adminNote.trim() })
      setRefundSuccess({
        orderNumber: activeRefund.orderNumber,
        companyName: activeRefund.companyName,
        amount: activeRefund.amount,
        bankName: activeRefund.bankName,
        bankAccountNumber: activeRefund.bankAccountNumber,
        bankAccountHolder: activeRefund.bankAccountHolder,
        bankTransferRef: res?.bankTransferRef,
      })
      setActiveRefund(null)
      await loadRefunds()
    } catch (err) {
      setSubmitError(err?.response?.data?.message || err?.message || 'Chi hộ tự động qua PayOS Payout thất bại.')
    } finally {
      setSubmitting(false)
    }
  }

  const handleProcessSubmit = async (e) => {
    e.preventDefault()
    if (!activeRefund || submitting) return
    setSubmitting(true)
    setSubmitError('')
    try {
      if (modalAction === 'APPROVE_CANCEL' || modalAction === 'REJECT_CANCEL') {
        await serviceOrdersApi.approveRefundCancel(activeRefund.id, {
          approve: modalAction === 'APPROVE_CANCEL',
          adminNote: adminNote.trim(),
        })
      } else {
        const autoTransferRef = modalAction === 'COMPLETE_TRANSFER'
          ? (transferRef.trim() || `VIETQR-RF-${Date.now()}`)
          : ''
        await serviceOrdersApi.processRefund(activeRefund.id, {
          status: modalAction === 'COMPLETE_TRANSFER' ? 'COMPLETED' : 'REJECTED',
          bankTransferRef: autoTransferRef,
          adminNote: adminNote.trim(),
        })
        if (modalAction === 'COMPLETE_TRANSFER') {
          setRefundSuccess({
            orderNumber: activeRefund.orderNumber,
            companyName: activeRefund.companyName,
            amount: activeRefund.amount,
            bankName: activeRefund.bankName,
            bankAccountNumber: activeRefund.bankAccountNumber,
            bankAccountHolder: activeRefund.bankAccountHolder,
            bankTransferRef: autoTransferRef,
          })
        }
      }
      setActiveRefund(null)
      await loadRefunds()
    } catch (err) {
      setSubmitError(err?.response?.data?.message || err?.message || 'Xử lý hoàn tiền thất bại.')
    } finally {
      setSubmitting(false)
    }
  }
  const actionableRefundCount = (refundData.summary?.cancelRequestedCount || 0) + (refundData.summary?.pendingTransferCount || 0)

  return (
    <div className="p-6 md:p-8 w-full max-w-7xl mx-auto font-sans space-y-5">
      <ErrorBox>{error}</ErrorBox>
      {loading && !data ? <div className="text-sm text-slate-500 py-10 text-center">Đang tải dữ liệu thanh toán…</div> : null}

      {data && (
        <>
          <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-2 pb-1">
            <div>
              <span className="text-[11px] font-bold tracking-wider uppercase text-sky-700">Quản trị tài chính ePort</span>
              <h1 className="text-xl font-bold text-slate-900 tracking-tight">Billing &amp; Thanh toán</h1>
            </div>
            <span className="inline-flex items-center gap-1.5 text-xs text-slate-500">
              <span className="w-2 h-2 rounded-full bg-emerald-500" />
              Tự động đồng bộ mỗi 30 giây
            </span>
          </div>

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <Stat label="Đã thu (dịch vụ ePort)" value={money(data.paymentTotals.succeeded.amount)} sub={`${num(data.paymentTotals.succeeded.count)} giao dịch`} tone="green" />
            <Stat label="Đang chờ thanh toán" value={money(data.paymentTotals.pending.amount)} sub={`${num(data.paymentTotals.pending.count)} giao dịch`} tone="orange" />
            <Stat label="Phí đảo container đã thu" value={money(data.shiftingTotals.paid.amount)} sub={`${num(data.shiftingTotals.paid.count)} khoản`} tone="green" />
            <Stat label="Phí đảo container chưa thu" value={money(data.shiftingTotals.unpaid.amount)} sub={`${num(data.shiftingTotals.unpaid.count)} khoản`} tone={data.shiftingTotals.unpaid.count ? 'red' : 'slate'} />
          </div>

          <div className="inline-flex flex-wrap gap-1 p-1.5 rounded-2xl bg-slate-100/90 border border-slate-200/70" role="tablist">
            {[
              ['payments', 'Thanh toán dịch vụ', CreditCard],
              ['refunds', 'Yêu cầu hoàn tiền', RefreshCw, actionableRefundCount],
              ['shifting', 'Phí đảo container', Building2],
              ['tariff', 'Biểu phí', ShieldCheck],
            ].map(([k, label, Icon, badgeCount]) => (
              <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => setTab(k)}
                className={`inline-flex items-center gap-2 px-4 h-10 rounded-xl text-sm font-semibold cursor-pointer transition-all ${tab === k ? 'bg-white text-slate-900 shadow-sm ring-1 ring-slate-200/80' : 'text-slate-600 hover:text-slate-900 hover:bg-white/60'}`}>
                <Icon size={15} className={tab === k ? 'text-sky-600' : 'text-slate-400'} />
                <span>{label}</span>
                {badgeCount > 0 && (
                  <span className="px-1.5 py-0.5 rounded-full bg-amber-500 text-white text-[11px] font-bold leading-none tabular-nums">
                    {badgeCount}
                  </span>
                )}
              </button>
            ))}
          </div>

          {tab === 'payments' && (
            <Card title="Giao dịch thanh toán đơn dịch vụ" right={
              <Select value={status} onChange={(e) => setStatus(e.target.value)} size="sm" className="w-44">
                <option value="">Tất cả trạng thái</option>
                {Object.entries(PAY_STATUS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
              </Select>}>
              {data.payments.length === 0 ? <Empty>Chưa có giao dịch nào.</Empty> : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead><tr className="text-left text-xs text-slate-500 border-b border-slate-100">
                      {['Mã giao dịch', 'Đơn dịch vụ', 'Doanh nghiệp', 'Số tiền', 'Trạng thái', 'Tạo lúc', 'Cập nhật'].map((h) => <th key={h} className="py-2 pr-4 font-semibold whitespace-nowrap">{h}</th>)}
                    </tr></thead>
                    <tbody>
                      {data.payments.map((p) => {
                        const st = PAY_STATUS[p.status] || { label: p.status, tone: 'slate' }
                        return (
                          <tr key={p.id} className="border-b border-slate-100 last:border-0 hover:bg-slate-50/80 transition-colors">
                            <td className="py-2.5 pr-4 font-semibold text-slate-900 tabular-nums whitespace-nowrap">{p.number}</td>
                            <td className="py-2.5 pr-4 tabular-nums text-slate-700">{p.orderNumber || '—'}</td>
                            <td className="py-2.5 pr-4 text-slate-700">{p.company || '—'}</td>
                            <td className="py-2.5 pr-4 font-semibold tabular-nums whitespace-nowrap">{money(p.amount)}</td>
                            <td className="py-2.5 pr-4"><Pill tone={st.tone}>{st.label}</Pill></td>
                            <td className="py-2.5 pr-4 text-slate-500 tabular-nums whitespace-nowrap">{fmtDateTime(p.createdAt)}</td>
                            <td className="py-2.5 text-slate-500 tabular-nums whitespace-nowrap">{p.status === 'SUCCEEDED' ? fmtDateTime(p.paidAt) : '—'}</td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </Card>
          )}

          {tab === 'refunds' && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="rounded-2xl border border-amber-200/80 bg-gradient-to-br from-amber-50/80 to-white p-4 flex items-center justify-between">
                  <div>
                    <div className="text-xs font-medium text-amber-800">Chờ Admin duyệt hủy</div>
                    <div className="text-2xl font-bold text-slate-900 tabular-nums mt-0.5">{num(refundData.summary?.cancelRequestedCount || 0)}</div>
                    <div className="text-[11px] text-slate-500 mt-0.5">Chờ khách điền STK: {num(refundData.summary?.awaitingBankCount || 0)}</div>
                  </div>
                  <span className="w-10 h-10 rounded-xl bg-amber-100 text-amber-700 flex items-center justify-center"><Clock3 size={20} /></span>
                </div>
                <div className="rounded-2xl border border-sky-200/80 bg-gradient-to-br from-sky-50/80 to-white p-4 flex items-center justify-between">
                  <div>
                    <div className="text-xs font-medium text-sky-800">Chờ chuyển khoản hoàn tiền</div>
                    <div className="text-2xl font-bold text-slate-900 tabular-nums mt-0.5">{num(refundData.summary?.pendingTransferCount || 0)}</div>
                    <div className="text-[11px] text-slate-500 mt-0.5 tabular-nums">Tổng chờ xử lý: {money(refundData.summary?.pendingAmount || 0)}</div>
                  </div>
                  <span className="w-10 h-10 rounded-xl bg-sky-100 text-sky-700 flex items-center justify-center"><QrCode size={20} /></span>
                </div>
                <div className="rounded-2xl border border-emerald-200/80 bg-gradient-to-br from-emerald-50/80 to-white p-4 flex items-center justify-between">
                  <div>
                    <div className="text-xs font-medium text-emerald-800">Đã hoàn tiền thành công</div>
                    <div className="text-2xl font-bold text-emerald-700 tabular-nums mt-0.5">{money(refundData.summary?.completedAmount || 0)}</div>
                    <div className="text-[11px] text-slate-500 mt-0.5">{num(refundData.summary?.completedCount || 0)} giao dịch hoàn tất</div>
                  </div>
                  <span className="w-10 h-10 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center"><CheckCircle2 size={20} /></span>
                </div>
              </div>

            <Card title="Yêu cầu hoàn tiền chuyển khoản ngân hàng" right={
              <Select value={refundFilter} onChange={(e) => setRefundFilter(e.target.value)} size="sm" className="w-48">
                <option value="">Tất cả trạng thái</option>
                {Object.entries(REFUND_STATUS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
              </Select>}>
              <ErrorBox>{refundError}</ErrorBox>
              {refundLoading && refundData.items.length === 0 ? (
                <div className="text-sm text-slate-500 py-8 text-center">Đang tải yêu cầu hoàn tiền…</div>
              ) : refundData.items.length === 0 ? (
                <Empty>Chưa có yêu cầu hoàn tiền nào.</Empty>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead><tr className="text-left text-xs text-slate-500 border-b border-slate-100">
                      {['Đơn dịch vụ', 'Doanh nghiệp', 'Số tiền hoàn', 'Tài khoản nhận hoàn tiền', 'Lý do hủy', 'Trạng thái', 'Thao tác'].map((h) => (
                        <th key={h} className="py-2 pr-4 font-semibold whitespace-nowrap">{h}</th>
                      ))}
                    </tr></thead>
                    <tbody>
                      {refundData.items.map((rf) => {
                        const st = REFUND_STATUS[rf.status] || { label: rf.status, tone: 'slate' }
                        return (
                          <tr key={rf.id} className="border-b border-slate-100 last:border-0 align-top hover:bg-slate-50/80 transition-colors">
                            <td className="py-3 pr-4">
                              <div className="font-semibold text-slate-900 tabular-nums max-w-[200px] truncate" title={rf.orderNumber}>{rf.orderNumber}</div>
                              <div className="text-xs text-slate-400 tabular-nums">{fmtDateTime(rf.requestedAt)}</div>
                            </td>
                            <td className="py-3 pr-4 text-slate-700">{rf.companyName}</td>
                            <td className="py-3 pr-4 font-semibold text-slate-900 tabular-nums whitespace-nowrap">{money(rf.amount)}</td>
                            <td className="py-3 pr-4">
                              {rf.bankName ? (
                                <>
                                  <div className="font-semibold text-slate-800">{rf.bankName}</div>
                                  <div className="font-mono text-xs text-slate-700">{rf.bankAccountNumber}</div>
                                  <div className="text-xs text-slate-500">{rf.bankAccountHolder}</div>
                                  {rf.recipientEmail && <div className="text-xs text-sky-700">{rf.recipientEmail}</div>}
                                </>
                              ) : (
                                <span className="text-xs text-slate-400 italic">Chưa cung cấp STK</span>
                              )}
                            </td>
                            <td className="py-3 pr-4 text-slate-600 max-w-[220px]">
                              <div className="line-clamp-2" title={rf.reason}>{rf.reason}</div>
                              {rf.bankTransferRef && <div className="text-xs text-emerald-700 font-mono mt-1">Mã GD: {rf.bankTransferRef}</div>}
                              {rf.adminNote && <div className="text-xs text-slate-500 mt-0.5">Ghi chú: {rf.adminNote}</div>}
                            </td>
                            <td className="py-3 pr-4"><Pill tone={st.tone}>{st.label}</Pill></td>
                            <td className="py-3 whitespace-nowrap">
                              {rf.status === 'CANCEL_REQUESTED' ? (
                                <div className="flex items-center gap-2">
                                  <button type="button" onClick={() => openProcessModal(rf, 'APPROVE_CANCEL')}
                                    className="px-2.5 py-1.5 rounded-lg bg-sky-600 text-white text-xs font-semibold hover:bg-sky-700 cursor-pointer">
                                    Duyệt hủy &amp; Gửi TB
                                  </button>
                                  <button type="button" onClick={() => openProcessModal(rf, 'REJECT_CANCEL')}
                                    className="px-2.5 py-1.5 rounded-lg bg-rose-50 text-rose-700 border border-rose-200 text-xs font-semibold hover:bg-rose-100 cursor-pointer">
                                    Từ chối
                                  </button>
                                </div>
                              ) : rf.status === 'AWAITING_BANK_INFO' ? (
                                <span className="text-xs text-sky-700 font-medium">Đã gửi email · Chờ khách điền STK</span>
                              ) : rf.status === 'PENDING_TRANSFER' ? (
                                <div className="flex items-center gap-2">
                                  <button type="button" onClick={() => openProcessModal(rf, 'COMPLETE_TRANSFER')}
                                    className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700 cursor-pointer shadow-sm">
                                    Hoàn tiền (PayOS QR)
                                  </button>
                                  <button type="button" onClick={() => openProcessModal(rf, 'REJECT_TRANSFER')}
                                    className="px-2.5 py-1.5 rounded-lg bg-rose-50 text-rose-700 border border-rose-200 text-xs font-semibold hover:bg-rose-100 cursor-pointer">
                                    Từ chối
                                  </button>
                                </div>
                              ) : (
                                <span className="text-xs text-slate-400">{rf.processedAt ? fmtDateTime(rf.processedAt) : 'Đã xử lý'}</span>
                              )}
                            </td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </Card>
            </div>
          )}

          {activeRefund && (
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 backdrop-blur-[2px] p-4 overflow-y-auto">
              <form onSubmit={handleProcessSubmit} className={`w-full ${modalAction === 'COMPLETE_TRANSFER' ? 'max-w-2xl' : 'max-w-lg'} rounded-2xl bg-white p-6 shadow-2xl border border-slate-200/80 space-y-5 my-auto`}>
                <div className="flex items-start justify-between gap-4 pb-3 border-b border-slate-100">
                  <div className="flex items-center gap-3">
                    <span className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${modalAction === 'APPROVE_CANCEL' ? 'bg-sky-100 text-sky-700' : modalAction === 'COMPLETE_TRANSFER' ? 'bg-emerald-100 text-emerald-700' : 'bg-rose-100 text-rose-700'}`}>
                      {modalAction === 'COMPLETE_TRANSFER' ? <QrCode size={20} /> : modalAction === 'APPROVE_CANCEL' ? <ShieldCheck size={20} /> : <XCircle size={20} />}
                    </span>
                    <div>
                      <h3 className="text-base font-bold text-slate-900 leading-snug">
                        {modalAction === 'APPROVE_CANCEL' ? 'Duyệt yêu cầu hủy & Gửi thông báo điền STK'
                          : modalAction === 'REJECT_CANCEL' ? 'Từ chối yêu cầu hủy đơn'
                          : modalAction === 'COMPLETE_TRANSFER' ? 'Hoàn tiền chuyển khoản qua VietQR'
                          : 'Từ chối hoàn tiền'}
                      </h3>
                      <p className="text-xs text-slate-500 mt-0.5">
                        Đơn <strong className="font-mono text-slate-700">{activeRefund.orderNumber}</strong> · {activeRefund.companyName}
                      </p>
                    </div>
                  </div>
                  <button type="button" aria-label="Đóng" disabled={submitting} onClick={() => setActiveRefund(null)}
                    className="w-8 h-8 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 flex items-center justify-center cursor-pointer transition-colors">
                    <X size={18} />
                  </button>
                </div>

                {modalAction === 'COMPLETE_TRANSFER' ? (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-5 items-start">
                    <div className="space-y-4">
                      <div className="rounded-xl bg-slate-50 border border-slate-200/80 p-4 space-y-2.5">
                        <div className="flex items-center gap-2 text-xs font-semibold text-slate-700 pb-2 border-b border-slate-200/70">
                          <Building2 size={15} className="text-slate-500" />
                          <span>Thông tin nhận hoàn tiền của doanh nghiệp</span>
                        </div>
                        <div className="flex justify-between items-baseline text-xs">
                          <span className="text-slate-500">Số tiền hoàn:</span>
                          <strong className="text-base font-bold text-emerald-700 tabular-nums">{money(activeRefund.amount)}</strong>
                        </div>
                        <div className="flex justify-between text-xs gap-2">
                          <span className="text-slate-500 shrink-0">Ngân hàng:</span>
                          <span className="font-semibold text-slate-800 text-right">{activeRefund.bankName}</span>
                        </div>
                        <div className="flex justify-between items-center text-xs gap-2">
                          <span className="text-slate-500 shrink-0">Số tài khoản:</span>
                          <span className="inline-flex items-center gap-1.5 font-mono font-bold text-slate-900">
                            {activeRefund.bankAccountNumber}
                            <button type="button" aria-label="Sao chép số tài khoản" onClick={() => copyAccount(activeRefund.bankAccountNumber)}
                              className="p-1 rounded hover:bg-slate-200/70 text-slate-500 hover:text-slate-800 cursor-pointer transition-colors">
                              {copiedAcc ? <Check size={13} className="text-emerald-600" /> : <Copy size={13} />}
                            </button>
                          </span>
                        </div>
                        <div className="flex justify-between text-xs gap-2">
                          <span className="text-slate-500 shrink-0">Chủ tài khoản:</span>
                          <span className="font-semibold text-slate-800 uppercase text-right">{activeRefund.bankAccountHolder}</span>
                        </div>
                        {activeRefund.recipientEmail && (
                          <div className="flex justify-between text-xs gap-2 pt-1 border-t border-slate-200/70">
                            <span className="text-slate-500 shrink-0">Email nhận HĐ:</span>
                            <span className="text-sky-700 truncate">{activeRefund.recipientEmail}</span>
                          </div>
                        )}
                      </div>

                      <label className="block space-y-1.5">
                        <span className="text-xs font-semibold text-slate-700">Ghi chú đối soát (không bắt buộc)</span>
                        <textarea maxLength={1000} rows={3} value={adminNote} onChange={(e) => setAdminNote(e.target.value)}
                          placeholder="Ghi chú thêm cho hồ sơ hoàn tiền…"
                          className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500 transition-colors" />
                      </label>
                    </div>

                    <div className="rounded-2xl border border-emerald-200/90 bg-gradient-to-b from-emerald-50/70 to-white p-4 text-center space-y-3">
                      <div className="text-xs font-semibold text-emerald-800">
                        Quét mã VietQR PayOS hoàn tiền: <span className="tabular-nums">{money(activeRefund.amount)}</span>
                      </div>
                      <div className="w-60 mx-auto rounded-xl bg-white p-3.5 border border-slate-200 shadow-sm space-y-2">
                        <div className="flex items-center justify-center gap-0.5 text-sm font-extrabold tracking-tight">
                          <span className="text-rose-600">VIET</span><span className="text-blue-900">QR</span>
                        </div>
                        {payOsLoading ? (
                          <div className="w-44 h-44 mx-auto flex items-center justify-center text-xs text-slate-400">
                            Đang tạo mã QR PayOS…
                          </div>
                        ) : payOsQr?.qrCode ? (
                          <img
                            src={`https://api.qrserver.com/v1/create-qr-code/?size=200x200&data=${encodeURIComponent(payOsQr.qrCode)}`}
                            alt={`Mã VietQR PayOS hoàn tiền cho ${activeRefund.bankAccountHolder}`}
                            className="w-44 h-44 mx-auto rounded-lg border border-slate-100"
                          />
                        ) : (
                          <img
                            src={buildTransportVietQrUrl(activeRefund, 2000)}
                            alt={`Mã VietQR hoàn tiền cho ${activeRefund.bankAccountHolder}`}
                            className="w-44 h-44 mx-auto rounded-lg"
                          />
                        )}
                        <div className="pt-1.5 border-t border-slate-100 space-y-0.5">
                          <div className="text-[11px] font-bold text-slate-900 uppercase">{activeRefund.bankAccountHolder}</div>
                          <div className="text-[11px] font-mono text-slate-600">{activeRefund.bankAccountNumber}</div>
                          <div className="text-[10px] text-slate-500">{activeRefund.bankName}</div>
                        </div>
                      </div>
                      <div className="flex items-center justify-center gap-1.5 text-xs text-emerald-700 font-medium">
                        <span className="inline-block w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                        <span>Đang tự động kiểm tra giao dịch PayOS…</span>
                      </div>
                      <div className="flex items-center justify-center gap-2">
                        <button type="button" disabled={payOsChecking || !payOsQr?.orderCode} onClick={() => checkPayOsOnce(false)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-emerald-200 bg-white text-emerald-700 text-xs font-semibold hover:bg-emerald-50 cursor-pointer transition-colors disabled:opacity-50">
                          <RefreshCw size={13} className={payOsChecking ? 'animate-spin' : ''} />
                          {payOsChecking ? 'Đang kiểm tra…' : 'Kiểm tra ngay'}
                        </button>
                      </div>
                      {payOsMessage && <div className="text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1.5">{payOsMessage}</div>}
                    </div>
                  </div>
                ) : (
                  <>
                    <div className="rounded-xl bg-slate-50 border border-slate-200/80 p-3.5 text-xs space-y-1.5">
                      <div className="flex justify-between"><span className="text-slate-500">Số tiền hoàn:</span><strong className="text-slate-900 tabular-nums">{money(activeRefund.amount)}</strong></div>
                      {activeRefund.bankName && <>
                        <div className="flex justify-between"><span className="text-slate-500">Ngân hàng:</span><span className="font-semibold text-slate-800">{activeRefund.bankName}</span></div>
                        <div className="flex justify-between"><span className="text-slate-500">Số tài khoản:</span><span className="font-mono font-semibold text-slate-800">{activeRefund.bankAccountNumber}</span></div>
                        <div className="flex justify-between"><span className="text-slate-500">Chủ tài khoản:</span><span className="font-semibold text-slate-800">{activeRefund.bankAccountHolder}</span></div>
                      </>}
                      {activeRefund.recipientEmail && <div className="flex justify-between"><span className="text-slate-500">Email nhận TB/HĐ:</span><span className="text-sky-700">{activeRefund.recipientEmail}</span></div>}
                    </div>
                    <label className="block space-y-1.5">
                      <span className="text-xs font-semibold text-slate-700">
                        {modalAction === 'REJECT_CANCEL' || modalAction === 'REJECT_TRANSFER' ? 'Lý do từ chối *' : 'Ghi chú (không bắt buộc)'}
                      </span>
                      <textarea required={modalAction === 'REJECT_CANCEL' || modalAction === 'REJECT_TRANSFER'} minLength={modalAction === 'REJECT_CANCEL' || modalAction === 'REJECT_TRANSFER' ? 3 : 0} maxLength={1000} rows={3}
                        value={adminNote} onChange={(e) => setAdminNote(e.target.value)}
                        placeholder={modalAction === 'REJECT_CANCEL' || modalAction === 'REJECT_TRANSFER' ? 'Nhập lý do từ chối để doanh nghiệp theo dõi…' : 'Ghi chú thêm nếu có…'}
                        className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-sky-500/30 focus:border-sky-500 transition-colors" />
                    </label>
                  </>
                )}

                {submitError && <div className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-xl p-3">{submitError}</div>}
                <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
                  <button type="button" disabled={submitting} onClick={() => setActiveRefund(null)}
                    className="px-4 py-2 rounded-xl border border-slate-300 text-sm font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer transition-colors">
                    Đóng
                  </button>
                  {modalAction !== 'COMPLETE_TRANSFER' && (
                    <button type="submit" disabled={submitting}
                      className={`px-4 py-2 rounded-xl text-sm font-semibold text-white cursor-pointer transition-colors shadow-sm ${modalAction === 'APPROVE_CANCEL' ? 'bg-sky-600 hover:bg-sky-700' : 'bg-rose-600 hover:bg-rose-700'}`}>
                      {submitting ? 'Đang lưu…'
                        : modalAction === 'APPROVE_CANCEL' ? 'Duyệt hủy & Gửi Email'
                        : 'Xác nhận từ chối'}
                    </button>
                  )}
                </div>
              </form>
            </div>
          )}

          {refundSuccess && (
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 backdrop-blur-[2px] p-4">
              <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl border border-slate-200/80 text-center space-y-4">
                <div className="w-14 h-14 rounded-2xl bg-emerald-100 text-emerald-600 flex items-center justify-center mx-auto">
                  <CheckCircle2 size={30} />
                </div>
                <div>
                  <h3 className="text-lg font-bold text-slate-900">Hoàn tiền thành công!</h3>
                  <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                    Hệ thống đã tự động xác nhận giao dịch, gửi hóa đơn hoàn tiền qua Email và thông báo tới doanh nghiệp.
                  </p>
                </div>
                <div className="rounded-xl bg-slate-50 border border-slate-200/80 p-4 text-xs space-y-2 text-left">
                  <div className="flex justify-between gap-2"><span className="text-slate-500">Đơn dịch vụ:</span><strong className="font-mono text-slate-900 truncate">{refundSuccess.orderNumber}</strong></div>
                  <div className="flex justify-between gap-2"><span className="text-slate-500">Số tiền đã hoàn:</span><strong className="text-emerald-700 tabular-nums">{money(refundSuccess.amount)}</strong></div>
                  <div className="flex justify-between gap-2"><span className="text-slate-500">Người nhận:</span><span className="font-semibold text-slate-800 uppercase">{refundSuccess.bankAccountHolder}</span></div>
                  <div className="flex justify-between gap-2"><span className="text-slate-500">STK / Ngân hàng:</span><span className="font-mono text-slate-800">{refundSuccess.bankAccountNumber} ({refundSuccess.bankName})</span></div>
                  {refundSuccess.bankTransferRef && <div className="flex justify-between gap-2 pt-1.5 border-t border-slate-200/70"><span className="text-slate-500">Mã giao dịch:</span><span className="font-mono font-semibold text-slate-900">{refundSuccess.bankTransferRef}</span></div>}
                </div>
                <button type="button" onClick={() => setRefundSuccess(null)}
                  className="w-full py-2.5 rounded-xl bg-emerald-600 text-white text-sm font-semibold hover:bg-emerald-700 cursor-pointer transition-colors shadow-sm">
                  Hoàn tất
                </button>
              </div>
            </div>
          )}

          {tab === 'shifting' && (
            <Card title="Phí đảo container chiều xuất">
              {data.shiftingCharges.length === 0 ? <Empty>Chưa phát sinh phí đảo container nào.</Empty> : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead><tr className="text-left text-xs text-slate-500 border-b border-slate-100">
                      {['Mã phí', 'Container', 'Booking', 'Doanh nghiệp', 'Lý do', 'Số tiền', 'Trạng thái', 'Phát sinh'].map((h) => <th key={h} className="py-2 pr-4 font-semibold whitespace-nowrap">{h}</th>)}
                    </tr></thead>
                    <tbody>
                      {data.shiftingCharges.map((c) => (
                        <tr key={c.id} className="border-b border-slate-50 last:border-0">
                          <td className="py-2.5 pr-4 font-semibold tabular-nums whitespace-nowrap">{c.code}</td>
                          <td className="py-2.5 pr-4 tabular-nums">{c.containerNo}</td>
                          <td className="py-2.5 pr-4 tabular-nums text-slate-600">{c.bookingCode || '—'}</td>
                          <td className="py-2.5 pr-4 text-slate-700">{c.company || '—'}</td>
                          <td className="py-2.5 pr-4 text-slate-500 max-w-[260px] truncate" title={c.reason}>{c.reason || '—'}</td>
                          <td className="py-2.5 pr-4 font-semibold tabular-nums whitespace-nowrap">{money(c.amount)}</td>
                          <td className="py-2.5 pr-4"><Pill tone={c.status === 'PAID' ? 'green' : 'red'}>{c.status === 'PAID' ? 'Đã thanh toán' : 'Chưa thanh toán'}</Pill></td>
                          <td className="py-2.5 text-slate-500 tabular-nums whitespace-nowrap">{fmtDateTime(c.createdAt)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </Card>
          )}

          {tab === 'tariff' && (
            <Card title="Biểu phí đang áp dụng">
              <ul className="divide-y divide-slate-100">
                {data.tariff.map((t) => (
                  <li key={t.name} className="flex items-center justify-between gap-4 py-3 text-sm">
                    <span className="text-slate-800">{t.name}</span>
                    <span className="font-semibold tabular-nums text-slate-900">{money(t.amount)} <span className="text-slate-400 font-normal">/ {t.unit}</span></span>
                  </li>
                ))}
              </ul>
              <p className="mt-3 text-xs text-slate-500">Phí các dịch vụ ePort khác được quản lý tại mục &quot;Danh Mục &amp; Biểu Phí&quot;.</p>
            </Card>
          )}
        </>
      )}
    </div>
  )
}
