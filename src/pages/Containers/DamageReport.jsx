import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import apiClient from '../../services/apiClient'
import { yardIncidentService, compressImageToDataUrl } from '../../services/yardIncidentService'
import { aiVisionService } from '../../services/aiVisionService'

const SEVERITIES = [
  { key: 'light', api: 'LOW', label: 'Nhẹ', hint: 'Thẩm mỹ, không ảnh hưởng vận hành' },
  { key: 'medium', api: 'MEDIUM', label: 'Vừa', hint: 'Cần sửa chữa' },
  { key: 'severe', api: 'HIGH', label: 'Nặng', hint: 'Hỏng cấu trúc, cần dừng tác nghiệp' },
]
const DAMAGE_TYPES = ['Móp', 'Trầy xước', 'Thủng', 'Đứt niêm phong', 'Rỉ sét', 'Biến dạng cấu trúc']
const FACES = [
  { key: 'top', label: 'Nóc', cls: 'col-start-2 h-16' },
  { key: 'left', label: 'Hông trái', cls: 'col-start-1 h-32' },
  { key: 'front', label: 'Mặt trước', cls: 'col-start-2 h-32' },
  { key: 'right', label: 'Hông phải', cls: 'col-start-3 h-32' },
  { key: 'back', label: 'Mặt sau (cửa)', cls: 'col-start-2 h-32 mt-2' },
]
const FACE_LABEL = Object.fromEntries(FACES.map((f) => [f.key, f.label]))
const MAX_PHOTOS = 6

const inputCls = 'w-full h-10 rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-orange-400 focus:ring-2 focus:ring-orange-100'

// Kiểm tra số container theo ISO 6346: 3 chữ chủ sở hữu + U/J/Z + 6 số + 1 số kiểm tra
const ISO_LETTER_VALUES = (() => {
  const map = {}
  let v = 10
  for (const ch of 'ABCDEFGHIJKLMNOPQRSTUVWXYZ') {
    if (v % 11 === 0) v += 1
    map[ch] = v
    v += 1
  }
  return map
})()
function isIso6346(no) {
  if (!/^[A-Z]{3}[UJZ]\d{7}$/.test(no)) return false
  let sum = 0
  for (let i = 0; i < 10; i += 1) {
    const ch = no[i]
    const val = /\d/.test(ch) ? Number(ch) : ISO_LETTER_VALUES[ch]
    sum += val * 2 ** i
  }
  return (sum % 11) % 10 === Number(no[10])
}

