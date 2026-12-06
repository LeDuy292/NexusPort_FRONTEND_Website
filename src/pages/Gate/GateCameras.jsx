import React, { useState, useEffect, useCallback, useRef } from 'react'
import gateService from '../../services/gateService'
import apiClient from '../../services/apiClient'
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

export default function GateCameras() {
  const [currentTime, setCurrentTime] = useState('')
  const [fullscreen, setFullscreen] = useState(null)
  const [cameraError, setCameraError] = useState('')
  const [browserStream, setBrowserStream] = useState(() => browserCamera.stream)
  const [browserLane, setBrowserLane] = useState(() => (browserCamera.active ? 'IN' : null))
  const [startingWebcam, setStartingWebcam] = useState(false)
  const previewLanes = useRef(new Set())
  const [cameras, setCameras] = useState([
    { id: 'CAM-01', lane: 'IN', gate: 'Cổng Vào (Làn kiểm soát)', status: 'Đang kiểm tra...', enabled: false, connected: false, anpr: true, lastPlate: '—', lastContainer: null, lastTime: '—', vehiclesProcessed: 0 },
    { id: 'CAM-02', lane: 'OUT', gate: 'Cổng Ra (Làn xuất cảng)', status: 'Đang kiểm tra...', enabled: false, connected: false, anpr: true, lastPlate: '—', lastContainer: null, lastTime: '—', vehiclesProcessed: 0 },
  ])

  useEffect(() => {
    const unsub = browserCamera.onChange((nextStream) => {
      setBrowserStream(nextStream)
      if (!nextStream) setBrowserLane(null)
    })
    return unsub
  }, [])

  const handleToggleBrowserWebcam = async (lane) => {
    setCameraError('')
    if (browserStream && browserLane === lane) {
      browserCamera.stop()
      setBrowserLane(null)
      return
    }
    setStartingWebcam(true)
    try {
      const s = await browserCamera.start()
      setBrowserStream(s)
      setBrowserLane(lane)
    } catch (err) {
      setCameraError(err?.message || 'Trình duyệt từ chối quyền truy cập Webcam. Vui lòng cấp quyền camera trên thanh địa chỉ.')
    } finally {
      setStartingWebcam(false)
    }
  }

  const refreshCameraStatus = useCallback(async () => {
    const health = await gateService.checkAiHealth().catch(() => ({ isOnline: false }))
    if (!health.isOnline) {
      setCameras(prev => prev.map(camera => ({ ...camera, status: 'Sẵn sàng (Webcam)', enabled: false, connected: false })))
      return
    }

    const status = await gateService.getHardwareStatus().catch(() => ({ success: false }))
    if (!status.success) return
    setCameras(prev => prev.map(camera => {
      const hardware = camera.lane === 'IN' ? status.data.camera_in : status.data.camera_out
      const enabled = Boolean(hardware?.enabled)
      const connected = Boolean(hardware?.connected)
      return {
        ...camera,
        enabled,
        connected,
        status: enabled ? (connected ? 'Online' : 'Đang mở') : 'Sẵn sàng (Webcam)',
      }
    }))
  }, [])

  const refreshGateStats = useCallback(async () => {
    try {
      const res = await apiClient.get('/gate-overview', { timeout: 10000 })
      const data = res.data?.data
      if (!data) return
      const recent = Array.isArray(data.recent) ? data.recent : []
      const lastIn = recent.find((r) => r.gateType === 'gate_in')
      const lastOut = recent.find((r) => r.gateType === 'gate_out')
      const fmtTime = (ts) => ts ? new Date(ts).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit', second: '2-digit' }) : '—'

      setCameras((prev) => prev.map((cam) => {
        const isIn = cam.lane === 'IN'
        const last = isIn ? lastIn : lastOut
        return {
          ...cam,
          vehiclesProcessed: isIn ? Number(data.today?.gateIn || 0) : Number(data.today?.gateOut || 0),
          lastPlate: last?.plate || '—',
          lastContainer: last?.container || null,
          lastTime: fmtTime(last?.checkedAt),
        }
      }))
    } catch (_) { /* ignore */ }
  }, [])

  useEffect(() => {
    refreshGateStats()
    const statsPoll = setInterval(refreshGateStats, 10000)
    return () => clearInterval(statsPoll)
  }, [refreshGateStats])

  useEffect(() => {
    refreshCameraStatus()
    const poll = setInterval(refreshCameraStatus, 5000)
    return () => clearInterval(poll)
  }, [refreshCameraStatus])

  // Thử kết nối camera phần cứng của AI Service nếu đang chạy local; trên cloud sẽ không báo lỗi đỏ mà cho bật Webcam trình duyệt
  useEffect(() => {
    let mounted = true
    const tryServerPreview = async () => {
      const result = await gateService.setCameraPreview('IN', true).catch(() => ({ success: false }))
      if (!mounted) {
        if (result.success) await gateService.setCameraPreview('IN', false).catch(() => {})
        return
      }
      if (result.success && result.data?.preview_enabled) {
        previewLanes.current.add('IN')
        refreshCameraStatus()
      }
    }
    tryServerPreview()
    return () => {
      mounted = false
      previewLanes.current.forEach(lane => gateService.setCameraPreview(lane, false).catch(() => {}))
      previewLanes.current.clear()
    }
  }, [refreshCameraStatus])

  useEffect(() => {
    const tick = () => setCurrentTime(new Date().toLocaleTimeString('vi-VN'))
    tick()
    const t = setInterval(tick, 1000)
    return () => clearInterval(t)
  }, [])

  const activeCount = cameras.filter(c => c.connected || (browserStream && browserLane === c.lane)).length

  return (
    <div className="p-6 md:p-8 w-full font-sans flex flex-col gap-6 bg-slate-50 min-h-screen">

      {/* Header */}
      <div className="bg-white border border-chalk rounded-2xl p-5 shadow-sm flex flex-wrap justify-between items-center gap-4">
        <div>
          <span className="text-xs font-extrabold bg-orange-100 text-orange-800 px-3 py-0.5 rounded-full uppercase">Nhân viên cổng</span>
          <h2 className="font-heading text-2xl sm:text-3xl font-extrabold text-carbon mt-1">Giám Sát Camera Cổng</h2>
          <p className="text-xs text-slate mt-0.5">
            Hiển thị dữ liệu lượt xe thật từ PostgreSQL và hỗ trợ xem trực tiếp Webcam USB trên trình duyệt hoặc luồng AI Service cục bộ.
          </p>
        </div>
        <div className="text-right">
          <div className="text-xl font-extrabold text-carbon tabular-nums">{currentTime}</div>
          <div className="text-xs text-slate tabular-nums">
            {activeCount}/{cameras.length} camera đang phát hình
          </div>
        </div>
      </div>

      {cameraError && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 flex items-center justify-between gap-3">
          <span>{cameraError}</span>
          <button type="button" onClick={() => setCameraError('')} className="text-xs font-bold underline cursor-pointer">Đóng</button>
        </div>
      )}

      {/* Camera Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {cameras.map(cam => {
          const isBrowserLive = Boolean(browserStream && browserLane === cam.lane)
          const isLive = cam.connected || isBrowserLive

          return (
            <div key={cam.id} className={`bg-white rounded-2xl border-2 shadow-sm overflow-hidden flex flex-col ${isLive ? 'border-emerald-300' : 'border-slate-200'}`}>

              {/* Camera Header */}
              <div className="p-4 border-b border-chalk flex justify-between items-center gap-2">
                <div>
                  <span className="font-extrabold text-carbon text-sm">{cam.gate}</span>
                  <div className="text-[11px] text-slate tabular-nums">{cam.id}</div>
                </div>
                <div className="flex items-center gap-2">
                  <span className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold border flex items-center gap-1.5 ${
                    isLive ? 'bg-emerald-50 text-emerald-800 border-emerald-300' : 'bg-slate-100 text-slate-600 border-slate-200'
                  }`}>
                    <span className={`w-2 h-2 rounded-full ${isLive ? 'bg-emerald-500 animate-pulse' : 'bg-slate-400'}`} />
                    {isBrowserLive ? 'Webcam trực tiếp' : cam.connected ? 'AI Stream Online' : 'Chưa bật hình'}
                  </span>
                </div>
              </div>

              {/* Camera Viewport */}
              <div
                className={`relative bg-[#0d1117] ${isLive ? 'cursor-pointer' : ''} group`}
                style={{ aspectRatio: '16/9' }}
                onClick={() => isLive && setFullscreen({ ...cam, isBrowserLive })}
              >
                {isBrowserLive ? (
                  <>
                    <LocalWebcamVideo
                      stream={browserStream}
                      className="absolute inset-0 w-full h-full object-cover"
                    />
                    <div className="absolute top-2.5 left-2.5 bg-black/75 text-emerald-400 text-[10px] font-bold px-2 py-0.5 rounded flex items-center gap-1.5 tabular-nums">
                      <span className="w-1.5 h-1.5 rounded-full bg-red-500 animate-ping" />
                      LIVE WEBCAM · {currentTime}
                    </div>
                  </>
                ) : cam.connected ? (
                  <>
                    <img
                      src={`${gateService.getVideoFeedUrl(cam.lane)}&t=${cam.id}`}
                      alt={`Camera ${cam.gate}`}
                      className="absolute inset-0 w-full h-full object-cover"
                    />
                    <div className="absolute top-2.5 left-2.5 bg-black/75 text-emerald-400 text-[10px] font-bold px-2 py-0.5 rounded tabular-nums">
                      LIVE · {currentTime}
                    </div>
                  </>
                ) : (
                  <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 p-4 text-center bg-slate-900/95">
                    <div className="w-12 h-12 rounded-full bg-slate-800 border border-slate-700 flex items-center justify-center text-slate-300">
                      <span className="material-symbols-outlined text-[24px]">videocam</span>
                    </div>
                    <div className="space-y-1">
                      <div className="text-xs font-bold text-slate-200">Chưa kết nối luồng video</div>
                      <p className="text-[11px] text-slate-400 max-w-xs">
                        Bấm nút bên dưới để mở trực tiếp Webcam USB / Camera máy tính của bạn cho {cam.gate.toLowerCase()}.
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={startingWebcam}
                      onClick={(e) => { e.stopPropagation(); handleToggleBrowserWebcam(cam.lane) }}
                      className="px-4 py-2 rounded-xl bg-orange-500 hover:bg-orange-600 text-white text-xs font-bold flex items-center gap-1.5 shadow-sm cursor-pointer disabled:opacity-60"
                    >
                      <span className="material-symbols-outlined text-[16px]">videocam</span>
                      <span>{startingWebcam ? 'Đang mở Webcam...' : 'Bật Webcam trực tiếp'}</span>
                    </button>
                  </div>
                )}
              </div>

              {/* Camera Info */}
              <div className="p-4 space-y-3">
                <div className="grid grid-cols-2 gap-2.5 text-xs">
                  <div className="bg-fog p-2.5 rounded-xl border border-chalk">
                    <div className="text-[10px] text-slate uppercase font-semibold mb-0.5">Nguồn hình ảnh</div>
                    <div className={`font-bold text-xs flex items-center gap-1.5 ${isLive ? 'text-emerald-700' : 'text-slate-500'}`}>
                      <span className={`w-1.5 h-1.5 rounded-full ${isLive ? 'bg-emerald-500 animate-pulse' : 'bg-slate-400'}`} />
                      {isBrowserLive ? 'Webcam trình duyệt' : cam.connected ? 'AI Service MJPEG' : 'Chờ bật camera'}
                    </div>
                  </div>
                  <div className="bg-fog p-2.5 rounded-xl border border-chalk">
                    <div className="text-[10px] text-slate uppercase font-semibold mb-0.5">Lượt xe hôm nay</div>
                    <div className="font-extrabold text-carbon text-xs tabular-nums">{cam.vehiclesProcessed} xe</div>
                  </div>
                </div>

                <div className={`p-3 rounded-xl border ${cam.lastPlate !== '—' ? 'bg-blue-50/70 border-blue-200' : 'bg-fog border-chalk'}`}>
                  <div className="text-[10px] text-slate uppercase mb-1 font-bold">Lượt qua cổng gần nhất (DB thật)</div>
                  <div className="flex justify-between items-center gap-2">
                    <div className="min-w-0">
                      <span className="font-extrabold text-sm text-carbon tabular-nums">{cam.lastPlate}</span>
                      {cam.lastContainer && (
                        <span className="ml-2 text-xs font-semibold text-blue-700 tabular-nums">· {cam.lastContainer}</span>
                      )}
                    </div>
                    <span className="text-[11px] text-slate tabular-nums shrink-0">{cam.lastTime}</span>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    disabled={startingWebcam}
                    onClick={() => handleToggleBrowserWebcam(cam.lane)}
                    className={`h-9 rounded-xl font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                      isBrowserLive
                        ? 'bg-rose-50 text-rose-700 border border-rose-200 hover:bg-rose-100'
                        : 'bg-orange-50 text-orange-700 border border-orange-200 hover:bg-orange-100'
                    }`}
                  >
                    <span className="material-symbols-outlined text-[16px]">{isBrowserLive ? 'videocam_off' : 'videocam'}</span>
                    <span>{isBrowserLive ? 'Tắt Webcam' : 'Bật Webcam'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setFullscreen({ ...cam, isBrowserLive })}
                    disabled={!isLive}
                    className={`h-9 rounded-xl font-bold text-xs flex items-center justify-center gap-1.5 ${
                      isLive
                        ? 'border border-slate-300 text-slate-700 hover:bg-slate-100 cursor-pointer'
                        : 'bg-slate-100 text-slate-400 cursor-not-allowed'
                    }`}
                  >
                    <span className="material-symbols-outlined text-[16px]">fullscreen</span>
                    <span>Toàn màn hình</span>
                  </button>
                </div>
              </div>
            </div>
          )
        })}
      </div>

      {/* Fullscreen Modal */}
      {fullscreen && (
        <div className="fixed inset-0 bg-black z-50 flex flex-col">
          <div className="flex justify-between items-center px-6 py-3 bg-[#0a0a0a] border-b border-white/10">
            <div className="flex items-center gap-4">
              <span className="flex items-center gap-2 text-white font-bold text-sm">
                <span className="w-2 h-2 bg-orange-500 rounded-full animate-pulse" />
                {fullscreen.gate} · {fullscreen.id}
              </span>
              <span className="px-2.5 py-0.5 bg-emerald-900/80 text-emerald-300 border border-emerald-700 rounded-full text-[11px] font-bold flex items-center gap-1.5">
                <span className="w-1.5 h-1.5 bg-emerald-400 rounded-full animate-pulse" />
                {fullscreen.isBrowserLive ? 'WEBCAM TRỰC TIẾP' : 'XEM CAMERA TRỰC TIẾP'}
              </span>
            </div>
            <div className="flex items-center gap-4">
              <span className="text-emerald-400 text-sm font-semibold tabular-nums">{currentTime}</span>
              <button
                type="button"
                onClick={() => setFullscreen(null)}
                className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center text-white cursor-pointer"
              >
                <span className="material-symbols-outlined text-sm">close</span>
              </button>
            </div>
          </div>

          <div className="flex-1 relative overflow-hidden bg-black">
            {fullscreen.isBrowserLive && browserStream ? (
              <LocalWebcamVideo stream={browserStream} className="w-full h-full object-contain" />
            ) : (
              <img
                src={gateService.getVideoFeedUrl(fullscreen.lane)}
                alt={`Camera ${fullscreen.gate} toàn màn hình`}
                className="w-full h-full object-contain"
              />
            )}
            <div className="absolute top-4 left-4 bg-black/75 text-emerald-400 text-xs font-bold px-3.5 py-2 rounded-xl tabular-nums">
              LIVE · {fullscreen.gate} · {currentTime}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
