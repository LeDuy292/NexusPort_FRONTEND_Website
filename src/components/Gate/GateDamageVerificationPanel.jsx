import React, { useCallback, useEffect, useState } from 'react'
import { io } from 'socket.io-client'
import damageInspectionService, {
  COMPONENT_OPTIONS,
  DAMAGE_TYPE_OPTIONS,
  DISPOSITION_OPTIONS,
  FACE_OPTIONS,
  REPORT_STATUS_LABELS,
  SEVERITY_META,
} from '../../services/damageInspectionService'

const getRealtimeUrl = () => {
  if (import.meta.env.VITE_REALTIME_URL) return import.meta.env.VITE_REALTIME_URL
  if (import.meta.env.VITE_API_URL && import.meta.env.VITE_API_URL.startsWith('http')) {
    return import.meta.env.VITE_API_URL.replace(/\/api\/?$/, '')
  }
  return 'http://localhost:3001'
}

const getAuthToken = () => {
  try {
    const raw = localStorage.getItem('user') || sessionStorage.getItem('user')
    return raw ? JSON.parse(raw)?.token : null
  } catch {
    return null
  }
}

function SlaCountdown({ dueAt }) {
  const [now, setNow] = useState(Date.now())
  useEffect(() => {
    if (!dueAt) return
    const t = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(t)
  }, [dueAt])
  if (!dueAt) return null
  const diffSec = Math.floor((new Date(dueAt).getTime() - now) / 1000)
  const overdue = diffSec <= 0
  const abs = Math.abs(diffSec)
  const mm = String(Math.floor(abs / 60)).padStart(2, '0')
  const ss = String(abs % 60).padStart(2, '0')
  return (
    <span className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold border tabular-nums ${
      overdue ? 'bg-rose-600 text-white border-rose-700 animate-pulse' : 'bg-amber-50 text-amber-800 border-amber-300'
    }`}>
      <span className="material-symbols-outlined text-[13px]">timer</span>
      {overdue ? `Quá SLA ${mm}:${ss}` : `SLA còn ${mm}:${ss}`}
    </span>
  )
}

/**
 * Panel chuẩn hóa nghiệp vụ "AI kiểm tra hư hỏng container (Mức 0–3, SLA, Xác minh, Vết thủ công, Hãng tàu)".
 * Tái sử dụng ở:
 * - Trang Quét Container tại Cổng (ContainerVerification.jsx)
 * - Trang Báo Cáo Hư Hỏng Container (DamageReport.jsx)
 * - Trang Chuẩn Bị Xuất Cổng (ContainerGateOutPreparation.jsx)
 */
export default function GateDamageVerificationPanel({
  containerNo = '',
  laneCode = 'GATE-01',
  direction = 'IN',
  sourceModule = 'GATE_SCAN',
  imageDataUrl = '',
  compact = false,
  onReportCreated,
}) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [activeDetail, setActiveDetail] = useState(null)
  const [pendingReports, setPendingReports] = useState([])
  const [verifyReason, setVerifyReason] = useState('')
  const [showManualForm, setShowManualForm] = useState(false)
  const [manualFinding, setManualFinding] = useState({
    damageType: 'DENT',
    face: 'LEFT',
    component: 'SIDE_PANEL',
    estimatedDepthMm: 35,
    note: '',
  })

  const loadPendingReports = useCallback(async () => {
    try {
      const res = await damageInspectionService.listReports({ limit: 8 })
      setPendingReports(res.items || [])
    } catch { /* ignore */ }
  }, [])

  useEffect(() => {
    loadPendingReports()
  }, [loadPendingReports])

  // Realtime lắng nghe ca mức 3 & đổi trạng thái phiếu
  useEffect(() => {
    const token = getAuthToken()
    if (!token) return undefined
    let socket = null
    try {
      socket = io(getRealtimeUrl(), {
        auth: { token },
        transports: ['polling', 'websocket'],
        reconnection: true,
      })
      const refresh = () => loadPendingReports()
      socket.on('damage.severe_detected', refresh)
      socket.on('damage.report_status_changed', refresh)
      return () => {
        socket.off('damage.severe_detected', refresh)
        socket.off('damage.report_status_changed', refresh)
        socket.disconnect()
      }
    } catch {
      return undefined
    }
  }, [loadPendingReports])

  const runGateDamageScan = async (mockScenario = null) => {
    const cleanCont = String(containerNo || '').trim().toUpperCase()
    if (!cleanCont || cleanCont.length < 4) {
      setError('Vui lòng nhập hoặc chọn mã container trước khi quét kiểm tra hư hỏng.')
      return
    }
    setBusy(true)
    setError('')
    setNotice('')
    try {
      const images = imageDataUrl ? [{ face: 'LEFT', imageUrl: imageDataUrl }] : []
      const res = await damageInspectionService.submitGateScan({
        containerNo: cleanCont,
        laneCode,
        direction,
        sourceModule,
        images,
        mockScenario,
      })
      if (res?.action === 'RESCAN_REQUIRED') {
        setError(res.message || 'Ảnh mờ/thiếu sáng — vui lòng chụp lại 1 lần.')
      } else {
        setActiveDetail(res)
        setNotice(
          res?.holdBarrier
            ? `Đã giữ làn ${laneCode} — Phiếu ${res.report?.code} đang chờ giám sát xác minh (Mức ${res.report?.overall_severity}).`
            : `Đã ghi nhận phiếu ${res.report?.code} (Mức ${res.report?.overall_severity}) — Đủ điều kiện qua cổng.`
        )
        loadPendingReports()
        onReportCreated?.(res)
      }
    } catch (err) {
      setError(err?.response?.data?.message || err?.message || 'Không thể chạy kiểm tra hư hỏng AI.')
    } finally {
      setBusy(false)
    }
  }

  const handleOpenReport = async (id) => {
    setBusy(true)
    setError('')
    try {
      const detail = await damageInspectionService.getReportDetail(id)
      setActiveDetail(detail)
    } catch (err) {
      setError(err?.response?.data?.message || 'Không tải được chi tiết phiếu.')
    } finally {
      setBusy(false)
    }
  }

  const handleVerify = async (result) => {
    if (!activeDetail?.report?.id) return
    if (result === 'DOWNGRADED' && verifyReason.trim().length < 5) {
      setError('Hạ mức hư hỏng bắt buộc nhập lý do (tối thiểu 5 ký tự) để lưu nhật ký và đưa vào retrainQueue.')
      return
    }
    setBusy(true)
    setError('')
    try {
      const updated = await damageInspectionService.verifyReport(activeDetail.report.id, {
        result,
        reason: verifyReason.trim(),
      })
      setActiveDetail(updated)
      setVerifyReason('')
      setNotice(
        result === 'DOWNGRADED'
          ? 'Đã hạ mức & cho xe qua cổng (lưu vào hàng đợi retrainQueue).'
          : 'Đã xác nhận hư hỏng nặng Mức 3 — tự động tạo Incident và gửi thông báo Hãng tàu.'
      )
      loadPendingReports()
    } catch (err) {
      setError(err?.response?.data?.message || 'Không thể xác minh phiếu.')
    } finally {
      setBusy(false)
    }
  }

  const handleAddManualFinding = async (e) => {
    e.preventDefault()
    if (!activeDetail?.report?.id) return
    setBusy(true)
    setError('')
    try {
      const updated = await damageInspectionService.addManualFinding(activeDetail.report.id, {
        ...manualFinding,
        estimatedDepthMm: Number(manualFinding.estimatedDepthMm || 0) || null,
      })
      setActiveDetail(updated)
      setShowManualForm(false)
      setNotice('Đã bổ sung vết thủ công (source=MANUAL) và tự động tính lại mức độ hư hỏng.')
      loadPendingReports()
    } catch (err) {
      setError(err?.response?.data?.message || 'Không thể thêm vết thủ công.')
    } finally {
      setBusy(false)
    }
  }

  const report = activeDetail?.report
  const sevMeta = SEVERITY_META[report?.overall_severity ?? 0] || SEVERITY_META[0]
  const isSevereHold = report && report.status === 'PENDING_VERIFICATION'

  return (
    <section className={`bg-white border rounded-2xl shadow-sm overflow-hidden ${isSevereHold ? 'border-rose-400 ring-2 ring-rose-200' : 'border-slate-200'}`}>
      <div className={`px-5 py-3.5 border-b flex flex-wrap items-center justify-between gap-3 ${isSevereHold ? 'bg-rose-50 border-rose-200' : 'bg-slate-50/80 border-slate-200'}`}>
        <div className="flex items-center gap-2.5">
          <span className={`w-2.5 h-2.5 rounded-full ${isSevereHold ? 'bg-rose-600 animate-ping' : 'bg-orange-500'}`} />
          <div>
            <h3 className="text-sm font-bold text-slate-900">
              AI Giám định hư hỏng theo Quy tắc Mức 0–3 (Self-Hosted YOLOv8)
            </h3>
            <p className="text-[11px] text-slate-500">
              AI chỉ tự cho qua Mức 0–2. Mọi ca Mức 3 hoặc nghi ngờ nặng giữ làn chờ giám sát xác minh.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={() => runGateDamageScan(null)}
            className="px-3.5 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
          >
            <span className="material-symbols-outlined text-[15px] text-orange-400">auto_awesome</span>
            <span>{busy ? 'Đang quét AI...' : 'Chạy kiểm tra hư hỏng AI'}</span>
          </button>
          {!compact && (
            <button
              type="button"
              disabled={busy}
              onClick={() => runGateDamageScan('SEVERE_HOLE')}
              className="px-2.5 py-1.5 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-[11px] font-bold cursor-pointer disabled:opacity-60"
              title="Giả lập nhanh ca thủng Mức 3 để kiểm thử luồng giữ làn"
            >
              Demo Mức 3
            </button>
          )}
        </div>
      </div>

      <div className="p-4 space-y-4">
        {error && (
          <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800 font-medium">
            {error}
          </div>
        )}
        {notice && (
          <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs text-emerald-800 font-medium">
            {notice}
          </div>
        )}

        {/* Chi tiết phiếu đang mở */}
        {report && (
          <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-2.5">
              <div className="flex items-center gap-2 flex-wrap">
                <strong className="text-sm font-bold text-slate-900 tabular-nums">{report.code}</strong>
                <span className="text-xs font-semibold text-slate-700 tabular-nums">· {report.container_no}</span>
                <span className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${sevMeta.badge}`}>
                  {sevMeta.label}
                </span>
                {report.is_suspected && (
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-purple-100 text-purple-800 border border-purple-200">
                    Nghi ngờ (cần xác minh)
                  </span>
                )}
                {report.manual_inspection && (
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-200 text-slate-800">
                    MANUAL_INSPECTION
                  </span>
                )}
              </div>
              <div className="flex items-center gap-2">
                {report.status === 'PENDING_VERIFICATION' && <SlaCountdown dueAt={report.sla_verify_due_at} />}
                <span className="px-2.5 py-0.5 rounded-lg bg-white border border-slate-200 text-[11px] font-bold text-slate-700">
                  {REPORT_STATUS_LABELS[report.status] || report.status}
                </span>
              </div>
            </div>

            {/* Quy tắc kích hoạt mức 3 */}
            {Array.isArray(report.triggered_rules) && report.triggered_rules.length > 0 && (
              <div className="rounded-lg bg-rose-50 border border-rose-200 px-3 py-2 text-[11px] text-rose-800">
                <strong className="block mb-1">Quy tắc kích hoạt Mức 3:</strong>
                <div className="flex flex-wrap gap-1.5">
                  {report.triggered_rules.map((r, i) => (
                    <span key={i} className="px-2 py-0.5 rounded bg-white border border-rose-200 font-semibold">
                      {r}
                    </span>
                  ))}
                </div>
              </div>
            )}

            {/* Bảng vết phát hiện */}
            <div className="overflow-x-auto bg-white border border-slate-200 rounded-lg">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-[10px] uppercase font-bold text-slate-500">
                    <th className="py-2 px-3">Loại vết</th>
                    <th className="py-2 px-3">Mặt / Bộ phận</th>
                    <th className="py-2 px-3">Độ sâu / Diện tích</th>
                    <th className="py-2 px-3">Độ tin cậy</th>
                    <th className="py-2 px-3">Nguồn &amp; Trạng thái</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {(activeDetail.findings || []).length === 0 ? (
                    <tr>
                      <td colSpan="5" className="py-4 text-center text-slate-400">Không ghi nhận vết hư hỏng.</td>
                    </tr>
                  ) : (activeDetail.findings || []).map((f) => (
                    <tr key={f.id}>
                      <td className="py-2 px-3 font-bold text-slate-900">{f.damage_type}</td>
                      <td className="py-2 px-3 text-slate-700">{f.face} · {f.component}</td>
                      <td className="py-2 px-3 tabular-nums text-slate-600">
                        {f.estimated_depth_mm ? `${f.estimated_depth_mm} mm` : '—'}
                        {f.area_ratio ? ` · ${Math.round(Number(f.area_ratio) * 100)}%` : ''}
                      </td>
                      <td className="py-2 px-3 tabular-nums font-semibold">
                        {Math.round(Number(f.confidence || 0) * 100)}%
                        {f.is_ignored_low_conf && <span className="ml-1 text-[10px] text-slate-400">(Bỏ qua)</span>}
                      </td>
                      <td className="py-2 px-3">
                        <span className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${f.source === 'MANUAL' ? 'bg-indigo-50 text-indigo-700' : 'bg-slate-100 text-slate-700'}`}>
                          {f.source}
                        </span>
                        {f.is_pre_existing && (
                          <span className="ml-1 px-1.5 py-0.5 rounded text-[10px] font-bold bg-amber-50 text-amber-800 border border-amber-200">
                            Vết cũ
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Gợi ý container thay thế (Gate-Out mức 3) */}
            {Array.isArray(activeDetail.replacementSuggestions) && activeDetail.replacementSuggestions.length > 0 && (
              <div className="rounded-lg bg-sky-50 border border-sky-200 px-3 py-2 text-xs text-sky-900">
                <strong className="block mb-1">Gợi ý container thay thế (cùng hãng tàu &amp; ISO, đang rảnh trong bãi):</strong>
                <div className="flex flex-wrap gap-1.5">
                  {activeDetail.replacementSuggestions.map((s) => (
                    <span key={s.id} className="px-2 py-0.5 rounded bg-white border border-sky-200 font-bold tabular-nums">
                      {s.containerNo} ({s.isoType || 'ISO'})
                    </span>
                  ))}
                </div>
              </div>
            )}

            {/* Thao tác xác minh của Giám sát cổng */}
            {report.status === 'PENDING_VERIFICATION' && (
              <div className="space-y-2 pt-1">
                <textarea
                  rows={2}
                  value={verifyReason}
                  onChange={(e) => setVerifyReason(e.target.value)}
                  placeholder="Ghi chú xác minh (BẮT BUỘC nhập lý do nếu chọn Hạ mức)..."
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs focus:outline-none focus:border-orange-500"
                />
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => handleVerify('CONFIRMED')}
                    className="px-3.5 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold cursor-pointer disabled:opacity-60"
                  >
                    Xác nhận nặng (Lập Incident &amp; Gửi Hãng tàu)
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => handleVerify('DOWNGRADED')}
                    className="px-3.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer disabled:opacity-60"
                  >
                    Hạ mức &amp; Cho qua (Lưu retrainQueue)
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowManualForm((v) => !v)}
                    className="px-3 py-1.5 rounded-xl bg-white border border-slate-300 text-slate-700 hover:bg-slate-100 text-xs font-bold cursor-pointer"
                  >
                    + Thêm vết thủ công
                  </button>
                </div>
              </div>
            )}

            {/* Form thêm vết thủ công (AI bỏ sót) */}
            {showManualForm && (
              <form onSubmit={handleAddManualFinding} className="grid grid-cols-1 sm:grid-cols-4 gap-2 bg-white border border-slate-200 rounded-xl p-3">
                <select
                  value={manualFinding.damageType}
                  onChange={(e) => setManualFinding((p) => ({ ...p, damageType: e.target.value }))}
                  className="rounded-lg border border-slate-300 px-2 py-1.5 text-xs"
                >
                  {DAMAGE_TYPE_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                </select>
                <select
                  value={manualFinding.face}
                  onChange={(e) => setManualFinding((p) => ({ ...p, face: e.target.value }))}
                  className="rounded-lg border border-slate-300 px-2 py-1.5 text-xs"
                >
                  {FACE_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                </select>
                <select
                  value={manualFinding.component}
                  onChange={(e) => setManualFinding((p) => ({ ...p, component: e.target.value }))}
                  className="rounded-lg border border-slate-300 px-2 py-1.5 text-xs"
                >
                  {COMPONENT_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                </select>
                <div className="flex gap-1.5">
                  <input
                    type="number"
                    min="0"
                    value={manualFinding.estimatedDepthMm}
                    onChange={(e) => setManualFinding((p) => ({ ...p, estimatedDepthMm: e.target.value }))}
                    placeholder="Độ sâu (mm)"
                    className="w-full rounded-lg border border-slate-300 px-2 py-1.5 text-xs"
                  />
                  <button
                    type="submit"
                    disabled={busy}
                    className="px-3 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-bold cursor-pointer shrink-0"
                  >
                    Lưu
                  </button>
                </div>
              </form>
            )}
          </div>
        )}

        {/* Hàng đợi phiếu gần đây */}
        {pendingReports.length > 0 && (
          <div className="space-y-1.5">
            <div className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">
              Phiếu kiểm tra hư hỏng gần đây ({pendingReports.length})
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
              {pendingReports.slice(0, compact ? 4 : 6).map((item) => {
                const meta = SEVERITY_META[item.overall_severity ?? 0] || SEVERITY_META[0]
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleOpenReport(item.id)}
                    className={`text-left p-2.5 rounded-xl border transition-all flex items-center justify-between gap-2 cursor-pointer ${
                      item.status === 'PENDING_VERIFICATION'
                        ? 'bg-rose-50/70 border-rose-200 hover:border-rose-400'
                        : 'bg-white border-slate-200 hover:border-slate-300'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-slate-900 truncate tabular-nums">
                        {item.container_no} · <span className="font-medium text-slate-500">{item.code}</span>
                      </div>
                      <div className="text-[11px] text-slate-500">
                        {item.lane_code || 'Cổng'} · {REPORT_STATUS_LABELS[item.status] || item.status}
                      </div>
                    </div>
                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border shrink-0 ${meta.badge}`}>
                      {meta.short}
                    </span>
                  </button>
                )
              })}
            </div>
          </div>
        )}
      </div>
    </section>
  )
}
