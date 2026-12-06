import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { io } from 'socket.io-client'
import { containerService } from '../../services/containerService'
import yardTaskService from '../../services/yardTaskService'

const getRealtimeUrl = () => {
  if (import.meta.env.VITE_REALTIME_URL) return import.meta.env.VITE_REALTIME_URL
  if (import.meta.env.VITE_API_URL && import.meta.env.VITE_API_URL.startsWith('http')) {
    return import.meta.env.VITE_API_URL.replace(/\/api\/?$/, '')
  }
  return 'http://localhost:3001'
}

const getAuthToken = () => {
  try {
    const stored = localStorage.getItem('user') || sessionStorage.getItem('user')
    return stored ? JSON.parse(stored)?.token : null
  } catch {
    return null
  }
}

const FLOW_REALTIME_EVENTS = [
  'yard:updated',
  'yard:slot_updated',
  'yard:outbound_requested',
  'yard:crane_dispatched',
  'yard:container_ready',
  'yard:flow_step_updated',
  'yard:task_updated',
  'yard:relocation_updated',
  'container:gated_in',
  'container:gated_out',
  'container:updated',
  'gate:checkin',
  'gate:checkout',
  'gate:transaction_created',
  'trip:status_updated',
  'notification:new',
]

const VN_TZ = 'Asia/Ho_Chi_Minh'

