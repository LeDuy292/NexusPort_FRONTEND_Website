import { useEffect, useState } from 'react'
import { BarChart3, Loader2, Save, Settings, ShieldCheck } from 'lucide-react'
import { eportDocCheckService } from '../../services/eportDocCheckService'

export default function AdminDocCheckConfigPanel() {
  const [tab, setTab] = useState('kpi')
  const [stats, setStats] = useState(null)
  const [rules, setRules] = useState(null)
  const [requirements, setRequirements] = useState([])
  const [catalog, setCatalog] = useState([])
  const [loading, setLoading] = useState(false)
  const [saving, setSaving] = useState(false)
  const [msg, setMsg] = useState('')

  const loadAll = async () => {
    setLoading(true)
    try {
      const [s, r, reqs, cat] = await Promise.all([
        eportDocCheckService.getDocCheckStats(),
        eportDocCheckService.getDocRules(),
        eportDocCheckService.listDocRequirements(),
        eportDocCheckService.listErrorCatalog(),
      ])
      setStats(s)
      setRules(r)
      setRequirements(Array.isArray(reqs) ? reqs : [])
      setCatalog(Array.isArray(cat) ? cat : [])
    } catch (err) {
      setMsg(err?.response?.data?.message || 'Không tải được cấu hình AI chứng từ.')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadAll()
  }, [])

  const handleSaveRules = async (e) => {
    e.preventDefault()
    if (!rules) return
    setSaving(true)
    setMsg('')
    try {
      const updated = await eportDocCheckService.updateDocRules({
        ocrConfidenceMin: Number(rules.ocrConfidenceMin),
        maxFileSizeMb: Number(rules.maxFileSizeMb),
        reviewSlaMinutes: Number(rules.reviewSlaMinutes),
        fraudSlaMinutes: Number(rules.fraudSlaMinutes),
        claimTimeoutMinutes: Number(rules.claimTimeoutMinutes),
        invalidExpireHours: Number(rules.invalidExpireHours),
        recheckIntervalMinutes: Number(rules.recheckIntervalMinutes),
      })
      setRules(updated)
      setMsg(`Đã lưu cấu hình ngưỡng v${updated.version} thành công.`)
    } catch (err) {
      setMsg(err?.response?.data?.message || 'Lưu cấu hình thất bại.')
    } finally {
      setSaving(false)
    }
  }

  const toggleReqRequired = async (req) => {
    try {
      await eportDocCheckService.updateDocRequirement(req.id, { required: !req.required })
      await loadAll()
    } catch (err) {
      setMsg(err?.response?.data?.message || 'Cập nhật chứng từ thất bại.')
    }
  }

  return (
    <div className="mt-6 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
        <div>
          <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
            <ShieldCheck size={17} className="text-sky-600" />
            Quản Trị AI Kiểm Tra Chứng Từ ePort (Chiều Nhập & Chiều Xuất)
          </h3>
          <p className="text-xs text-slate-500">
            Cấu hình chứng từ theo luồng Nhập/Xuất, ngưỡng OCR/SLA, danh mục mã lỗi DOC-01..DOC-15 và KPI vận hành.
          </p>
        </div>
        <div className="flex items-center gap-1.5 bg-slate-100 p-1 rounded-xl">
          {[
            { id: 'kpi', label: 'KPI Thống kê', icon: BarChart3 },
            { id: 'rules', label: 'Ngưỡng & SLA', icon: Settings },
            { id: 'reqs', label: 'Chứng từ Nhập/Xuất', icon: ShieldCheck },
            { id: 'catalog', label: 'Mã lỗi (DOC-01..15)', icon: ShieldCheck },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                tab === t.id ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {msg && (
        <div className="p-2.5 rounded-xl bg-sky-50 border border-sky-200 text-xs text-sky-800">{msg}</div>
      )}

      {loading ? (
        <div className="py-8 flex items-center justify-center gap-2 text-xs text-slate-500">
          <Loader2 size={15} className="animate-spin" /> Đang tải dữ liệu...
        </div>
      ) : tab === 'kpi' && stats?.summary ? (
        <div className="space-y-4">
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            {[
              { label: 'Tổng đơn kiểm tra', value: stats.summary.totalOrders, sub: `Nhập: ${stats.summary.importOrders} · Xuất: ${stats.summary.exportOrders}` },
              { label: 'Độ chính xác OCR (ước tính)', value: `${stats.summary.ocrAccuracyRate}%`, sub: 'Mục tiêu ≥ 98%' },
              { label: 'Thời gian kiểm tra TB', value: `${(stats.summary.avgCheckDurationMs / 1000).toFixed(2)}s`, sub: 'Mục tiêu ≤ 10s' },
              { label: 'Tỉ lệ duyệt tay / Báo nhầm', value: `${stats.summary.manualReviewRate}% / ${stats.summary.aiFalsePositiveRate}%`, sub: `Retrain queue: ${stats.summary.retrainQueueCount}` },
            ].map((k, idx) => (
              <div key={idx} className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/60">
                <div className="text-[11px] text-slate-500">{k.label}</div>
                <div className="text-lg font-bold text-slate-900 mt-1">{k.value}</div>
                <div className="text-[10px] text-slate-400 mt-0.5">{k.sub}</div>
              </div>
            ))}
          </div>
          {(stats.errorsByCode || []).length > 0 && (
            <div className="rounded-xl border border-slate-200 overflow-hidden">
              <table className="w-full text-xs">
                <thead className="bg-slate-50 text-slate-600">
                  <tr>
                    <th className="text-left px-3 py-2">Mã lỗi</th>
                    <th className="text-left px-3 py-2">Mức độ</th>
                    <th className="text-right px-3 py-2">Số lần phát hiện</th>
                  </tr>
                </thead>
                <tbody>
                  {stats.errorsByCode.map((row) => (
                    <tr key={`${row.code}-${row.level}`} className="border-t border-slate-100">
                      <td className="px-3 py-2 font-mono font-bold">{row.code}</td>
                      <td className="px-3 py-2">{row.level}</td>
                      <td className="px-3 py-2 text-right font-semibold">{row.count}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ) : tab === 'rules' && rules ? (
        <form onSubmit={handleSaveRules} className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
          {[
            { key: 'ocrConfidenceMin', label: 'Ngưỡng tin cậy OCR (0.5–0.99)', step: '0.01' },
            { key: 'maxFileSizeMb', label: 'Dung lượng file tối đa (MB)', step: '1' },
            { key: 'reviewSlaMinutes', label: 'SLA duyệt hồ sơ (phút)', step: '1' },
            { key: 'fraudSlaMinutes', label: 'SLA xác minh mức D (phút)', step: '1' },
            { key: 'claimTimeoutMinutes', label: 'Thời hạn Claim đơn (phút)', step: '1' },
            { key: 'invalidExpireHours', label: 'Tự hết hạn DOC_INVALID (giờ)', step: '1' },
          ].map((f) => (
            <label key={f.key} className="block space-y-1">
              <span className="text-slate-600 font-medium">{f.label}</span>
              <input
                type="number"
                step={f.step}
                value={rules[f.key] ?? ''}
                onChange={(e) => setRules({ ...rules, [f.key]: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5"
              />
            </label>
          ))}
          <div className="md:col-span-3 flex justify-end pt-2">
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-bold bg-sky-600 hover:bg-sky-700 text-white cursor-pointer disabled:opacity-50"
            >
              <Save size={14} /> {saving ? 'Đang lưu...' : `Lưu cấu hình (v${rules.version})`}
            </button>
          </div>
        </form>
      ) : tab === 'reqs' ? (
        <div className="rounded-xl border border-slate-200 overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-slate-50 text-slate-600">
              <tr>
                <th className="text-left px-3 py-2">Luồng dịch vụ</th>
                <th className="text-left px-3 py-2">Loại chứng từ</th>
                <th className="text-left px-3 py-2">Tên hiển thị</th>
                <th className="text-left px-3 py-2">Điều kiện</th>
                <th className="text-center px-3 py-2">Bắt buộc</th>
              </tr>
            </thead>
            <tbody>
              {requirements.map((r) => (
                <tr key={r.id} className="border-t border-slate-100">
                  <td className="px-3 py-2 font-mono">{r.service_type}</td>
                  <td className="px-3 py-2 font-mono font-semibold">{r.document_type}</td>
                  <td className="px-3 py-2">{r.display_name}</td>
                  <td className="px-3 py-2 text-slate-500">{r.condition_expr || 'Mặc định'}</td>
                  <td className="px-3 py-2 text-center">
                    <button
                      type="button"
                      onClick={() => toggleReqRequired(r)}
                      className={`px-2 py-0.5 rounded-full text-[10px] font-bold cursor-pointer ${
                        r.required ? 'bg-rose-100 text-rose-700' : 'bg-slate-100 text-slate-600'
                      }`}
                    >
                      {r.required ? 'Bắt buộc' : 'Có điều kiện'}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="rounded-xl border border-slate-200 overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-slate-50 text-slate-600">
              <tr>
                <th className="text-left px-3 py-2">Mã</th>
                <th className="text-left px-3 py-2">Mức</th>
                <th className="text-left px-3 py-2">Mô tả lỗi</th>
                <th className="text-left px-3 py-2">Bên khắc phục</th>
              </tr>
            </thead>
            <tbody>
              {catalog.map((c) => (
                <tr key={c.code} className="border-t border-slate-100">
                  <td className="px-3 py-2 font-mono font-bold">{c.code}</td>
                  <td className="px-3 py-2 font-mono">{c.level}</td>
                  <td className="px-3 py-2">{c.title}</td>
                  <td className="px-3 py-2 text-slate-500">{c.responsible_party}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