export default function DamageReport() {
  const navigate = useNavigate()
  const [yardContainers, setYardContainers] = useState([])
  const [query, setQuery] = useState('')
  const [severity, setSeverity] = useState('light')
  const [damageType, setDamageType] = useState(DAMAGE_TYPES[0])
  const [marks, setMarks] = useState([])
  const [description, setDescription] = useState('')
  const [photos, setPhotos] = useState([])
  const [aiBusy, setAiBusy] = useState(false)
  const [aiReport, setAiReport] = useState(null)
  const [aiInspectedPhotoUrl, setAiInspectedPhotoUrl] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [sent, setSent] = useState(null)
  const fileRef = useRef(null)

  // Danh sách container đang trong bãi (dữ liệu thật) để tra cứu nhanh
  useEffect(() => {
    let alive = true
    apiClient.get('/yard/containers')
      .then((res) => { if (alive) setYardContainers(res.data?.data?.items || []) })
      .catch(() => {})
    return () => { alive = false }
  }, [])

  const containerNo = query.replace(/[^A-Za-z0-9]/g, '').toUpperCase()
  const found = useMemo(() => yardContainers.find((c) => c.containerNo === containerNo) || null, [yardContainers, containerNo])
  const suggestions = useMemo(() => (containerNo.length >= 2 && !found
    ? yardContainers.filter((c) => c.containerNo.includes(containerNo)).slice(0, 6)
    : []), [yardContainers, containerNo, found])

  const addMark = (e, face) => {
    const rect = e.currentTarget.getBoundingClientRect()
    const x = ((e.clientX - rect.left) / rect.width) * 100
    const y = ((e.clientY - rect.top) / rect.height) * 100
    setMarks((prev) => [...prev, { x, y, face }].slice(0, 30))
  }

  const addPhotos = async (event) => {
    const files = Array.from(event.target.files || []).slice(0, MAX_PHOTOS - photos.length)
    event.target.value = ''
    if (!files.length) return
    setError('')
    try {
      const added = await Promise.all(files.map(async (f) => ({ dataUrl: await compressImageToDataUrl(f), name: f.name })))
      setPhotos((prev) => [...prev, ...added].slice(0, MAX_PHOTOS))
      // Tự động chạy AI giám định ngay khi người dùng vừa tải ảnh vỏ container lên
      if (added[0]?.dataUrl) {
        void runAiInspection(added[0].dataUrl)
      }
    } catch (e) {
      setError(e.message || 'Không thêm được ảnh.')
    }
  }

  const runAiInspection = async (photoDataUrl) => {
    const targetPhoto = photoDataUrl || photos[0]?.dataUrl
    if (!targetPhoto || aiBusy) return
    setAiBusy(true)
    setAiInspectedPhotoUrl(targetPhoto)
    setError('')
    try {
      const result = await aiVisionService.inspectContainerCondition(targetPhoto, {
        expectedContainerNo: containerNo,
        expectedSealNo: found?.sealNo || '',
      })
      setAiReport(result)
      if (result?.detectedContainerNo && !containerNo) {
        setQuery(result.detectedContainerNo)
      }
      if (result?.condition === 'DAMAGED') {
        if (result.damageType && DAMAGE_TYPES.includes(result.damageType)) {
          setDamageType(result.damageType)
        }
        if (result.severity && SEVERITIES.some((s) => s.key === result.severity)) {
          setSeverity(result.severity)
        }
      }
      if (result?.condition !== 'NOT_A_CONTAINER' && result?.suggestedDescription && !description.trim()) {
        setDescription(result.suggestedDescription)
      }
    } catch (e) {
      setError(e?.response?.data?.message || e?.message || 'AI giám định ảnh tạm thời không khả dụng.')
    } finally {
      setAiBusy(false)
    }
  }

  const submit = async () => {
    if (busy) return
    // Mã container bắt buộc, đúng chuẩn ISO 6346 (4 chữ + 7 số, số cuối là số kiểm tra)
    if (!containerNo) { setError('Vui lòng nhập mã container.'); return }
    if (!isIso6346(containerNo)) { setError('Mã container không hợp lệ: cần 4 chữ cái + 7 chữ số theo chuẩn ISO 6346 (ví dụ TGHU9350075).'); return }
    if (description.trim().length < 5) { setError('Mô tả chi tiết hư hỏng (ít nhất vài từ).'); return }
    setBusy(true)
    setError('')
    try {
      const sev = SEVERITIES.find((s) => s.key === severity)
      const report = await yardIncidentService.create({
        type: `Hư hỏng container: ${damageType}`,
        severity: sev.api,
        location: found ? `Block ${found.block} (${found.position})` : 'Chưa xác định vị trí bãi',
        containerNo,
        description: description.trim(),
        photos: photos.map((p) => p.dataUrl),
        details: {
          kind: 'CONTAINER_DAMAGE',
          damageType,
          marks,
          aiInspection: aiReport ? {
            provider: aiReport.provider,
            condition: aiReport.condition,
            detectedContainerNo: aiReport.detectedContainerNo,
            containerIsoValid: aiReport.containerIsoValid,
            detectedSealNo: aiReport.detectedSealNo,
            sealStatus: aiReport.sealStatus,
            confidence: aiReport.confidence,
            visualCaption: aiReport.visualCaption,
          } : null,
          container: found ? { type: found.type, line: found.line, position: found.position, sealNo: found.sealNo } : null,
        },
      })
      setSent(report)
    } catch (err) {
      setError(err?.response?.data?.message || err?.message || 'Không gửi được báo cáo. Vui lòng thử lại.')
    } finally {
      setBusy(false)
    }
  }

  const reset = () => {
    setSent(null); setQuery(''); setSeverity('light'); setDamageType(DAMAGE_TYPES[0]); setMarks([]); setDescription(''); setPhotos([]); setAiReport(null); setError('')
  }

  if (sent) {
    return (
      <div className="p-6 md:p-8 w-full max-w-2xl mx-auto font-sans space-y-5">
        <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-6 text-center space-y-2">
          <span className="material-symbols-outlined text-5xl text-emerald-600">check_circle</span>
          <h2 className="text-xl font-bold text-emerald-900">Đã gửi báo cáo hư hỏng tới Dispatcher</h2>
          <p className="text-sm text-emerald-800">Mã báo cáo <strong className="tabular-nums">{sent.code}</strong>{sent.containerNo ? <> · container <strong className="tabular-nums">{sent.containerNo}</strong></> : null}</p>
        </div>
        {sent.details?.damageCharge?.status === 'PENDING_APPROVAL' && (
          <div className="rounded-2xl border border-amber-300 bg-amber-50 p-5 space-y-1.5 text-sm text-amber-950">
            <div className="flex items-center gap-2 font-bold text-amber-900">
              <span className="material-symbols-outlined text-lg text-amber-700">pending_actions</span>
              <span>Chờ Dispatcher duyệt phí hư hỏng (chiều nhập)</span>
            </div>
            <p className="text-xs text-amber-900">
              Phí đề xuất: <strong className="tabular-nums">{Number(sent.details.damageCharge.proposedAmount || 0).toLocaleString('vi-VN')} đ</strong>.
              Phí chỉ được tính sau khi Dispatcher duyệt; trong thời gian chờ, container tạm chưa được xuất cổng.
            </p>
          </div>
        )}
        {sent.details?.direction === 'EXPORT' && (
          <div className={`rounded-2xl border p-5 space-y-1.5 text-sm ${sent.details.loadingHold ? 'border-rose-300 bg-rose-50 text-rose-950' : 'border-slate-200 bg-slate-50 text-slate-800'}`}>
            <p className="font-bold">Container chiều xuất · không thu phí</p>
            <p className="text-xs">
              {sent.details.loadingHold
                ? 'Hư hỏng từ mức vừa trở lên: cảng tạm giữ container, chưa xếp lên tàu cho đến khi sửa chữa hoặc đổi container. Đã thông báo Công ty vận tải và Hãng tàu.'
                : 'Đã ghi nhận hư hỏng và thông báo Công ty vận tải, Hãng tàu.'}
            </p>
          </div>
        )}
        {sent.damageCharge && (
          <div className="rounded-2xl border border-amber-300 bg-amber-50 p-5 space-y-1.5 text-sm text-amber-950">
            <div className="flex items-center gap-2 font-bold text-amber-900">
              <span className="material-symbols-outlined text-lg text-amber-700">payments</span>
              <span>Đã tính phí hư hỏng container chiều nhập &amp; gửi Công ty vận tải thanh toán</span>
            </div>
            <p className="text-xs text-amber-900">
              Mã khoản phí: <strong className="font-mono">{sent.damageCharge.code}</strong> · Số tiền:{' '}
              <strong className="tabular-nums">{Number(sent.damageCharge.amount || 0).toLocaleString('vi-VN')} đ</strong>
            </p>
            <p className="text-xs text-amber-800">
              Khoản phí đã được chuyển tới mục <strong>Hóa đơn / Phí phát sinh</strong> của Công ty vận tải. Container sẽ bị tạm khóa xuất cổng cho đến khi thanh toán hoàn tất.
            </p>
          </div>
        )}
        <div className="flex gap-3">
          <button onClick={reset} className="flex-1 h-11 rounded-xl bg-orange-500 hover:bg-orange-600 text-white text-sm font-semibold cursor-pointer transition-colors">Báo cáo container khác</button>
          <button onClick={() => navigate('/')} className="px-6 h-11 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-sm font-semibold cursor-pointer">Về trang chủ</button>
        </div>
      </div>
    )
  }

  return (
    <div className="p-6 md:p-8 w-full flex flex-col lg:flex-row gap-6 font-sans">
      {/* Cột trái: container + mức độ + mô tả */}
      <div className="w-full lg:w-1/3 flex flex-col gap-4">
        <section className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm relative">
          <label className="block text-xs font-semibold text-slate-600 mb-1.5">Mã container <span className="text-red-500">*</span></label>
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value.toUpperCase())}
            placeholder="Nhập mã container (ví dụ TGHU9350075)"
            maxLength={13}
            required
            aria-required="true"
            className={`${inputCls} tabular-nums uppercase placeholder:normal-case`}
          />
          {suggestions.length > 0 && (
            <ul className="absolute left-5 right-5 top-[76px] z-20 rounded-xl border border-slate-200 bg-white shadow-xl p-1">
              {suggestions.map((c) => (
                <li key={c.containerNo}>
                  <button type="button" onClick={() => setQuery(c.containerNo)} className="w-full text-left px-3 py-2 rounded-lg hover:bg-slate-50 cursor-pointer flex items-center justify-between gap-3">
                    <span className="text-sm font-semibold text-slate-800 tabular-nums">{c.containerNo}</span>
                    <span className="text-xs text-slate-500 tabular-nums">{c.position}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}

          {containerNo.length >= 4 && (found ? (
            <div className="mt-4 rounded-xl border border-orange-200 bg-orange-50/60 p-4 space-y-1.5">
              <div className="text-lg font-bold text-slate-900 tabular-nums">{found.containerNo}</div>
              <div className="text-xs text-slate-600">{[found.line, found.type].filter(Boolean).join(' · ') || '—'}</div>
              <div className="text-xs text-slate-700">Vị trí bãi: <strong className="tabular-nums">{found.position}</strong></div>
              {found.sealNo ? <div className="text-xs text-slate-700">Số seal: <strong className="tabular-nums">{found.sealNo}</strong></div> : null}
            </div>
          ) : (
            <p className="mt-3 text-xs text-amber-700">Không thấy container này trong bãi. Báo cáo vẫn được gửi theo mã bạn nhập.</p>
          ))}
        </section>

        <section className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm space-y-4">
          <div>
            <h4 className="text-sm font-bold text-slate-900 mb-2">Mức độ nghiêm trọng</h4>
            <div className="space-y-2">
              {SEVERITIES.map((s) => (
                <label key={s.key} className={`flex items-start gap-3 rounded-xl border px-3 py-2 cursor-pointer transition-colors ${severity === s.key ? 'border-orange-400 bg-orange-50' : 'border-slate-200 hover:bg-slate-50'}`}>
                  <input type="radio" name="sev" checked={severity === s.key} onChange={() => setSeverity(s.key)} className="mt-1 accent-orange-500" />
                  <span>
                    <span className="block text-sm font-semibold text-slate-900">{s.label}</span>
                    <span className="block text-[11px] text-slate-500">{s.hint}</span>
                  </span>
                </label>
              ))}
            </div>
          </div>
          <div>
            <h4 className="text-sm font-bold text-slate-900 mb-2">Mô tả chi tiết <span className="text-red-500">*</span></h4>
            <textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              rows={4}
              maxLength={4000}
              placeholder="Mô tả hư hỏng: ở đâu, mức độ, có ảnh hưởng đến hàng hóa không…"
              className="w-full p-3 rounded-xl border border-slate-200 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-orange-400 focus:ring-2 focus:ring-orange-100 resize-none"
            />
          </div>
        </section>
      </div>

      {/* Cột phải: loại hư hỏng + sơ đồ + ảnh + gửi */}
      <div className="w-full lg:w-2/3 flex flex-col gap-4">
        <section className="bg-white rounded-2xl p-6 border border-slate-200 shadow-sm flex flex-col gap-6">
          <div>
            <h4 className="text-sm font-bold text-slate-900 mb-3">Loại hư hỏng</h4>
            <div className="flex flex-wrap gap-2">
              {DAMAGE_TYPES.map((t) => (
                <button key={t} type="button" onClick={() => setDamageType(t)}
                  className={`px-4 h-9 rounded-full text-xs font-semibold transition-colors cursor-pointer ${damageType === t ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'}`}>
                  {t}
                </button>
              ))}
            </div>
          </div>

          <div>
            <div className="flex justify-between items-center mb-3">
              <h4 className="text-sm font-bold text-slate-900">Đánh dấu vị trí hư hỏng</h4>
              <div className="flex items-center gap-3 text-xs text-slate-500">
                <span>Bấm lên mặt container để thêm điểm</span>
                {marks.length > 0 && (
                  <button type="button" onClick={() => setMarks([])} className="font-semibold text-orange-600 hover:text-orange-700 cursor-pointer">Xóa tất cả ({marks.length})</button>
                )}
              </div>
            </div>
            <div className="bg-slate-100 border border-slate-200 rounded-xl p-6">
              <div className="grid grid-cols-3 gap-3 max-w-[480px] mx-auto select-none">
                {FACES.map((f) => {
                  const faceMarks = marks.map((m, idx) => ({ ...m, idx })).filter((m) => m.face === f.key)
                  return (
                    <div key={f.key} onClick={(e) => addMark(e, f.key)}
                      className={`${f.cls} border-2 border-slate-300 bg-white relative cursor-crosshair flex items-center justify-center text-[11px] text-slate-400 rounded-md hover:border-orange-300 transition-colors`}>
                      {f.label}
                      {faceMarks.map((m) => (
                        <button key={m.idx} type="button" title="Bấm để xóa điểm này"
                          onClick={(e) => { e.stopPropagation(); setMarks((prev) => prev.filter((_, i) => i !== m.idx)) }}
                          className="absolute w-4 h-4 bg-orange-500 text-white text-[9px] font-bold rounded-full -translate-x-1/2 -translate-y-1/2 flex items-center justify-center cursor-pointer"
                          style={{ left: `${m.x}%`, top: `${m.y}%` }}>
                          {m.idx + 1}
                        </button>
                      ))}
                    </div>
                  )
                })}
              </div>
            </div>
            {marks.length > 0 && (
              <p className="text-xs text-slate-500 mt-2">
                {marks.length} điểm: {[...new Set(marks.map((m) => FACE_LABEL[m.face]))].join(', ')}
              </p>
            )}
          </div>
        </section>

        <section className="bg-white rounded-2xl p-5 border border-slate-200 shadow-sm space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h4 className="text-sm font-bold text-slate-900">Ảnh chụp bằng chứng & AI Giám định vỏ EIR</h4>
              <p className="text-[11px] text-slate-500">Tải ảnh container để AI tự đọc mã ISO 6346, kiểm tra seal và gợi ý biên bản hư hỏng</p>
            </div>
            <div className="flex items-center gap-2.5">
              {photos.length > 0 && (
                <button
                  type="button"
                  disabled={aiBusy}
                  onClick={() => runAiInspection(photos[0]?.dataUrl)}
                  className="px-3.5 h-9 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-60 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-colors"
                >
                  <span className={`material-symbols-outlined text-base ${aiBusy ? 'animate-spin' : ''}`}>
                    {aiBusy ? 'progress_activity' : 'auto_awesome'}
                  </span>
                  {aiBusy ? 'AI đang giám định…' : 'AI Giám định ảnh'}
                </button>
              )}
              <span className="text-xs text-slate-500 tabular-nums">{photos.length} / {MAX_PHOTOS}</span>
            </div>
          </div>
          <input ref={fileRef} type="file" accept="image/*" capture="environment" multiple className="hidden" onChange={addPhotos} />
          <div className="flex gap-3 flex-wrap">
            {photos.map((p, i) => (
              <div key={i} className="relative w-24 h-24 rounded-xl overflow-hidden border border-slate-200 shrink-0 group">
                <img src={p.dataUrl} alt={p.name} className="w-full h-full object-cover" />
                <button
                  type="button"
                  title="Phân tích ảnh này bằng AI"
                  disabled={aiBusy}
                  onClick={() => runAiInspection(p.dataUrl)}
                  className="absolute bottom-1 left-1 px-1.5 h-5 rounded-md bg-slate-900/80 hover:bg-orange-600 text-white text-[10px] font-bold flex items-center gap-0.5 cursor-pointer"
                >
                  <span className="material-symbols-outlined text-[12px]">auto_awesome</span>AI
                </button>
                <button type="button" aria-label="Xóa ảnh" onClick={() => setPhotos((prev) => prev.filter((_, j) => j !== i))}
                  className="absolute top-1 right-1 w-5 h-5 rounded-full bg-slate-900/70 text-white text-xs leading-5 cursor-pointer">×</button>
              </div>
            ))}
            {photos.length < MAX_PHOTOS && (
              <button type="button" onClick={() => fileRef.current?.click()}
                className="w-24 h-24 rounded-xl border-2 border-dashed border-slate-300 hover:border-orange-400 hover:text-orange-600 text-slate-400 flex flex-col items-center justify-center gap-1 text-xs cursor-pointer transition-colors shrink-0">
                <span className="material-symbols-outlined text-2xl">add_a_photo</span>
                Thêm ảnh
              </button>
            )}
          </div>

          {aiReport && (
            <div
              className={`rounded-xl border p-3.5 text-xs space-y-2 ${
                aiReport.condition === 'NOT_A_CONTAINER'
                  ? 'border-rose-300 bg-rose-50/80'
                  : aiReport.condition === 'DAMAGED'
                    ? 'border-amber-300 bg-amber-50/70'
                    : 'border-emerald-200 bg-emerald-50/70'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 font-bold text-slate-900">
                  <span className={`material-symbols-outlined text-base ${aiReport.condition === 'NOT_A_CONTAINER' ? 'text-rose-600' : 'text-orange-600'}`}>
                    {aiReport.condition === 'NOT_A_CONTAINER' ? 'error' : 'auto_awesome'}
                  </span>
                  <span>Kết quả AI Giám định vỏ container</span>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                      aiReport.condition === 'NOT_A_CONTAINER'
                        ? 'bg-rose-600 text-white'
                        : aiReport.condition === 'DAMAGED'
                          ? 'bg-amber-600 text-white'
                          : 'bg-emerald-600 text-white'
                    }`}
                  >
                    {aiReport.condition === 'NOT_A_CONTAINER'
                      ? 'Không phải ảnh container'
                      : aiReport.condition === 'DAMAGED'
                        ? `Cảnh báo: ${aiReport.damageType}`
                        : 'Chưa thấy hư hại nặng'}
                  </span>
                </div>
                <span className="text-[11px] font-semibold text-slate-600 tabular-nums">
                  Độ tin cậy: {Math.round((aiReport.confidence || 0) * 100)}%
                </span>
              </div>

              {aiReport.suggestedDescription && (
                <p className="text-xs leading-relaxed text-slate-700 bg-white/70 rounded-lg px-3 py-2 border border-slate-200/70">
                  {aiReport.suggestedDescription}
                </p>
              )}

              <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-slate-700">
                {aiReport.detectedContainerNo && (
                  <span>
                    Số container nhận diện: <strong className="font-mono text-slate-900">{aiReport.detectedContainerNo}</strong>{' '}
                    ({aiReport.containerIsoValid ? 'hợp lệ' : 'cần đối chiếu lại'})
                  </span>
                )}
                {aiReport.detectedSealNo && (
                  <span>Số niêm phong (Seal): <strong className="font-mono text-slate-900">{aiReport.detectedSealNo}</strong></span>
                )}
              </div>

              {aiReport.condition === 'DAMAGED' && Array.isArray(aiReport.detections) && aiReport.detections.length > 0 && aiInspectedPhotoUrl && (
                <div className="space-y-2 pt-1">
                  <div className="relative inline-block max-w-full rounded-lg overflow-hidden border border-amber-300 bg-slate-900">
                    <img
                      src={aiInspectedPhotoUrl}
                      alt="Ảnh khoanh vùng vị trí hư hại"
                      className="block max-h-72 w-auto max-w-full object-contain"
                    />
                    {aiReport.detections.map((det, idx) => {
                      const box = det.bbox || {}
                      const left = `${(box.x1 || 0) * 100}%`
                      const top = `${(box.y1 || 0) * 100}%`
                      const width = `${Math.max(0, (box.x2 || 0) - (box.x1 || 0)) * 100}%`
                      const height = `${Math.max(0, (box.y2 || 0) - (box.y1 || 0)) * 100}%`
                      const boxColor =
                        det.severity === 'severe'
                          ? '#ef4444'
                          : det.severity === 'medium'
                            ? '#f59e0b'
                            : '#0ea5e9'
                      return (
                        <div
                          key={idx}
                          style={{
                            position: 'absolute',
                            left,
                            top,
                            width,
                            height,
                            border: `2px solid ${boxColor}`,
                            background: `${boxColor}22`,
                            boxSizing: 'border-box',
                            pointerEvents: 'none',
                          }}
                        >
                          <span
                            style={{
                              position: 'absolute',
                              top: -18,
                              left: -2,
                              background: boxColor,
                              color: '#ffffff',
                              fontSize: '10px',
                              fontWeight: 700,
                              padding: '1px 5px',
                              borderRadius: '4px',
                              whiteSpace: 'nowrap',
                              lineHeight: 1.3,
                            }}
                          >
                            {det.labelVi || det.damageType} {Math.round((det.confidence || 0) * 100)}%
                          </span>
                        </div>
                      )
                    })}
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {aiReport.detections.map((det, idx) => (
                      <span
                        key={idx}
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold border ${
                          det.severity === 'severe'
                            ? 'bg-rose-100 text-rose-800 border-rose-200'
                            : det.severity === 'medium'
                              ? 'bg-amber-100 text-amber-800 border-amber-200'
                              : 'bg-sky-100 text-sky-800 border-sky-200'
                        }`}
                      >
                        {det.labelVi || det.damageType} · {Math.round((det.confidence || 0) * 100)}%
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {Array.isArray(aiReport.warnings) && aiReport.warnings.length > 0 && (
                <ul className={`list-disc pl-4 text-[11px] space-y-0.5 ${aiReport.condition === 'NOT_A_CONTAINER' ? 'text-rose-800 font-medium' : 'text-amber-900'}`}>
                  {aiReport.warnings.map((w, idx) => <li key={idx}>{w}</li>)}
                </ul>
              )}

              <div className="flex items-center justify-between pt-1">
                <span className="text-[10px] text-slate-500">Vui lòng kiểm tra lại mô tả và xác nhận trước khi gửi báo cáo.</span>
                {aiReport.suggestedDescription && description !== aiReport.suggestedDescription && (
                  <button
                    type="button"
                    onClick={() => setDescription(aiReport.suggestedDescription)}
                    className="text-[11px] font-semibold text-orange-600 hover:text-orange-700 cursor-pointer"
                  >
                    Điền mô tả AI vào phiếu
                  </button>
                )}
              </div>
            </div>
          )}
        </section>

        {error && <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">{error}</div>}

        <section className="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm flex justify-between items-center gap-3">
          <button type="button" onClick={() => navigate('/')} className="px-6 h-11 rounded-xl border border-slate-300 text-slate-700 hover:bg-slate-50 text-sm font-semibold cursor-pointer">
            Hủy bỏ
          </button>
          <button type="button" onClick={submit} disabled={busy}
            className="px-8 h-11 rounded-xl bg-orange-500 hover:bg-orange-600 disabled:opacity-60 disabled:cursor-not-allowed text-white text-sm font-semibold flex items-center gap-2 cursor-pointer transition-colors">
            <span className={`material-symbols-outlined text-lg ${busy ? 'animate-spin' : ''}`}>{busy ? 'progress_activity' : 'send'}</span>
            {busy ? 'Đang gửi…' : 'Gửi báo cáo tới Dispatcher'}
          </button>
        </section>
      </div>
    </div>
  )
}