function vietnamDateKey(value) {
  if (!value) return ''
  return new Intl.DateTimeFormat('en-CA', { timeZone: VN_TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(value))
}

function dayDifference(dateKey) {
  if (!dateKey) return null
  const today = vietnamDateKey(new Date())
  const [year, month, day] = dateKey.split('-').map(Number)
  const [todayYear, todayMonth, todayDay] = today.split('-').map(Number)
  return Math.floor((Date.UTC(todayYear, todayMonth - 1, todayDay) - Date.UTC(year, month - 1, day)) / 86400000)
}

function formatDateTime(value) {
  if (!value) return 'Chưa ghi nhận'
  return new Intl.DateTimeFormat('vi-VN', { timeZone: VN_TZ, dateStyle: 'short', timeStyle: 'short' }).format(new Date(value))
}

function storageFor(visit) {
  if (visit.visitStatus !== 'active') return null
  const bookings = visit.bookings || []
  // Có lịch pickup (xe/tàu) KHÔNG đồng nghĩa cont đã rời bãi.
  // Chỉ dừng tính khi visit_status !== 'active' (sự kiện thực tế: Gate Out hoặc Loaded lên tàu).
  const booking = bookings.find(b => b.bookingType?.toLowerCase() === 'dropoff' && b.appointmentStart)
  if (!booking) return null
  const day = dayDifference(vietnamDateKey(booking.appointmentStart))
  return day === null || day < 0 ? null : { booking, day }
}

function getStatusStyle(visit) {
  if (visit.visitStatus === 'planned') return 'bg-amber-100 text-amber-800 border-amber-300'
  if (visit.visitStatus === 'completed') return 'bg-slate-100 text-slate-700 border-slate-300'
  const storage = storageFor(visit)
  if (storage?.day >= 5) return 'bg-rose-100 text-rose-800 border-rose-300'
  return 'bg-blue-100 text-blue-800 border-blue-300'
}

function getVisitLabel(visit) {
  if (visit.visitStatus === 'planned') return 'Chưa vào bãi'
  if (visit.visitStatus === 'completed') return 'Đã rời bãi'
  const storage = storageFor(visit)
  if (storage?.day >= 5) return 'Quá hạn lưu bãi'
  return 'Đang trong bãi'
}

function getStorageLabel(visit) {
  const storage = storageFor(visit)
  if (!storage) return ''
  if (storage.day >= 5) return `Quá hạn ${storage.day - 4} ngày`
  return `Lưu bãi ngày ${storage.day + 1}/5`
}

export default function ContainerFlow() {
  const navigate = useNavigate()
  const [visits, setVisits] = useState([])
  const [tasks, setTasks] = useState([])
  const [relocations, setRelocations] = useState([])
  const [activeYardContainers, setActiveYardContainers] = useState([])
  const [overview, setOverview] = useState(null)
  const [loading, setLoading] = useState(true)
  const [realtimeConnected, setRealtimeConnected] = useState(false)
  const [lastSyncedAt, setLastSyncedAt] = useState(null)
  const [error, setError] = useState('')
  const [filterStatus, setFilterStatus] = useState('Tất cả')
  const [searchQuery, setSearchQuery] = useState('')
  const [selectedId, setSelectedId] = useState('')
  const [page, setPage] = useState(1)
  const [totalPages, setTotalPages] = useState(1)
  const [totalVisits, setTotalVisits] = useState(0)
  const pageRef = useRef(1)
  const reloadTimerRef = useRef(null)

  const reload = useCallback(async (requestedPage = 1, { silent = false } = {}) => {
    if (!silent) setLoading(true)
    setError('')
    pageRef.current = requestedPage
    const results = await Promise.allSettled([
      containerService.searchYardVisits({ sort: 'recentActivity', page: requestedPage, limit: 10 }),
      yardTaskService.getTasks(),
      yardTaskService.getRelocationTasks(),
      containerService.getYardOverview(),
      yardTaskService.getActiveContainers(),
    ])
    const [visitResult, taskResult, relocationResult, overviewResult, activeYardResult] = results
    const failure = results.slice(0, 4).find(result => result.status === 'rejected')
    if (failure) setError(`Một số dữ liệu chưa tải được: ${failure.reason?.message || 'dịch vụ không phản hồi'}`)
    if (visitResult.status === 'fulfilled') {
      setVisits(visitResult.value?.items || [])
      setPage(visitResult.value?.page || requestedPage)
      setTotalPages(Math.max(1, visitResult.value?.totalPages || 1))
      setTotalVisits(visitResult.value?.total || 0)
    } else if (!silent) {
      setVisits([])
    }
    setTasks(taskResult.status === 'fulfilled' && Array.isArray(taskResult.value) ? taskResult.value : [])
    setRelocations(relocationResult.status === 'fulfilled' && Array.isArray(relocationResult.value) ? relocationResult.value : [])
    if (overviewResult.status === 'fulfilled') setOverview(overviewResult.value)
    if (activeYardResult.status === 'fulfilled' && Array.isArray(activeYardResult.value)) {
      setActiveYardContainers(activeYardResult.value)
    }
    setLastSyncedAt(new Date())
    if (!silent) setLoading(false)
  }, [])

  useEffect(() => { reload(1) }, [reload])

  // Socket.IO realtime: tự động đồng bộ ngay khi có sự kiện Cổng / Bãi / Container
  useEffect(() => {
    const triggerSilentReload = () => {
      if (reloadTimerRef.current) clearTimeout(reloadTimerRef.current)
      reloadTimerRef.current = setTimeout(() => {
        reload(pageRef.current, { silent: true })
      }, 450)
    }

    const token = getAuthToken()
    let socket = null
    if (token) {
      try {
        socket = io(getRealtimeUrl(), {
          auth: { token },
          transports: ['polling', 'websocket'],
          reconnection: true,
          reconnectionAttempts: 10,
          reconnectionDelay: 1500,
        })
        socket.on('connect', () => setRealtimeConnected(true))
        socket.on('disconnect', () => setRealtimeConnected(false))
        FLOW_REALTIME_EVENTS.forEach((evt) => socket.on(evt, triggerSilentReload))
      } catch {
        setRealtimeConnected(false)
      }
    }

    const pollInterval = setInterval(() => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return
      reload(pageRef.current, { silent: true })
    }, 25000)

    return () => {
      clearInterval(pollInterval)
      if (reloadTimerRef.current) clearTimeout(reloadTimerRef.current)
      if (socket) {
        FLOW_REALTIME_EVENTS.forEach((evt) => socket.off(evt, triggerSilentReload))
        socket.disconnect()
      }
    }
  }, [reload])

  const overdueVisits = useMemo(() => visits.filter(visit => visit.visitStatus === 'active' && storageFor(visit)?.day >= 5), [visits])
  const openTasks = useMemo(() => {
    const unique = new Map([...tasks, ...relocations].map(task => [task.id || task.taskCode, task]))
    return [...unique.values()].filter(task => !['completed', 'cancelled', 'canceled', 'failed'].includes(String(task.status || '').toLowerCase()))
  }, [relocations, tasks])

  const locationByContainer = useMemo(() => {
    const map = new Map()
    // Ưu tiên vị trí ô bãi thực tế từ Bản đồ 2D (containers + yard_slots)
    for (const c of activeYardContainers) {
      const container = String(c.containerNo || c.containerNumber || '').toUpperCase()
      const location = c.location || c.slotCode || ''
      if (container && location && !map.has(container)) map.set(container, location)
    }
    const finished = [...tasks, ...relocations]
      .filter(task => String(task.status || '').toLowerCase() === 'completed')
      .sort((a, b) => new Date(b.endTime || b.completedAt || 0) - new Date(a.endTime || a.completedAt || 0))
    for (const task of finished) {
      const container = String(task.containerNo || task.containerNumber || '').toUpperCase()
      const location = task.completedLocation || task.toLocation
      if (container && location && !map.has(container)) map.set(container, location)
    }
    return map
  }, [activeYardContainers, relocations, tasks])

  const rows = useMemo(() => visits.map(visit => {
    const storage = storageFor(visit)
    const booking = storage?.booking || visit.bookings?.find(item => item.bookingType?.toLowerCase() === 'dropoff')
    const receipts = visit.receipts || []
    const gateLocation = receipts.find(receipt => receipt.locationCode)?.locationCode
    const yardLocation = locationByContainer.get(String(visit.containerNumber || '').toUpperCase()) || gateLocation || ''
    const containerTasks = [...tasks, ...relocations].filter(task => String(task.containerNo || task.containerNumber || '').toUpperCase() === String(visit.containerNumber || '').toUpperCase())
    const recentTask = containerTasks.sort((a, b) => new Date(b.endTime || b.startTime || b.createdAt || 0) - new Date(a.endTime || a.startTime || a.createdAt || 0))[0]
    const taskBooking = (visit.bookings || []).find(item => item.bookingType?.toLowerCase() === 'dropoff')
    return {
      ...visit,
      storage,
      booking: booking || taskBooking,
      yardLocation,
      task: recentTask,
      label: getVisitLabel(visit),
      statusClass: getStatusStyle(visit),
      type: visit.containerTypeCode || 'Chưa rõ loại',
    }
  }), [locationByContainer, relocations, tasks, visits])

  const filteredRows = useMemo(() => rows.filter(row => {
    const overdue = (row.storage?.day ?? -1) >= 5
    const filterMatches = filterStatus === 'Tất cả'
      || (filterStatus === 'Chưa vào bãi' && row.visitStatus === 'planned')
      || (filterStatus === 'Đang trong bãi' && row.visitStatus === 'active' && !overdue)
      || (filterStatus === 'Quá hạn lưu bãi' && row.visitStatus === 'active' && overdue)
      || (filterStatus === 'Đã rời bãi' && row.visitStatus === 'completed')
    const query = searchQuery.trim().toLowerCase()
    const matchesSearch = !query || [row.containerNumber, row.visitReference, row.customerName, row.booking?.bookingCode, row.yardLocation]
      .some(value => String(value || '').toLowerCase().includes(query))
    return filterMatches && matchesSearch
  }), [filterStatus, rows, searchQuery])

  const selectedContainer = filteredRows.find(row => row.id === selectedId) || rows.find(row => row.id === selectedId) || filteredRows[0] || null
  const selectedTasks = selectedContainer ? [...tasks, ...relocations].filter(task => String(task.containerNo || task.containerNumber || '').toUpperCase() === String(selectedContainer.containerNumber || '').toUpperCase()) : []
  const recentEvents = useMemo(() => visits.flatMap(visit => (visit.receipts || []).flatMap(receipt => [
    receipt.checkInAt && { id: `${receipt.referenceNo}-in-${visit.id}`, containerNumber: visit.containerNumber, at: receipt.checkInAt, label: 'Vào cổng', location: receipt.locationCode },
    receipt.checkOutAt && { id: `${receipt.referenceNo}-out-${visit.id}`, containerNumber: visit.containerNumber, at: receipt.checkOutAt, label: 'Rời cổng', location: receipt.locationCode },
  ].filter(Boolean))).sort((a, b) => new Date(b.at) - new Date(a.at)).slice(0, 8), [visits])

  const filters = ['Tất cả', 'Chưa vào bãi', 'Đang trong bãi', 'Quá hạn lưu bãi', 'Đã rời bãi']
  return <div className="p-6 w-full font-sans flex flex-col gap-6 relative">

    {error && <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">{error}</div>}

    <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
      <div className="bg-white border border-chalk rounded-2xl p-4 shadow-sm space-y-1">
        <span className="text-slate text-[11px] uppercase font-bold tracking-wider">Dự kiến vào hôm nay</span>
        <div className="text-3xl font-extrabold font-mono text-amber-600">{overview?.expectedInboundToday === undefined ? '—' : Number(overview?.expectedInboundToday || 0)}</div>
        <p className="text-[11px] text-slate">Lịch xe hạ cont theo booking</p>
      </div>
      <div className="bg-white border border-chalk rounded-2xl p-4 shadow-sm space-y-1">
        <span className="text-slate text-[11px] uppercase font-bold tracking-wider">Đang trong bãi</span>
        <div className="text-3xl font-extrabold font-mono text-blue-600">{overview?.yardInventory === undefined ? '—' : Number(overview?.yardInventory || 0)}</div>
        <p className="text-[11px] text-slate">Thực tế đang lưu tại bãi CY</p>
      </div>
      <div className="bg-white border border-chalk rounded-2xl p-4 shadow-sm space-y-1">
        <span className="text-slate text-[11px] uppercase font-bold tracking-wider">Dự kiến ra hôm nay</span>
        <div className="text-3xl font-extrabold font-mono text-purple-600">{overview?.expectedOutboundToday === undefined ? '—' : Number(overview?.expectedOutboundToday || 0)}</div>
        <p className="text-[11px] text-slate">Lịch xe nhận cont & xếp tàu</p>
      </div>
      <div className="bg-white border border-chalk rounded-2xl p-4 shadow-sm space-y-1">
        <span className="text-slate text-[11px] uppercase font-bold tracking-wider">Quá hạn lưu bãi</span>
        <div className="text-3xl font-extrabold font-mono text-rose-600">{overview?.overdue === undefined ? '—' : Number(overview?.overdue || 0)}</div>
        <p className="text-[11px] text-slate">Đang ở bãi & quá 5 ngày booking</p>
      </div>
    </div>

    <div className="bg-white border border-chalk rounded-2xl p-4 shadow-sm flex flex-col md:flex-row justify-between items-center gap-4">
      <div className="flex flex-wrap gap-1.5 text-xs font-bold">
        {filters.map(filter => <button key={filter} onClick={() => setFilterStatus(filter)} className={`px-3 py-1.5 rounded-full transition-colors ${filterStatus === filter ? 'bg-carbon text-white shadow-sm' : 'bg-fog text-slate hover:text-carbon border border-chalk'}`}>{filter}</button>)}
      </div>
      <div className="relative w-full md:w-80 shrink-0">
        <span className="material-symbols-outlined absolute left-3 top-2.5 text-slate text-base">search</span>
        <input type="text" value={searchQuery} onChange={event => setSearchQuery(event.target.value)} placeholder="Tìm số container, booking, vị trí…" className="w-full pl-9 pr-4 py-2 bg-fog border border-chalk rounded-xl text-xs font-medium focus:outline-none focus:border-signal-orange" />
      </div>
    </div>

    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      <section className="lg:col-span-8 bg-white border border-chalk rounded-2xl p-5 shadow-sm space-y-4">
        <div className="flex flex-wrap justify-between items-center border-b border-chalk pb-3 gap-2">
          <div>
            <h2 className="font-heading text-lg font-extrabold text-carbon">Container và lượt bãi</h2>
            <p className="text-[11px] text-slate mt-1">Nhấn vào một dòng để xem booking, lịch sử cổng và lệnh liên quan.</p>
          </div>
          <div className="flex items-center gap-2.5">
            <span
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold border ${
                realtimeConnected
                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                  : 'bg-slate-50 text-slate-500 border-slate-200'
              }`}
              title={lastSyncedAt ? `Đồng bộ lúc ${lastSyncedAt.toLocaleTimeString('vi-VN')}` : 'Đang kết nối realtime'}
            >
              <span className={`w-2 h-2 rounded-full ${realtimeConnected ? 'bg-emerald-500 animate-pulse' : 'bg-slate-400'}`} />
              {realtimeConnected ? 'Realtime' : 'Đang đồng bộ'}
            </span>
            <span className="text-xs text-slate font-mono">{filteredRows.length} / 10 lượt trang này</span>
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[850px] text-left border-collapse text-xs">
            <thead><tr className="bg-fog text-slate font-bold uppercase text-[10px] border-b border-chalk"><th className="py-3 px-3">Container</th><th className="py-3 px-3">Booking / khách hàng</th><th className="py-3 px-3">Vị trí bãi</th><th className="py-3 px-3">Theo dõi booking</th><th className="py-3 px-3 text-right">Trạng thái</th></tr></thead>
            <tbody className="divide-y divide-chalk font-medium">
              {filteredRows.map(row => <tr key={row.id} onClick={() => setSelectedId(row.id)} className={`cursor-pointer transition-colors ${selectedContainer?.id === row.id ? 'bg-orange-50/80 border-l-4 border-l-signal-orange' : 'hover:bg-fog/60'}`}>
                <td className="py-3.5 px-3"><div className="font-mono font-bold text-carbon">{row.containerNumber}</div><div className="text-[10px] text-slate">{row.type} · {row.visitReference || 'Lượt bãi'}</div></td>
                <td className="py-3.5 px-3"><div className="font-mono text-carbon">{row.booking?.bookingCode || 'Chưa liên kết'}</div><div className="text-[10px] text-slate">{row.customerName || 'Chưa có khách hàng'}</div></td>
                <td className="py-3.5 px-3 font-mono text-graphite">{row.yardLocation || 'Chưa ghi nhận ô bãi'}</td>
                <td className="py-3.5 px-3">{row.storage ? <><div className="font-semibold">Ngày {row.storage.day + 1}/5</div><div className="text-[10px] text-slate">Booking: {formatDateTime(row.storage.booking.appointmentStart)}</div></> : <span className="text-[10px] text-slate">{row.visitStatus === 'planned' ? 'Chưa bắt đầu lưu bãi' : 'Chưa đủ dữ liệu booking'}</span>}</td>
                <td className="py-3.5 px-3 text-right"><div className="flex flex-col items-end gap-1"><span className={`px-2.5 py-1 rounded-full text-[10px] font-bold border ${row.statusClass}`}>● {row.label}</span>{row.storage && <span className={`text-[10px] font-bold ${row.storage.day >= 5 ? 'text-red-700' : row.storage.day === 4 ? 'text-amber-700' : 'text-slate'}`}>{getStorageLabel(row)}</span>}</div></td>
              </tr>)}
              {!loading && filteredRows.length === 0 && <tr><td colSpan="5" className="py-10 text-center text-slate">Không có lượt bãi phù hợp.</td></tr>}
              {loading && <tr><td colSpan="5" className="py-10 text-center text-slate">Đang tải dữ liệu từ hệ thống…</td></tr>}
            </tbody>
          </table>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-chalk pt-4">
          <span className="text-xs text-slate">Hiển thị 10 lượt / trang · Tổng cộng <strong className="font-mono text-carbon">{totalVisits}</strong> lượt</span>
          <div className="flex items-center gap-2">
            <button onClick={() => reload(page - 1)} disabled={loading || page <= 1} className="rounded-lg border border-chalk px-3 py-1.5 text-xs font-bold text-carbon hover:bg-fog disabled:cursor-not-allowed disabled:opacity-40">Trước</button>
            <span className="min-w-20 text-center text-xs font-mono text-slate">Trang {page} / {totalPages}</span>
            <button onClick={() => reload(page + 1)} disabled={loading || page >= totalPages} className="rounded-lg border border-chalk px-3 py-1.5 text-xs font-bold text-carbon hover:bg-fog disabled:cursor-not-allowed disabled:opacity-40">Sau</button>
          </div>
        </div>
      </section>

      <aside className="lg:col-span-4 space-y-5">
        <section className="bg-white border border-chalk rounded-2xl p-5 shadow-sm space-y-4">
          <div className="border-b border-chalk pb-3"><span className="text-[10px] font-bold text-signal-orange uppercase tracking-wider">CHI TIẾT LƯỢT BÃI</span><h2 className="font-heading text-xl font-extrabold text-carbon mt-1">{selectedContainer?.containerNumber || 'Chọn container'}</h2><p className="text-xs text-slate font-mono mt-1">{selectedContainer ? `${selectedContainer.type} · ${selectedContainer.visitReference || 'Chưa có mã lượt'}` : 'Chọn một container trong danh sách'}</p></div>
          {selectedContainer && <>
            <div className="bg-fog p-4 rounded-xl border border-chalk space-y-2 text-xs">
              <div className="flex justify-between gap-3"><span className="text-slate">Trạng thái bãi:</span><strong>{getVisitLabel(selectedContainer)}</strong></div>
              <div className="flex justify-between gap-3"><span className="text-slate">Trạng thái booking:</span><strong>{getStorageLabel(selectedContainer) || 'Chưa có booking lưu bãi'}</strong></div>
              <div className="flex justify-between gap-3"><span className="text-slate">Booking:</span><strong className="font-mono">{selectedContainer.booking?.bookingCode || '—'}</strong></div>
              <div className="flex justify-between gap-3"><span className="text-slate">Khách hàng:</span><strong>{selectedContainer.customerName || '—'}</strong></div>
              <div className="flex justify-between gap-3"><span className="text-slate">Ô bãi:</span><strong className="text-signal-orange font-mono">{selectedContainer.yardLocation || 'Chưa ghi nhận'}</strong></div>
              <div className="flex justify-between gap-3"><span className="text-slate">Bắt đầu lượt:</span><strong>{formatDateTime(selectedContainer.startedAt)}</strong></div>
              <div className="flex justify-between gap-3"><span className="text-slate">Hoàn tất lượt:</span><strong>{formatDateTime(selectedContainer.completedAt)}</strong></div>
              <div className="flex justify-between gap-3"><span className="text-slate">Booking giữ vị trí đến:</span><strong>{selectedContainer.storage ? formatDateTime(selectedContainer.storage.booking.appointmentStart) : 'Chưa có'}</strong></div>
            </div>
            <div className="space-y-2"><h3 className="text-[10px] font-bold text-slate uppercase">LỆNH TÁC NGHIỆP LIÊN QUAN</h3>
              {selectedTasks.slice(0, 4).map(task => <div key={task.id || task.taskCode} className="rounded-lg border border-chalk p-3 text-xs"><div className="flex justify-between gap-2"><strong className="font-mono">{task.taskCode || task.shiftingReason || 'Lệnh bãi'}</strong><span className="capitalize text-slate">{String(task.status || '—').replaceAll('_', ' ')}</span></div><div className="mt-1 text-slate">{task.fromLocation || task.sourceBlockCode || '—'} → {task.completedLocation || task.toLocation || task.targetBlockCode || '—'}</div></div>)}
              {selectedTasks.length === 0 && <p className="text-xs text-slate">Chưa có lệnh liên quan đến container này.</p>}
            </div>
          </>}
        </section>

        <section className="bg-white border border-chalk rounded-2xl p-5 shadow-sm space-y-3">
          <div className="border-b border-chalk pb-3"><h2 className="font-heading text-base font-extrabold text-carbon">Sự kiện vào / ra gần đây</h2><p className="text-[10px] text-slate mt-1">Theo biên nhận EIR đã phát hành</p></div>
          <div className="space-y-3">{recentEvents.map(event => <div key={event.id} className="flex gap-3 text-xs"><span className="mt-0.5 h-2.5 w-2.5 shrink-0 rounded-full bg-signal-orange"></span><div className="min-w-0"><div className="font-bold text-carbon">{event.label} · <span className="font-mono">{event.containerNumber}</span></div><div className="text-[10px] text-slate">{formatDateTime(event.at)}{event.location ? ` · ${event.location}` : ''}</div></div></div>)}
            {!loading && recentEvents.length === 0 && <p className="text-xs text-slate">Chưa có sự kiện cổng gần đây.</p>}</div>
        </section>
      </aside>
    </div>

    <p className="text-[11px] text-slate">Mốc lưu bãi đang theo booking 5 ngày: ngày booking tính là ngày đầu. Hệ thống hiện theo dõi và thông báo; phí lưu bãi chưa được tính tại trang này.</p>
  </div>
}
