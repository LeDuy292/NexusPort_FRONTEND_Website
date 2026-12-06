import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react'
import { Link } from 'react-router-dom'
import Select from '../../components/ui/Select'
import apiClient from '../../services/apiClient'
import gateService from '../../services/gateService'
import { browserCamera } from '../../services/webSerialGate'

function LocalWebcamVideo({ stream, className = '' }) {
  const videoRef = useRef(null)
  useEffect(() => {
    const el = videoRef.current
    if (!el) return
    el.srcObject = stream || null
    if (stream) {
      browserCamera.attach(el)
      el.play().catch(() => {})
    }
    return () => {
      if (el) el.srcObject = null
    }
  }, [stream])
  return <video ref={videoRef} autoPlay playsInline muted className={className} />
}

// ─── CONFIG ─────────────────────────────────────────────────────────────────────
const TRAFFIC_CFG = {
  CLEAR:     { label: 'Thông thoáng', color: 'text-emerald-700', badge: 'bg-emerald-50 text-emerald-800 border-emerald-300', dot: 'bg-emerald-500' },
  MODERATE:  { label: 'Bình thường',  color: 'text-amber-700',   badge: 'bg-amber-50 text-amber-800 border-amber-300',       dot: 'bg-amber-400' },
  HEAVY:     { label: 'Đông đúc',     color: 'text-orange-700',  badge: 'bg-orange-50 text-orange-800 border-orange-300',    dot: 'bg-orange-500' },
  CONGESTED: { label: 'Ùn tắc',       color: 'text-red-700',     badge: 'bg-red-50 text-red-800 border-red-300',             dot: 'bg-red-500' },
}

const ZONE_LABELS = { GATE: 'Cổng', YARD: 'Bãi container', LOADING: 'Khu xếp dỡ' }
const TYPE_LABELS = { GATE: 'Camera Cổng', YARD: 'Camera Bãi', LOADING: 'Camera Cầu tàu' }

const ALERT_SEVERITY = {
  HIGH:   { badge: 'bg-red-100 text-red-800 border-red-300',       dot: 'bg-red-500' },
  MEDIUM: { badge: 'bg-amber-100 text-amber-800 border-amber-300', dot: 'bg-amber-400' },
  LOW:    { badge: 'bg-yellow-100 text-yellow-800 border-yellow-300', dot: 'bg-yellow-400' },
}

const INCIDENT_TYPES = [
  'Ùn tắc giao thông',
  'Xe hỏng / Dừng bất thường',
  'Vấn đề container',
  'Xe không có phép vào',
  'Tai nạn',
  'Khác',
]

function formatRelativeMinutes(min) {
  if (min == null) return 'Chưa có lượt'
  if (min < 1) return 'Vừa cập nhật'
  if (min < 60) return `${min}p trước`
  const h = Math.floor(min / 60)
  return h < 24 ? `${h}g trước` : `${Math.floor(h / 24)} ngày trước`
}

function formatTimeShort(ts) {
  if (!ts) return '—'
  const d = new Date(ts)
  if (Number.isNaN(d.getTime())) return '—'
  return d.toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit', second: '2-digit' })
}

// ─── HELPERS ────────────────────────────────────────────────────────────────────
function LiveBadge({ liveStream = false }) {
  return (
    <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-extrabold text-white ${liveStream ? 'bg-red-600' : 'bg-emerald-600'}`}>
      <span className="w-1.5 h-1.5 rounded-full bg-white animate-ping" />
      {liveStream ? 'LIVE STREAM' : 'TELEMETRY THẬT'}
    </span>
  )
}

function StatusDot({ status }) {
  const color = status === 'ONLINE' ? 'bg-green-500' : status === 'WARNING' ? 'bg-amber-400' : 'bg-red-500'
  return <span className={`w-2 h-2 rounded-full ${color} ${status === 'ONLINE' ? 'animate-pulse' : ''}`} />
}

function TrafficBadge({ trafficStatus }) {
  if (!trafficStatus || !TRAFFIC_CFG[trafficStatus]) return null
  const cfg = TRAFFIC_CFG[trafficStatus]
  return (
    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold border ${cfg.badge}`}>
      <span className={`w-1.5 h-1.5 rounded-full ${cfg.dot}`} />
      {cfg.label}
    </span>
  )
}

