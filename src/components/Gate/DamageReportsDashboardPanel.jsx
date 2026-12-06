import React, { useCallback, useEffect, useState } from 'react'
import damageInspectionService, {
  DISPOSITION_OPTIONS,
  REPORT_STATUS_LABELS,
  SEVERITY_META,
} from '../../services/damageInspectionService'

/**
 * Panel quản trị & hãng tàu cho chức năng AI kiểm tra hư hỏng container:
 * - mode="SHIPPING_LINE": Hãng tàu xem phiếu hư hỏng của hãng mình, chọn quyết định xử lý (Cách ly / M&R / Từ chối / Đổi cont), in PDF.
 * - mode="ADMIN": Admin xem KPI AI + cấu hình ngưỡng SeverityRuleConfig (mặc định toàn cảng hoặc theo hãng tàu) + lịch sử chỉnh sửa.
 */
export default function DamageReportsDashboardPanel({ mode = 'SHIPPING_LINE' }) {
  const [reports, setReports] = useState([])
  const [selected, setSelected] = useState(null)
  const [kpi, setKpi] = useState(null)
  const [rulesData, setRulesData] = useState({ configs: [], history: [] })
  const [disposition, setDisposition] = useState('SEND_TO_MR')
  const [dispositionNote, setDispositionNote] = useState('')
  const [ruleForm, setRuleForm] = useState({
    dentDepthSevereMm: 50,
    dentDepthModerateMm: 20,
    moderateAreaRatioSevere: 0.30,
    moderateCountSevere: 3,
    confidenceAuto: 0.85,
    confidenceReview: 0.60,
    slaVerifyMinutes: 5,
    slaLineMinutes: 60,
    changeReason: '',
  })
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')
  const [err, setErr] = useState('')

  const loadAll = useCallback(async () => {
    try {
      const [repRes, kpiRes] = await Promise.all([
        damageInspectionService.listReports({ limit: 15 }),
        damageInspectionService.getKpis().catch(() => null),
      ])
      setReports(repRes.items || [])
      if (kpiRes) setKpi(kpiRes)
      if (mode === 'ADMIN') {
        const rules = await damageInspectionService.getSeverityRules()
        setRulesData(rules)
        const globalCfg = (rules.configs || []).find((c) => !c.shipping_line_id)
        if (globalCfg) {
          setRuleForm({
            dentDepthSevereMm: Number(globalCfg.dent_depth_severe_mm || 50),
            dentDepthModerateMm: Number(globalCfg.dent_depth_moderate_mm || 20),
            moderateAreaRatioSevere: Number(globalCfg.moderate_area_ratio_severe || 0.30),
            moderateCountSevere: Number(globalCfg.moderate_count_severe || 3),
            confidenceAuto: Number(globalCfg.confidence_auto || 0.85),
            confidenceReview: Number(globalCfg.confidence_review || 0.60),
            slaVerifyMinutes: Number(globalCfg.sla_verify_minutes || 5),
            slaLineMinutes: Number(globalCfg.sla_line_minutes || 60),
            changeReason: '',
          })
        }
      }
    } catch { /* ignore */ }
  }, [mode])

  useEffect(() => {
    loadAll()
  }, [loadAll])

  const openReport = async (id) => {
    setErr('')
    setMsg('')
    try {
      const detail = await damageInspectionService.getReportDetail(id)
      setSelected(detail)
    } catch (e) {
      setErr(e?.response?.data?.message || 'Không tải được chi tiết phiếu.')
    }
  }

  const handleApplyDisposition = async () => {
    if (!selected?.report?.id) return
    setBusy(true)
    setErr('')
    setMsg('')
    try {
      const updated = await damageInspectionService.applyDisposition(selected.report.id, {
        disposition,
        note: dispositionNote.trim(),
      })
      setSelected(updated)
      setDispositionNote('')
      setMsg('Đã ghi nhận quyết định xử lý của hãng tàu thành công.')
      loadAll()
    } catch (e) {
      setErr(e?.response?.data?.message || 'Không thể lưu quyết định xử lý.')
    } finally {
      setBusy(false)
    }
  }

  const handleSaveRule = async (e) => {
    e.preventDefault()
    setBusy(true)
    setErr('')
    setMsg('')
    try {
      await damageInspectionService.saveSeverityRule(ruleForm)
      setMsg('Đã lưu cấu hình ngưỡng phân loại hư hỏng và ghi lịch sử thay đổi.')
      loadAll()
    } catch (e2) {
      setErr(e2?.response?.data?.message || 'Không thể lưu cấu hình ngưỡng.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
        <div>
          <h3 className="text-base font-bold text-slate-900">
            {mode === 'ADMIN'
              ? 'Cấu hình Ngưỡng AI Giám định Hư hỏng & KPI Toàn Cảng'
              : 'Phiếu Báo Cáo Hư Hỏng Container (AI Tại Cổng)'}
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            {mode === 'ADMIN'
              ? 'Quản trị ngưỡng phân loại mức độ (SeverityRuleConfig) và theo dõi chỉ số KPI phát hiện hư hỏng.'
              : 'Danh sách phiếu hư hỏng thuộc hãng tàu của bạn. Quyết định hướng xử lý hoặc in biên bản PDF.'}
          </p>
        </div>
        {selected && (
          <button
            type="button"
            onClick={() => window.print()}
            className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer"
          >
            In / Xuất PDF phiếu
          </button>
        )}
      </div>

      {err && <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs text-rose-800">{err}</div>}
      {msg && <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-xs text-emerald-800">{msg}</div>}

      {/* KPI Summary */}
      {kpi && (
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-3">
            <div className="text-[11px] font-semibold text-slate-500">Tổng phiếu / Đang mở</div>
            <div className="text-lg font-bold text-slate-900 tabular-nums mt-0.5">
              {kpi.totalReports} <span className="text-xs font-medium text-amber-700">({kpi.openReports} mở)</span>
            </div>
          </div>
          <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-3">
            <div className="text-[11px] font-semibold text-slate-500">Tỉ lệ phát hiện ca nặng</div>
            <div className="text-lg font-bold text-emerald-700 tabular-nums mt-0.5">{kpi.severeDetectionRatePct}%</div>
          </div>
          <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-3">
            <div className="text-[11px] font-semibold text-slate-500">Tỉ lệ báo nhầm (FP)</div>
            <div className="text-lg font-bold text-amber-700 tabular-nums mt-0.5">{kpi.falsePositiveRatePct}%</div>
          </div>
          <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-3">
            <div className="text-[11px] font-semibold text-slate-500">TB Xác minh / Hãng tàu</div>
            <div className="text-lg font-bold text-blue-700 tabular-nums mt-0.5">
              {kpi.avgVerifyMinutes}p / {kpi.avgLineResponseMinutes}p
            </div>
          </div>
        </div>
      )}

      {/* Admin: Form cấu hình SeverityRuleConfig */}
      {mode === 'ADMIN' && (
        <form onSubmit={handleSaveRule} className="rounded-xl border border-slate-200 bg-slate-50/50 p-4 space-y-3">
          <div className="text-xs font-bold text-slate-800 uppercase tracking-wider">Ngưỡng mặc định toàn cảng (SeverityRuleConfig)</div>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-xs">
            <label className="block">
              <span className="text-slate-600 font-semibold block mb-1">Móp nặng (mm)</span>
              <input type="number" step="1" value={ruleForm.dentDepthSevereMm}
                onChange={(e) => setRuleForm((p) => ({ ...p, dentDepthSevereMm: Number(e.target.value) }))}
                className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5" />
            </label>
            <label className="block">
              <span className="text-slate-600 font-semibold block mb-1">Tỉ lệ diện tích mức 2 (0–1)</span>
              <input type="number" step="0.05" min="0.05" max="1" value={ruleForm.moderateAreaRatioSevere}
                onChange={(e) => setRuleForm((p) => ({ ...p, moderateAreaRatioSevere: Number(e.target.value) }))}
                className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5" />
            </label>
            <label className="block">
              <span className="text-slate-600 font-semibold block mb-1">Số vết mức 2 → Mức 3</span>
              <input type="number" min="1" value={ruleForm.moderateCountSevere}
                onChange={(e) => setRuleForm((p) => ({ ...p, moderateCountSevere: Number(e.target.value) }))}
                className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5" />
            </label>
            <label className="block">
              <span className="text-slate-600 font-semibold block mb-1">SLA Giám sát (phút)</span>
              <input type="number" min="1" value={ruleForm.slaVerifyMinutes}
                onChange={(e) => setRuleForm((p) => ({ ...p, slaVerifyMinutes: Number(e.target.value) }))}
                className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5" />
            </label>
            <label className="block">
              <span className="text-slate-600 font-semibold block mb-1">Confidence Auto (≥)</span>
              <input type="number" step="0.05" min="0.5" max="1" value={ruleForm.confidenceAuto}
                onChange={(e) => setRuleForm((p) => ({ ...p, confidenceAuto: Number(e.target.value) }))}
                className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5" />
            </label>
            <label className="block">
              <span className="text-slate-600 font-semibold block mb-1">Confidence Review (≥)</span>
              <input type="number" step="0.05" min="0.1" max="0.95" value={ruleForm.confidenceReview}
                onChange={(e) => setRuleForm((p) => ({ ...p, confidenceReview: Number(e.target.value) }))}
                className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5" />
            </label>
            <label className="block col-span-2">
              <span className="text-slate-600 font-semibold block mb-1">Lý do cập nhật (lưu lịch sử)</span>
              <div className="flex gap-2">
                <input type="text" value={ruleForm.changeReason} placeholder="VD: Điều chỉnh ngưỡng mùa mưa..."
                  onChange={(e) => setRuleForm((p) => ({ ...p, changeReason: e.target.value }))}
                  className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5" />
                <button type="submit" disabled={busy} className="px-4 py-1.5 rounded-lg bg-orange-500 hover:bg-orange-600 text-white font-bold shrink-0 cursor-pointer">
                  Lưu
                </button>
              </div>
            </label>
          </div>
          {rulesData.history?.length > 0 && (
            <div className="text-[11px] text-slate-500 pt-1">
              Lần sửa gần nhất: v{rulesData.history[0].version} bởi <strong>{rulesData.history[0].updated_by_name || 'Admin'}</strong> ({rulesData.history[0].change_reason})
            </div>
          )}
        </form>
      )}

      {/* Danh sách phiếu hư hỏng */}
      <div className="overflow-x-auto border border-slate-200 rounded-xl">
        <table className="w-full text-left border-collapse text-xs">
          <thead>
            <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold text-slate-500 uppercase">
              <th className="py-2.5 px-3">Mã phiếu</th>
              <th className="py-2.5 px-3">Container</th>
              <th className="py-2.5 px-3">Mức độ</th>
              <th className="py-2.5 px-3">Trạng thái</th>
              <th className="py-2.5 px-3">Quyết định</th>
              <th className="py-2.5 px-3 text-right">Thao tác</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {reports.length === 0 ? (
              <tr>
                <td colSpan="6" className="py-6 text-center text-slate-400">Chưa có phiếu báo cáo hư hỏng nào.</td>
              </tr>
            ) : reports.map((r) => {
              const meta = SEVERITY_META[r.overall_severity ?? 0] || SEVERITY_META[0]
              return (
                <tr key={r.id} className="hover:bg-slate-50/70">
                  <td className="py-2.5 px-3 font-bold text-slate-900 tabular-nums">{r.code}</td>
                  <td className="py-2.5 px-3 font-semibold text-slate-800 tabular-nums">{r.container_no}</td>
                  <td className="py-2.5 px-3">
                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${meta.badge}`}>
                      {meta.short}
                    </span>
                  </td>
                  <td className="py-2.5 px-3 font-medium text-slate-700">{REPORT_STATUS_LABELS[r.status] || r.status}</td>
                  <td className="py-2.5 px-3 text-slate-600">{r.disposition || '—'}</td>
                  <td className="py-2.5 px-3 text-right">
                    <button
                      type="button"
                      onClick={() => openReport(r.id)}
                      className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 font-semibold cursor-pointer"
                    >
                      Chi tiết
                    </button>
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>

      {/* Chi tiết phiếu & Quyết định của Hãng tàu */}
      {selected?.report && (
        <div className="rounded-xl border border-blue-200 bg-blue-50/40 p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-sm font-bold text-slate-900 tabular-nums">
              {selected.report.code} · Container {selected.report.container_no}
            </div>
            <span className="text-xs font-semibold text-slate-600">
              {REPORT_STATUS_LABELS[selected.report.status] || selected.report.status}
            </span>
          </div>

          {selected.report.status === 'AWAITING_LINE_DECISION' && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1">
              <select
                value={disposition}
                onChange={(e) => setDisposition(e.target.value)}
                className="rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs font-semibold"
              >
                {DISPOSITION_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
              </select>
              <input
                type="text"
                value={dispositionNote}
                onChange={(e) => setDispositionNote(e.target.value)}
                placeholder="Ghi chú hướng xử lý của hãng tàu..."
                className="rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs"
              />
              <button
                type="button"
                disabled={busy}
                onClick={handleApplyDisposition}
                className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold cursor-pointer disabled:opacity-60"
              >
                Xác nhận quyết định xử lý
              </button>
            </div>
          )}
        </div>
      )}
    </section>
  )
}