// ─── REAL CAMERA / NOC TELEMETRY VIEWPORT ───────────────────────────────────────
function CameraVideoFeed({ camera, clock, isFullscreen = false, localStream = null }) {
  if (camera.status === 'OFFLINE') {
    return (
      <div className={`bg-slate-900 flex flex-col items-center justify-center gap-2 ${isFullscreen ? 'h-[360px]' : 'aspect-video'}`}>
        <div className="w-12 h-12 rounded-full bg-slate-800 flex items-center justify-center">
          <span className="material-symbols-outlined text-slate-500 text-[28px]">videocam_off</span>
        </div>
        <div className="text-slate-400 font-bold text-xs tracking-wider">CAMERA OFFLINE</div>
      </div>
    )
  }

  // Nếu người dùng đang bật Webcam USB trực tiếp trên trình duyệt cho camera này -> phát hình trực tiếp
  if (localStream) {
    return (
      <div className={`relative bg-slate-950 overflow-hidden ${isFullscreen ? 'h-[360px]' : 'aspect-video'}`}>
        <LocalWebcamVideo
          stream={localStream}
          className="absolute inset-0 w-full h-full object-cover"
        />
        <div className="absolute top-2 left-2 bg-black/75 text-white text-[10px] font-bold px-2 py-0.5 rounded tabular-nums">
          {camera.id}
        </div>
        <div className="absolute top-2 right-2 bg-red-600 text-white text-[9px] font-extrabold px-2 py-0.5 rounded flex items-center gap-1">
          <span className="w-1.5 h-1.5 rounded-full bg-white animate-ping" />LIVE WEBCAM
        </div>
        <div className="absolute bottom-0 inset-x-0 bg-gradient-to-t from-black/80 to-transparent px-3 py-2 flex items-center justify-between text-[10px] text-white tabular-nums">
          <span>{camera.lastPlate ? `Lượt gần nhất: ${camera.lastPlate}` : 'Webcam trình duyệt trực tiếp'}</span>
          <span className="text-emerald-300">{clock}</span>
        </div>
      </div>
    )
  }

  // Nếu camera cổng có luồng phần cứng MJPEG thật đang kết nối từ AI Service -> hiển thị video trực tiếp
  if (camera.liveVideoUrl) {
    return (
      <div className={`relative bg-slate-950 overflow-hidden ${isFullscreen ? 'h-[360px]' : 'aspect-video'}`}>
        <img
          src={camera.liveVideoUrl}
          alt={`Camera ${camera.name}`}
          className="absolute inset-0 w-full h-full object-cover"
        />
        <div className="absolute top-2 left-2 bg-black/70 text-white text-[10px] font-mono font-bold px-2 py-0.5 rounded">
          {camera.id}
        </div>
        <div className="absolute top-2 right-2 bg-red-600 text-white text-[9px] font-extrabold px-2 py-0.5 rounded flex items-center gap-1">
          <span className="w-1.5 h-1.5 rounded-full bg-white animate-ping" />LIVE CAM
        </div>
        <div className="absolute bottom-0 inset-x-0 bg-gradient-to-t from-black/80 to-transparent px-3 py-2 flex items-center justify-between text-[10px] font-mono text-white">
          <span>{camera.lastPlate ? `ANPR: ${camera.lastPlate}` : 'Đang nhận dạng ANPR'}</span>
          <span className="text-emerald-300">{clock}</span>
        </div>
      </div>
    )
  }

  // NOC Telemetry View trực tiếp từ DB thật (khi không gắn webcam/RTSP vật lý)
  return (
    <div className={`relative bg-gradient-to-br from-slate-900 via-[#0f172a] to-slate-950 overflow-hidden flex flex-col justify-between p-3.5 ${isFullscreen ? 'h-[340px]' : 'aspect-video'}`}>
      {/* Subtle tactical grid */}
      <div
        className="absolute inset-0 opacity-[0.07] pointer-events-none"
        style={{ backgroundImage: 'linear-gradient(to right, #94a3b8 1px, transparent 1px), linear-gradient(to bottom, #94a3b8 1px, transparent 1px)', backgroundSize: '24px 24px' }}
      />

      {/* Top HUD */}
      <div className="relative z-10 flex items-center justify-between gap-2">
        <div className="bg-black/60 border border-white/10 text-slate-200 text-[10px] font-mono font-bold px-2 py-0.5 rounded flex items-center gap-1.5">
          <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
          {camera.id}
        </div>
        <div className="bg-emerald-500/20 border border-emerald-400/40 text-emerald-300 text-[9px] font-bold px-2 py-0.5 rounded flex items-center gap-1">
          <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
          DỮ LIỆU TRỰC TIẾP
        </div>
      </div>

      {/* Center Live Telemetry Summary */}
      <div className="relative z-10 my-auto py-2">
        {camera.zone === 'GATE' && (
          <div className="grid grid-cols-3 gap-2 text-center">
            <div className="bg-white/5 border border-white/10 rounded-lg py-2 px-1">
              <div className="text-[9px] text-slate-400 uppercase font-semibold">Đang chờ</div>
              <div className="text-lg font-black font-mono text-amber-300">{camera.gateWaiting ?? 0}</div>
            </div>
            <div className="bg-white/5 border border-white/10 rounded-lg py-2 px-1">
              <div className="text-[9px] text-slate-400 uppercase font-semibold">Đã qua hôm nay</div>
              <div className="text-lg font-black font-mono text-emerald-300">{camera.gateApproved ?? 0}</div>
            </div>
            <div className="bg-white/5 border border-white/10 rounded-lg py-2 px-1">
              <div className="text-[9px] text-slate-400 uppercase font-semibold">Bị chặn</div>
              <div className={`text-lg font-black font-mono ${(camera.gateRejected || 0) > 0 ? 'text-rose-400' : 'text-slate-300'}`}>
                {camera.gateRejected ?? 0}
              </div>
            </div>
          </div>
        )}

        {camera.zone === 'YARD' && (
          <div className="space-y-2">
            <div className="flex items-end justify-between text-white">
              <div>
                <div className="text-[10px] text-slate-400 uppercase font-semibold">Container đang lưu bãi</div>
                <div className="text-2xl font-black font-mono text-white leading-tight">
                  {camera.containers ?? 0}
                  <span className="text-xs font-normal text-slate-400 ml-1">/ {camera.totalSlots ?? 0} ô</span>
                </div>
              </div>
              <span className={`text-xs font-mono font-bold px-2 py-0.5 rounded border ${
                (camera.occupancyPct || 0) >= 75
                  ? 'bg-rose-500/20 text-rose-300 border-rose-400/40'
                  : 'bg-emerald-500/20 text-emerald-300 border-emerald-400/40'
              }`}>
                {camera.occupancyPct ?? 0}% đầy
              </span>
            </div>
            <div className="w-full h-2 rounded-full bg-white/10 overflow-hidden">
              <div
                className={`h-full rounded-full transition-all ${(camera.occupancyPct || 0) >= 75 ? 'bg-rose-500' : (camera.occupancyPct || 0) >= 45 ? 'bg-amber-400' : 'bg-emerald-400'}`}
                style={{ width: `${Math.min(100, camera.occupancyPct || 0)}%` }}
              />
            </div>
          </div>
        )}

        {camera.zone === 'LOADING' && (
          <div className="grid grid-cols-2 gap-2 text-center">
            <div className="bg-white/5 border border-white/10 rounded-lg py-2 px-2">
              <div className="text-[9px] text-slate-400 uppercase font-semibold">Thiết bị sẵn sàng</div>
              <div className="text-lg font-black font-mono text-emerald-300">
                {camera.activeEquipmentCount ?? 0}/{camera.equipmentCount ?? 0}
              </div>
            </div>
            <div className="bg-white/5 border border-white/10 rounded-lg py-2 px-2">
              <div className="text-[9px] text-slate-400 uppercase font-semibold">Phương tiện / Tác nghiệp</div>
              <div className="text-lg font-black font-mono text-amber-300">{camera.vehicles ?? 0}</div>
            </div>
          </div>
        )}
      </div>

      {/* Bottom HUD */}
      <div className="relative z-10 flex items-center justify-between text-[10px] font-mono text-slate-300 border-t border-white/10 pt-2">
        <span className="truncate">
          {camera.zone === 'GATE'
            ? (camera.lastPlate ? `Gần nhất: ${camera.lastPlate}${camera.lastContainer ? ` · ${camera.lastContainer}` : ''}` : 'Chưa có lượt quét gần đây')
            : camera.zone === 'YARD'
              ? `Đặt chỗ: ${camera.reservedSlots ?? 0} · Thiết bị: ${camera.equipmentCount ?? 0}`
              : 'Giám sát thiết bị cầu tàu'}
        </span>
        <span className="text-slate-400 shrink-0 ml-2">{clock}</span>
      </div>
    </div>
  )
}

// ─── CAMERA CARD ───────────────────────────────────────────────────────────────
function CameraCard({ camera, clock, onView, localStream, onToggleWebcam }) {
  const hasAlert = Boolean(camera.alertType && camera.alertType !== 'OFFLINE')
  const isGateCam = camera.zone === 'GATE'
  const isWebcamOn = Boolean(localStream)

  return (
    <div className={`bg-white rounded-xl border shadow-sm overflow-hidden flex flex-col transition-all hover:shadow-md ${
      hasAlert ? 'border-red-300 ring-1 ring-red-200' :
      camera.status === 'WARNING' ? 'border-amber-300' :
      camera.status === 'OFFLINE' ? 'border-slate-300' : 'border-chalk'
    }`}>
      {/* Camera header */}
      <div className="px-3 py-2 flex items-center justify-between border-b border-chalk bg-fog/50">
        <div className="flex items-center gap-2">
          <StatusDot status={camera.status} />
          <span className="font-mono font-bold text-[11px] text-carbon">{camera.id}</span>
          {hasAlert && (
            <span className="w-4 h-4 rounded-full bg-red-500 flex items-center justify-center">
              <span className="text-white text-[8px] font-bold">!</span>
            </span>
          )}
        </div>
        <span className="text-[10px] text-slate font-semibold">{TYPE_LABELS[camera.type] || camera.type}</span>
      </div>

      {/* Viewport — click to view modal */}
      <div className="cursor-pointer" onClick={() => onView(camera)}>
        <CameraVideoFeed camera={camera} clock={clock} localStream={localStream} />
      </div>

      {/* Camera info footer */}
      <div className="p-3 flex flex-col gap-2 flex-1">
        <div>
          <div className="font-bold text-carbon text-sm leading-tight">{camera.name}</div>
          <div className="text-[11px] text-slate mt-0.5">{camera.location}</div>
        </div>

        <div className="flex flex-wrap gap-2 items-center">
          {camera.trafficStatus && <TrafficBadge trafficStatus={camera.trafficStatus} />}
          {camera.liveVideoUrl && (
            <span className="text-[10px] font-bold text-red-700 bg-red-50 border border-red-200 px-2 py-0.5 rounded-full">
              Camera phần cứng đang phát
            </span>
          )}
        </div>

        <div className="flex items-center justify-between text-[11px]">
          <div className="flex items-center gap-3 text-graphite">
            <span className="flex items-center gap-1">
              <span className="material-symbols-outlined text-[14px] text-slate">directions_car</span>
              <span className="font-bold text-carbon">{camera.vehicles ?? 0}</span> xe
            </span>
            {camera.containers != null && (
              <span className="flex items-center gap-1">
                <span className="material-symbols-outlined text-[14px] text-slate">inventory_2</span>
                <span className="font-bold text-carbon">{camera.containers}</span> cont
              </span>
            )}
          </div>
          <span className="text-slate text-[10px] font-mono">
            {formatRelativeMinutes(camera.lastUpdateMin)}
          </span>
        </div>

        {hasAlert && (
          <div className="bg-red-50 border border-red-200 rounded-lg px-2.5 py-1.5 text-[11px] text-red-800 font-semibold flex items-center gap-1.5">
            <span className="material-symbols-outlined text-[14px]">warning</span>
            {camera.alertType === 'CONGESTION' && 'Cảnh báo ùn tắc làn cổng'}
            {camera.alertType === 'GATE_BLOCKED' && `Có ${camera.gateRejected} lượt bị chặn hôm nay`}
            {camera.alertType === 'YARD_INCIDENT' && 'Có sự cố bãi chưa xử lý'}
            {camera.alertType === 'HIGH_OCCUPANCY' && `Mật độ bãi cao (${camera.occupancyPct}%)`}
          </div>
        )}

        <div className="flex gap-2 mt-auto pt-1">
          {isGateCam && !camera.liveVideoUrl && (
            <button
              type="button"
              onClick={() => onToggleWebcam?.(camera)}
              className={`h-8 px-2.5 rounded-lg text-[11px] font-bold transition-all flex items-center justify-center gap-1 cursor-pointer border ${
                isWebcamOn
                  ? 'bg-rose-50 text-rose-700 border-rose-200 hover:bg-rose-100'
                  : 'bg-slate-900 text-white border-slate-900 hover:bg-slate-800'
              }`}
              title={isWebcamOn ? 'Tắt Webcam' : 'Mở Webcam USB trực tiếp'}
            >
              <span className="material-symbols-outlined text-[15px]">{isWebcamOn ? 'videocam_off' : 'videocam'}</span>
              <span>{isWebcamOn ? 'Tắt' : 'Bật Cam'}</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => onView(camera)}
            className="flex-1 h-8 bg-signal-orange text-white rounded-lg text-[11px] font-extrabold hover:opacity-90 transition-all flex items-center justify-center gap-1.5 shadow-sm cursor-pointer"
          >
            <span className="material-symbols-outlined text-[15px]">visibility</span>
            Xem Chi Tiết
          </button>
        </div>
      </div>
    </div>
  )
}

// ─── MAIN COMPONENT ────────────────────────────────────────────────────────────
export default function CameraMonitoring() {
  const [cameras, setCameras]                     = useState([])
  const [alerts, setAlerts]                       = useState([])
  const [incidents, setIncidents]                 = useState([])
  const [summary, setSummary]                     = useState({ totalContainersInYard: 0, vehiclesInPort: 0, waitingAtGate: 0 })
  const [loading, setLoading]                     = useState(true)
  const [error, setError]                         = useState('')
  const [lastSyncedAt, setLastSyncedAt]           = useState(null)
  const [search, setSearch]                       = useState('')
  const [zoneFilter, setZoneFilter]               = useState('ALL')
  const [statusFilter, setStatusFilter]           = useState('ALL')
  const [drawerCamId, setDrawerCamId]             = useState(null)
  const [showIncidentModal, setShowIncidentModal] = useState(false)
  const [incidentCam, setIncidentCam]             = useState(null)
  const [incidentForm, setIncidentForm]           = useState({ type: '', description: '' })
  const [submittingInc, setSubmittingInc]         = useState(false)
  const [clock, setClock]                         = useState('')
  const [selectedVehicle, setSelectedVehicle]     = useState(null)
  const [toast, setToast]                         = useState('')
  const [webcamStream, setWebcamStream]           = useState(() => browserCamera.stream)
  const [webcamCamId, setWebcamCamId]             = useState(null)

  const showToast = (msg) => { setToast(msg); setTimeout(() => setToast(''), 3500) }

  useEffect(() => {
    return browserCamera.onChange((nextStream) => {
      setWebcamStream(nextStream)
      if (!nextStream) setWebcamCamId(null)
    })
  }, [])

  const handleToggleWebcam = useCallback(async (cam) => {
    if (!cam) return
    if (webcamStream && webcamCamId === cam.id) {
      browserCamera.stop()
      setWebcamCamId(null)
      return
    }
    try {
      const s = await browserCamera.start()
      setWebcamStream(s)
      setWebcamCamId(cam.id)
    } catch (err) {
      showToast(err?.message || 'Trình duyệt chưa cấp quyền truy cập Webcam.')
    }
  }, [webcamStream, webcamCamId])

  // Live clock
  useEffect(() => {
    const tick = () => setClock(new Date().toLocaleTimeString('vi-VN'))
    tick()
    const id = setInterval(tick, 1000)
    return () => clearInterval(id)
  }, [])

  // Fetch 100% real camera telemetry from PostgreSQL + optional live AI camera stream status
  const loadCameraData = useCallback(async (silent = false) => {
    if (!silent) setLoading(true)
    try {
      const [res, hwHealth] = await Promise.all([
        apiClient.get('/dispatcher/cameras', { timeout: 15000 }),
        gateService.checkAiHealth().catch(() => ({ isOnline: false })),
      ])

      let hwStatus = null
      if (hwHealth?.isOnline) {
        const hw = await gateService.getHardwareStatus().catch(() => ({ success: false }))
        if (hw?.success) hwStatus = hw.data
      }

      const payload = res.data?.data || {}
      const realCameras = (payload.cameras || []).map((cam) => {
        if (cam.zone === 'GATE' && cam.lane && hwStatus) {
          const hwCam = cam.lane === 'IN' ? hwStatus.camera_in : hwStatus.camera_out
          if (hwCam?.enabled && hwCam?.connected) {
            return { ...cam, liveVideoUrl: `${gateService.getVideoFeedUrl(cam.lane)}&cam=${cam.id}` }
          }
        }
        return cam
      })

      setCameras(realCameras)
      setAlerts(payload.alerts || [])
      setIncidents(payload.incidents || [])
      if (payload.summary) setSummary(payload.summary)
      setLastSyncedAt(payload.generatedAt || new Date().toISOString())
      setError('')
    } catch (err) {
      setError(err?.response?.data?.message || 'Không thể tải dữ liệu giám sát camera trực tiếp từ máy chủ.')
    } finally {
      if (!silent) setLoading(false)
    }
  }, [])

  useEffect(() => {
    loadCameraData(false)
    const id = setInterval(() => loadCameraData(true), 15000)
    return () => clearInterval(id)
  }, [loadCameraData])

  const drawerCam = useMemo(
    () => (drawerCamId ? cameras.find((c) => c.id === drawerCamId) || null : null),
    [cameras, drawerCamId]
  )

  // KPIs
  const kpi = useMemo(() => ({
    total:   cameras.length,
    online:  cameras.filter((c) => c.status === 'ONLINE').length,
    offline: cameras.filter((c) => c.status === 'OFFLINE').length,
    alerts:  alerts.length,
  }), [cameras, alerts])

  // Filtered cameras
  const filtered = useMemo(() => {
    let list = [...cameras]
    const q = search.toLowerCase().trim()
    if (q) {
      list = list.filter((c) =>
        c.id.toLowerCase().includes(q) ||
        c.name.toLowerCase().includes(q) ||
        c.location.toLowerCase().includes(q)
      )
    }
    if (zoneFilter !== 'ALL')   list = list.filter((c) => c.zone === zoneFilter)
    if (statusFilter !== 'ALL') list = list.filter((c) => c.status === statusFilter)
    return list
  }, [cameras, search, zoneFilter, statusFilter])

  const handleReportIncident = async (e) => {
    e.preventDefault()
    if (!incidentCam || !incidentForm.type) return
    const desc = String(incidentForm.description || '').trim()
    if (desc.length < 5) {
      showToast('Vui lòng nhập mô tả sự cố ít nhất 5 ký tự.')
      return
    }
    setSubmittingInc(true)
    try {
      const res = await apiClient.post('/dispatcher/cameras/incidents', {
        type: incidentForm.type,
        location: `${incidentCam.name} (${incidentCam.location})`,
        description: `[${incidentCam.id}] ${desc}`,
        severity: incidentForm.type === 'Tai nạn' ? 'CRITICAL' : 'HIGH',
      })
      const created = res.data?.data
      setShowIncidentModal(false)
      setIncidentForm({ type: '', description: '' })
      showToast(`Đã lưu sự cố ${created?.code || ''} vào hệ thống điều độ.`)
      loadCameraData(true)
    } catch (err) {
      showToast(err?.response?.data?.message || 'Không thể lưu báo cáo sự cố.')
    } finally {
      setSubmittingInc(false)
    }
  }

  const openIncident = (cam) => { setIncidentCam(cam); setShowIncidentModal(true) }

  const handleAlertClick = (alert) => {
    const cam = cameras.find((c) => c.id === alert.camId)
    if (cam) setDrawerCamId(cam.id)
  }

  return (
    <div className="p-6 w-full font-sans flex flex-col gap-5 relative min-h-full bg-mist">

      {/* Toast */}
      {toast && (
        <div className="fixed top-6 right-8 z-[100] bg-white border border-signal-orange shadow-2xl px-5 py-3 rounded-xl text-sm font-bold text-carbon flex items-center gap-3">
          <span className="text-signal-orange">●</span>{toast}
        </div>
      )}

      {/* ── HEADER ── */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 bg-white border border-chalk rounded-2xl p-5 shadow-sm">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <span className="text-[10px] font-bold bg-orange-100 text-orange-700 px-2.5 py-0.5 rounded uppercase tracking-wider">KHÔNG GIAN ĐIỀU ĐỘ</span>
            <span className="text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 px-2 py-0.5 rounded">
              Dữ liệu trực tiếp PostgreSQL
            </span>
          </div>
          <h2 className="font-heading text-3xl text-carbon font-extrabold mt-0.5">Giám Sát Camera</h2>
          <p className="text-xs text-slate mt-0.5">
            {summary.totalContainersInYard} container đang lưu bãi · {summary.vehiclesInPort} xe đang trong cảng · {summary.waitingAtGate} lịch hẹn sắp qua cổng
          </p>
        </div>

        <div className="flex items-center gap-3">
          <div className="text-right text-[11px] font-mono text-slate">
            <div className="text-sm font-extrabold text-carbon">{clock}</div>
            <div>Cập nhật: {formatTimeShort(lastSyncedAt)}</div>
          </div>
          <button
            type="button"
            onClick={() => loadCameraData(false)}
            disabled={loading}
            className="px-3.5 h-9 rounded-xl bg-fog hover:bg-chalk border border-chalk text-xs font-bold text-carbon inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <span className={`material-symbols-outlined text-[16px] ${loading ? 'animate-spin' : ''}`}>refresh</span>
            Làm mới
          </button>
        </div>
      </div>

      {error && (
        <div className="bg-rose-50 border border-rose-200 text-rose-700 rounded-xl px-4 py-3 text-xs font-semibold">
          {error}
        </div>
      )}

      {/* ── KPI CARDS ── */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {[
          { label: 'Tổng Camera',  value: kpi.total,   border: 'border-slate-300',  icon: 'videocam',             text: 'text-carbon' },
          { label: 'Đang online',  value: kpi.online,  border: 'border-green-400',  icon: 'wifi',                 text: 'text-green-700' },
          { label: 'Offline',      value: kpi.offline, border: 'border-red-400',    icon: 'videocam_off',         text: 'text-red-700' },
          { label: 'Cảnh báo thật', value: kpi.alerts, border: 'border-amber-400',  icon: 'notifications_active', text: 'text-amber-700' },
        ].map((k) => (
          <div key={k.label} className={`bg-white rounded-xl p-4 border-l-4 ${k.border} border border-chalk shadow-sm flex flex-col gap-1`}>
            <div className="flex justify-between items-center">
              <span className="text-[10px] font-bold text-slate uppercase tracking-wider">{k.label}</span>
              <span className={`material-symbols-outlined text-[18px] ${k.text} opacity-60`}>{k.icon}</span>
            </div>
            <span className={`text-3xl font-extrabold font-heading ${k.text}`}>{k.value}</span>
          </div>
        ))}
      </div>

      {/* ── FILTER BAR ── */}
      <div className="bg-white rounded-xl border border-chalk shadow-sm p-4 flex flex-wrap gap-3 items-center">
        <div className="relative flex-1 min-w-[200px]">
          <span className="material-symbols-outlined absolute left-3 top-1/2 -translate-y-1/2 text-slate text-[18px]">search</span>
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Tìm camera, khu vực, cổng..."
            className="w-full pl-9 pr-4 h-9 border border-chalk rounded-lg text-xs text-carbon placeholder-slate focus:outline-none focus:border-signal-orange bg-fog"
          />
        </div>

        <div className="flex gap-1 flex-wrap">
          {[['ALL', 'Tất cả'], ['GATE', 'Cổng'], ['YARD', 'Bãi'], ['LOADING', 'Cầu tàu / Xếp dỡ']].map(([val, lbl]) => (
            <button
              key={val}
              type="button"
              onClick={() => setZoneFilter(val)}
              className={`px-3 h-8 rounded-lg text-[11px] font-semibold border transition-all cursor-pointer ${
                zoneFilter === val ? 'bg-signal-orange text-white border-signal-orange' : 'bg-fog text-graphite border-chalk hover:border-slate'
              }`}
            >
              {lbl}
            </button>
          ))}
        </div>

        <Select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="h-9 px-3 border border-chalk rounded-lg text-xs text-carbon bg-fog focus:outline-none focus:border-signal-orange"
        >
          <option value="ALL">Tất cả trạng thái</option>
          <option value="ONLINE">Online</option>
          <option value="WARNING">Cảnh báo</option>
          <option value="OFFLINE">Offline</option>
        </Select>

        <span className="text-[11px] text-slate ml-auto font-mono">{filtered.length} camera</span>
      </div>

      {/* ── MAIN CONTENT: GRID + ALERTS PANEL ── */}
      <div className="flex flex-col lg:flex-row gap-5 items-start">

        {/* ── CAMERA GRID ── */}
        <div className="flex-1 min-w-0 w-full">
          {loading && cameras.length === 0 ? (
            <div className="bg-white rounded-xl border border-chalk p-16 text-center text-xs text-slate">
              Đang tải dữ liệu camera trực tiếp từ cảng...
            </div>
          ) : filtered.length === 0 ? (
            <div className="bg-white rounded-xl border border-chalk p-16 text-center">
              <span className="material-symbols-outlined text-[48px] text-slate opacity-40">videocam_off</span>
              <div className="font-bold text-carbon text-sm mt-3">Không tìm thấy camera nào</div>
              <p className="text-xs text-slate mt-1">Thử thay đổi bộ lọc hoặc từ khoá tìm kiếm.</p>
              <button
                type="button"
                onClick={() => { setSearch(''); setZoneFilter('ALL'); setStatusFilter('ALL') }}
                className="mt-4 px-4 py-2 bg-fog border border-chalk rounded-lg text-xs font-semibold hover:bg-mist cursor-pointer"
              >
                Xóa bộ lọc
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
              {filtered.map((cam) => (
                <CameraCard
                  key={cam.id}
                  camera={cam}
                  clock={clock}
                  localStream={webcamCamId === cam.id ? webcamStream : null}
                  onToggleWebcam={handleToggleWebcam}
                  onView={(c) => setDrawerCamId(c.id)}
                />
              ))}
            </div>
          )}
        </div>

        {/* ── RIGHT PANEL: REAL ALERTS + REAL INCIDENTS ── */}
        <div className="w-full lg:w-[280px] flex-shrink-0 space-y-4">

          {/* Active Real Alerts */}
          <div className="bg-white rounded-xl border border-chalk shadow-sm overflow-hidden">
            <div className="px-4 py-3 border-b border-chalk bg-fog flex items-center justify-between">
              <span className="text-[10px] font-bold text-slate uppercase tracking-wider">Cảnh Báo Trực Tiếp</span>
              <span className={`text-white text-[10px] font-extrabold px-2 py-0.5 rounded-full ${alerts.length > 0 ? 'bg-red-500' : 'bg-emerald-500'}`}>
                {alerts.length}
              </span>
            </div>
            <div className="divide-y divide-chalk max-h-80 overflow-y-auto">
              {alerts.length === 0 ? (
                <div className="px-4 py-6 text-center text-xs text-emerald-700 font-medium">
                  Toàn cảng đang vận hành ổn định, chưa có cảnh báo.
                </div>
              ) : alerts.map((alert) => (
                <div
                  key={alert.id}
                  onClick={() => handleAlertClick(alert)}
                  className="px-4 py-3 cursor-pointer hover:bg-fog/60 transition-colors space-y-1"
                >
                  <div className="flex items-center gap-2">
                    <span className={`w-2 h-2 rounded-full ${ALERT_SEVERITY[alert.severity]?.dot || 'bg-amber-400'}`} />
                    <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded border ${ALERT_SEVERITY[alert.severity]?.badge || ''}`}>
                      {alert.severity === 'HIGH' ? 'Cao' : alert.severity === 'MEDIUM' ? 'Trung bình' : 'Thấp'}
                    </span>
                    <span className="text-[10px] text-slate ml-auto">{formatRelativeMinutes(alert.age)}</span>
                  </div>
                  <div className="text-xs font-bold text-carbon">{alert.location}</div>
                  <div className="text-[11px] text-graphite leading-snug">{alert.message}</div>
                  <div className="text-[10px] text-signal-orange font-bold">→ Nhấp để xem camera</div>
                </div>
              ))}
            </div>
          </div>

          {/* Recent Real Incidents from yard_incident_reports */}
          <div className="bg-white rounded-xl border border-chalk shadow-sm overflow-hidden">
            <div className="px-4 py-3 border-b border-chalk bg-fog flex items-center justify-between">
              <span className="text-[10px] font-bold text-slate uppercase tracking-wider">Sự Cố Ghi Nhận (DB)</span>
              <Link to="/dispatcher/yard-incidents" className="text-[10px] font-bold text-signal-orange hover:underline">
                Xem tất cả
              </Link>
            </div>
            <div className="divide-y divide-chalk max-h-60 overflow-y-auto">
              {incidents.length === 0 ? (
                <div className="px-4 py-5 text-center text-xs text-slate">Chưa có báo cáo sự cố nào.</div>
              ) : incidents.slice(0, 6).map((inc) => (
                <div key={inc.id} className="px-4 py-3 text-xs space-y-0.5">
                  <div className="flex justify-between items-center gap-2">
                    <span className="font-mono font-bold text-signal-orange">{inc.id}</span>
                    <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${
                      inc.status === 'RESOLVED' ? 'bg-emerald-100 text-emerald-800' : 'bg-red-100 text-red-800'
                    }`}>
                      {inc.status === 'RESOLVED' ? 'ĐÃ XỬ LÝ' : inc.status === 'ACKNOWLEDGED' ? 'ĐANG XỬ LÝ' : 'MỚI'}
                    </span>
                  </div>
                  <div className="text-carbon font-semibold">{inc.type}</div>
                  <div className="text-slate text-[11px] truncate">{inc.location}</div>
                  <div className="text-[10px] text-slate font-mono">{formatTimeShort(inc.reportedAt)}</div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* ═══ CAMERA DETAIL MODAL ═══ */}
      {drawerCam && (
        <>
          <div
            className="fixed inset-0 bg-carbon/60 z-40 backdrop-blur-sm"
            onClick={() => { setDrawerCamId(null); setSelectedVehicle(null) }}
          />
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 pointer-events-none">
            <div
              className="bg-white rounded-2xl shadow-2xl border border-chalk w-full max-w-5xl max-h-[92vh] overflow-hidden flex flex-col pointer-events-auto"
              onClick={(e) => e.stopPropagation()}
            >
              {/* Modal Header */}
              <div className="flex items-center justify-between px-5 py-3.5 border-b border-chalk bg-fog flex-shrink-0">
                <div className="flex items-center gap-3">
                  <StatusDot status={drawerCam.status} />
                  <div>
                    <span className="text-[10px] font-bold text-signal-orange uppercase tracking-wider block leading-none mb-0.5">Chi Tiết Camera</span>
                    <h3 className="font-heading text-base font-extrabold text-carbon font-mono leading-none">
                      {drawerCam.id} — {drawerCam.name}
                    </h3>
                  </div>
                  <LiveBadge liveStream={Boolean(drawerCam.liveVideoUrl || (webcamCamId === drawerCam.id && webcamStream))} />
                </div>
                <div className="flex gap-2">
                  {drawerCam.zone === 'GATE' && !drawerCam.liveVideoUrl && (
                    <button
                      type="button"
                      onClick={() => handleToggleWebcam(drawerCam)}
                      className={`px-3 h-8 rounded-lg text-[11px] font-bold flex items-center gap-1.5 cursor-pointer border ${
                        webcamCamId === drawerCam.id && webcamStream
                          ? 'bg-rose-50 border-rose-300 text-rose-700 hover:bg-rose-100'
                          : 'bg-slate-900 border-slate-900 text-white hover:bg-slate-800'
                      }`}
                    >
                      <span className="material-symbols-outlined text-[14px]">
                        {webcamCamId === drawerCam.id && webcamStream ? 'videocam_off' : 'videocam'}
                      </span>
                      {webcamCamId === drawerCam.id && webcamStream ? 'Tắt Webcam' : 'Bật Webcam'}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => openIncident(drawerCam)}
                    className="px-3 h-8 bg-amber-50 border border-amber-300 rounded-lg text-[11px] font-bold text-amber-800 hover:bg-amber-100 flex items-center gap-1.5 cursor-pointer"
                  >
                    <span className="material-symbols-outlined text-[14px]">report</span>Báo sự cố
                  </button>
                  <button
                    type="button"
                    onClick={() => { setDrawerCamId(null); setSelectedVehicle(null) }}
                    className="w-8 h-8 flex items-center justify-center rounded-lg border border-chalk hover:bg-mist text-slate hover:text-carbon transition-all cursor-pointer"
                  >
                    <span className="material-symbols-outlined text-[20px]">close</span>
                  </button>
                </div>
              </div>

              {/* Scrollable body */}
              <div className="flex-1 overflow-y-auto">
                <CameraVideoFeed
                  camera={drawerCam}
                  clock={clock}
                  isFullscreen
                  localStream={webcamCamId === drawerCam.id ? webcamStream : null}
                />

                <div className="p-5 grid grid-cols-1 md:grid-cols-3 gap-4">
                  {/* COL 1 */}
                  <div className="space-y-4">
                    <div>
                      <div className="text-[10px] font-bold text-slate uppercase tracking-wider mb-2">Thông Tin Camera</div>
                      <div className="space-y-2 text-xs">
                        {[
                          ['Mã camera', drawerCam.id],
                          ['Khu vực', ZONE_LABELS[drawerCam.zone] || drawerCam.zone],
                          ['Loại', TYPE_LABELS[drawerCam.type] || drawerCam.type],
                          ['Vị trí', drawerCam.location],
                          ['Hoạt động gần nhất', formatRelativeMinutes(drawerCam.lastUpdateMin)],
                        ].map(([l, v]) => (
                          <div key={l} className="flex justify-between items-start gap-2">
                            <span className="text-slate flex-shrink-0">{l}:</span>
                            <span className="font-bold text-carbon text-right">{v}</span>
                          </div>
                        ))}
                      </div>
                    </div>

                    {drawerCam.zone === 'YARD' && drawerCam.containers != null && (
                      <div className="bg-teal-50 border border-teal-200 rounded-xl p-3 text-xs space-y-1.5">
                        <div className="text-[10px] font-bold uppercase text-teal-900 mb-1">Hoạt Động Bãi (Thật)</div>
                        <div className="flex justify-between"><span className="text-slate">Container lưu bãi:</span><strong className="text-carbon">{drawerCam.containers}</strong></div>
                        <div className="flex justify-between"><span className="text-slate">Ô đã giữ chỗ:</span><strong className="text-carbon">{drawerCam.reservedSlots ?? 0}</strong></div>
                        <div className="flex justify-between"><span className="text-slate">Tổng công suất:</span><strong className="text-carbon">{drawerCam.totalSlots ?? 0} ô ({drawerCam.occupancyPct ?? 0}%)</strong></div>
                      </div>
                    )}
                  </div>

                  {/* COL 2 */}
                  <div className="space-y-4">
                    {drawerCam.zone === 'GATE' && (
                      <div>
                        <div className="text-[10px] font-bold text-slate uppercase tracking-wider mb-2">Hoạt Động Cổng Hôm Nay</div>
                        <div className="grid grid-cols-2 gap-2 mb-2">
                          {[
                            ['Xe đang chờ', drawerCam.gateWaiting ?? 0, 'text-amber-700', 'bg-amber-50 border-amber-200'],
                            ['Đang trong cảng', drawerCam.gateProcessing ?? 0, 'text-blue-700', 'bg-blue-50 border-blue-200'],
                            ['Đã qua cổng', drawerCam.gateApproved ?? 0, 'text-green-700', 'bg-green-50 border-green-200'],
                            ['Bị chặn / Lỗi', drawerCam.gateRejected ?? 0, 'text-red-700', 'bg-red-50 border-red-200'],
                          ].map(([l, v, color, bg]) => (
                            <div key={l} className={`rounded-xl p-3 border text-center ${bg}`}>
                              <div className={`font-extrabold text-2xl ${color}`}>{v}</div>
                              <div className="text-[10px] text-slate mt-0.5">{l}</div>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {drawerCam.detectedVehicles?.length > 0 ? (
                      <div>
                        <div className="text-[10px] font-bold text-slate uppercase tracking-wider mb-2">
                          Phương Tiện / Thiết Bị Ghi Nhận ({drawerCam.detectedVehicles.length})
                        </div>
                        <div className="space-y-2 max-h-64 overflow-y-auto">
                          {drawerCam.detectedVehicles.map((v) => (
                            <div key={v.id}>
                              <div
                                onClick={() => setSelectedVehicle(selectedVehicle?.id === v.id ? null : v)}
                                className={`p-3 rounded-xl border text-xs cursor-pointer transition-all ${
                                  selectedVehicle?.id === v.id ? 'border-signal-orange bg-orange-50' : 'border-chalk bg-fog hover:border-slate'
                                }`}
                              >
                                <div className="flex justify-between items-center">
                                  <div>
                                    <div className="font-bold text-carbon font-mono">{v.plate}</div>
                                    <div className="text-[11px] text-slate">{v.driver}</div>
                                  </div>
                                  <div className="text-right">
                                    {v.gateBooking && <div className="text-[10px] font-mono font-bold text-signal-orange">{v.gateBooking}</div>}
                                    <span className="material-symbols-outlined text-[16px] text-slate">
                                      {selectedVehicle?.id === v.id ? 'expand_less' : 'expand_more'}
                                    </span>
                                  </div>
                                </div>
                              </div>
                              {selectedVehicle?.id === v.id && (
                                <div className="mx-1 p-3 bg-white border border-orange-200 border-t-0 rounded-b-xl text-xs space-y-1.5">
                                  {[
                                    ['Mã lệnh', v.id],
                                    ['Tác nghiệp', v.task],
                                    ['Container', v.container],
                                    ['Trạng thái', v.status],
                                  ].map(([l, val]) => (
                                    <div key={l} className="flex justify-between gap-2">
                                      <span className="text-slate">{l}:</span>
                                      <span className="font-bold text-carbon text-right font-mono">{val}</span>
                                    </div>
                                  ))}
                                </div>
                              )}
                            </div>
                          ))}
                        </div>
                      </div>
                    ) : (
                      <div className="text-center py-8 text-slate text-xs bg-fog rounded-xl border border-chalk">
                        <span className="material-symbols-outlined text-[32px] opacity-30 block mb-1">directions_car</span>
                        Hiện không có xe/tác nghiệp hoạt động tại khu vực này
                      </div>
                    )}
                  </div>

                  {/* COL 3 */}
                  <div className="space-y-4">
                    <div>
                      <div className="text-[10px] font-bold text-slate uppercase tracking-wider mb-2">Liên Kết Nhanh</div>
                      <div className="space-y-2">
                        {[
                          { to: '/dispatch',                 icon: 'alt_route',      label: 'Lệnh Điều Phối',       sub: 'Tạo / xem lệnh xe' },
                          { to: '/yard',                     icon: 'grid_view',      label: 'Bản Đồ Bãi 2D',        sub: 'Xem vị trí container thật' },
                          { to: '/dispatcher/yard-incidents',icon: 'warning',        label: 'Sự Cố Bãi & Cổng',     sub: 'Xử lý sự cố trực tiếp' },
                          { to: '/dispatch-history',         icon: 'history',        label: 'Lịch Sử Điều Phối',    sub: 'Tra cứu lượt đã hoàn tất' },
                        ].map((link) => (
                          <Link
                            key={link.to}
                            to={link.to}
                            onClick={() => setDrawerCamId(null)}
                            className="flex items-center gap-3 p-3 rounded-xl border border-chalk bg-fog hover:border-signal-orange hover:text-signal-orange transition-all group"
                          >
                            <div className="w-8 h-8 rounded-lg bg-white border border-chalk flex items-center justify-center flex-shrink-0">
                              <span className="material-symbols-outlined text-[18px] text-slate group-hover:text-signal-orange">{link.icon}</span>
                            </div>
                            <div>
                              <div className="text-[11px] font-bold text-carbon group-hover:text-signal-orange">{link.label}</div>
                              <div className="text-[10px] text-slate">{link.sub}</div>
                            </div>
                            <span className="material-symbols-outlined text-[16px] text-slate ml-auto">arrow_forward</span>
                          </Link>
                        ))}
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </>
      )}

      {/* ═══ INCIDENT REPORT MODAL (LƯU THẬT VÀO PostgreSQL yard_incident_reports) ═══ */}
      {showIncidentModal && incidentCam && (
        <>
          <div className="fixed inset-0 bg-carbon/50 z-[60] backdrop-blur-sm" onClick={() => setShowIncidentModal(false)} />
          <div className="fixed inset-0 z-[70] flex items-center justify-center p-4">
            <div className="bg-white rounded-2xl shadow-2xl border border-chalk w-full max-w-md" onClick={(e) => e.stopPropagation()}>
              <div className="flex items-center justify-between px-6 py-4 border-b border-chalk">
                <div>
                  <span className="text-[10px] font-bold text-red-600 uppercase tracking-wider block">Báo Cáo Sự Cố (Lưu Hệ Thống)</span>
                  <h3 className="font-heading text-lg font-extrabold text-carbon">{incidentCam.id} — {incidentCam.name}</h3>
                </div>
                <button
                  type="button"
                  onClick={() => setShowIncidentModal(false)}
                  className="w-8 h-8 flex items-center justify-center rounded-lg hover:bg-fog text-slate hover:text-carbon cursor-pointer"
                >
                  <span className="material-symbols-outlined text-[20px]">close</span>
                </button>
              </div>
              <form onSubmit={handleReportIncident} className="px-6 py-5 space-y-4">
                <div>
                  <label className="block text-[10px] font-bold text-slate uppercase mb-2">
                    Loại Sự Cố <span className="text-red-500">*</span>
                  </label>
                  <div className="space-y-2">
                    {INCIDENT_TYPES.map((type) => (
                      <label
                        key={type}
                        className={`flex items-center gap-3 p-2.5 rounded-lg border cursor-pointer transition-all ${
                          incidentForm.type === type ? 'border-signal-orange bg-orange-50' : 'border-chalk bg-fog hover:border-slate'
                        }`}
                      >
                        <input
                          type="radio"
                          name="incidentType"
                          value={type}
                          checked={incidentForm.type === type}
                          onChange={(e) => setIncidentForm((f) => ({ ...f, type: e.target.value }))}
                          className="accent-signal-orange"
                          required
                        />
                        <span className="text-xs font-semibold text-carbon">{type}</span>
                      </label>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="block text-[10px] font-bold text-slate uppercase mb-1">
                    Mô Tả Chi Tiết <span className="text-red-500">*</span>
                  </label>
                  <textarea
                    value={incidentForm.description}
                    onChange={(e) => setIncidentForm((f) => ({ ...f, description: e.target.value }))}
                    rows={3}
                    required
                    minLength={5}
                    placeholder="Nhập mô tả chi tiết tình huống sự cố..."
                    className="w-full px-3 py-2 border border-chalk rounded-lg text-xs focus:outline-none focus:border-signal-orange bg-fog resize-none text-carbon placeholder-slate"
                  />
                </div>

                <div className="flex gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setShowIncidentModal(false)}
                    className="flex-1 h-10 border border-chalk rounded-xl text-xs font-semibold text-graphite hover:bg-fog cursor-pointer"
                  >
                    Hủy
                  </button>
                  <button
                    type="submit"
                    disabled={submittingInc}
                    className="flex-1 h-10 bg-red-600 text-white rounded-xl text-xs font-extrabold hover:opacity-90 shadow-md cursor-pointer disabled:opacity-50"
                  >
                    {submittingInc ? 'Đang lưu...' : 'Báo Cáo Sự Cố'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        </>
      )}
    </div>
  )
}
