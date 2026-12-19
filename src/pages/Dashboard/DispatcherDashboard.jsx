import React, { useCallback, useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import apiClient from '../../services/apiClient'
import { connectDispatcherRealtime } from '../../services/dispatcherRealtimeService'
import { Pill, Meter, Donut, Empty, ErrorBox, num, fmtDateTime, errText } from '../../components/admin/AdminUi'

const PRIORITY = {
  Critical: { label: 'Khẩn cấp', tone: 'red' },
  High: { label: 'Cao', tone: 'amber' },
  Medium: { label: 'Trung bình', tone: 'blue' },
  Low: { label: 'Thấp', tone: 'slate' },
}
const TASK_STATUS = {
  Ready: { label: 'Sẵn sàng', tone: 'blue' },
  Assigned: { label: 'Đã giao', tone: 'violet' },
  InProgress: { label: 'Đang thực hiện', tone: 'amber' },
  Completed: { label: 'Hoàn thành', tone: 'green' },
  Cancelled: { label: 'Đã hủy', tone: 'slate' },
}
const TRIP_TYPE = { pickup: 'Lấy hàng nhập', dropoff: 'Giao hàng xuất' }
const BOOKING_STATUS = { approved: { label: 'Đã duyệt', tone: 'blue' }, ready: { label: 'Sẵn sàng', tone: 'green' } }

const fmtTime = (v) => (v ? new Date(v).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit', hour12: false }) : '—')
const fmtSlot = (v) => v || '—'
const cleanPlace = (v) => (v ? String(v).replace(/\s*\(.*\)\s*$/, '') : '—')

function barColor(pct) {
  if (pct >= 90) return '#ef4444'
  if (pct >= 75) return '#f59e0b'
  return '#10b981'
}

function Card({ title, right, children, className = '' }) {
  return (
    <section className={'bg-paper border border-chalk rounded-xl p-5 md:p-6 shadow-sm min-w-0 ' + className}>
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-chalk pb-3 mb-4">
        <h3 className="font-heading text-base font-bold text-carbon">{title}</h3>
        {right}
      </div>
      {children}
    </section>
  )
}

function Stat({ label, value, sub }) {
  return (
    <div className="bg-paper border border-chalk rounded-xl p-5 shadow-sm">
      <div className="text-xs font-semibold text-graphite">{label}</div>
      <div className="text-3xl font-bold text-carbon mt-2 tabular-nums">{value}</div>
      <p className="text-xs text-slate-500 mt-2">{sub}</p>
    </div>
  )
}

export default function DispatcherDashboard() {
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)
  const [events, setEvents] = useState([])
  const [taskFilter, setTaskFilter] = useState('ALL')
  const reloadTimer = useRef(null)

  const load = useCallback(async () => {
    try {
      const res = await apiClient.get('/dispatcher/overview')
      setData(res.data?.data)
      setError('')
    } catch (e) {
      setError(errText(e))
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    load()
    const timer = setInterval(() => { if (document.visibilityState === 'visible') load() }, 30000)
    return () => clearInterval(timer)
  }, [load])

  // Kênh realtime: khi có sự kiện mới thì ghi vào dòng sự kiện và làm mới số liệu (gộp trong 1 giây)
  useEffect(() => connectDispatcherRealtime((event) => {
    setEvents((cur) => [event, ...cur].slice(0, 8))
    clearTimeout(reloadTimer.current)
    reloadTimer.current = setTimeout(load, 1000)
  }, () => {}), [load])

  useEffect(() => () => clearTimeout(reloadTimer.current), [])

  if (loading && !data) return <div className="p-8 text-sm text-slate-500">Đang tải số liệu điều phối…</div>
  if (!data) return <div className="p-8"><ErrorBox>{error || 'Không tải được số liệu.'}</ErrorBox></div>

  const { tasks, vehicles, yard, gate } = data
  const queue = tasks.queue.filter((t) => taskFilter === 'ALL' || t.priority === taskFilter)
  const hotBlocks = yard.blocks.filter((b) => b.total && b.used / b.total >= 0.9)
  const freeSlots = Math.max(0, yard.totalSlots - yard.usedSlots)

  return (
    <div className="p-6 md:p-8 w-full font-sans space-y-6">
      <div>
        <h2 className="font-heading text-2xl font-bold text-carbon">Tổng quan điều phối</h2>
        <p className="text-sm text-graphite mt-1">Theo dõi vị trí bãi, lịch hẹn cổng và tiến độ xử lý container.</p>
      </div>
      <ErrorBox>{error}</ErrorBox>
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <Stat label="Mức sử dụng bãi" value={yard.totalSlots ? yard.utilization + '%' : '—'} sub={num(yard.usedSlots) + ' / ' + num(yard.totalSlots) + ' ô đã dùng hoặc đặt chỗ'} />
        <Stat label="Vị trí bãi còn trống" value={num(freeSlots)} sub="Chưa lưu container hoặc đặt chỗ" />
        <Stat label="Lịch hẹn hôm nay" value={num(vehicles.arrivalsToday)} sub="Lịch hẹn đã duyệt hoặc sẵn sàng" />
        <Stat label="Lượt qua cổng hôm nay" value={num((gate.gate_in || 0) + (gate.gate_out || 0))} sub={num(gate.gate_in) + ' lượt vào · ' + num(gate.gate_out) + ' lượt ra'} />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <Card
          title="Lệnh bãi cần điều phối"
          className="lg:col-span-2"
          right={
            <div className="inline-flex p-0.5 rounded-lg bg-slate-100 text-xs font-semibold">
              {[['ALL', 'Tất cả'], ['Critical', 'Khẩn cấp'], ['High', 'Cao']].map(([k, label]) => (
                <button key={k} type="button" onClick={() => setTaskFilter(k)} className={`px-3 h-7 rounded-md cursor-pointer transition-colors ${taskFilter === k ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-800'}`}>{label}</button>
              ))}
            </div>
          }
        >
          {queue.length === 0 ? <Empty>Không có lệnh phù hợp.</Empty> : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left text-xs text-slate-500 border-b border-slate-100">
                    <th className="py-2 font-semibold">Container</th>
                    <th className="py-2 font-semibold">Công việc</th>
                    <th className="py-2 font-semibold">Vị trí đích</th>
                    <th className="py-2 font-semibold">Ưu tiên</th>
                    <th className="py-2 font-semibold">Trạng thái</th>
                  </tr>
                </thead>
                <tbody>
                  {queue.map((t) => {
                    const pr = PRIORITY[t.priority] || { label: t.priority, tone: 'slate' }
                    const st = TASK_STATUS[t.status] || { label: t.status, tone: 'slate' }
                    return (
                      <tr key={t.id} className="border-b border-slate-50 last:border-0">
                        <td className="py-2.5 pr-3"><div className="font-semibold text-slate-900 tabular-nums">{t.container || '—'}</div><div className="text-[11px] text-slate-500">{t.containerType || t.code}</div></td>
                        <td className="py-2.5 pr-3 text-slate-700">{t.type}<div className="text-[11px] text-slate-500 truncate max-w-[180px]" title={t.from}>{cleanPlace(t.from)}</div></td>
                        <td className="py-2.5 pr-3 font-semibold text-slate-900 tabular-nums">{fmtSlot(t.to)}</td>
                        <td className="py-2.5 pr-3"><Pill tone={pr.tone}>{pr.label}</Pill></td>
                        <td className="py-2.5"><Pill tone={st.tone}>{st.label}</Pill></td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}
          <div className="mt-3 pt-3 border-t border-slate-100 flex flex-wrap gap-2">
            <Link to="/dispatcher/terminal-operations" className="px-3 h-9 rounded-lg bg-carbon hover:bg-graphite text-white text-xs font-semibold inline-flex items-center">Điều độ tàu &amp; bãi</Link>
            <Link to="/dispatcher/gate-bookings" className="px-3 h-9 rounded-lg border border-slate-300 hover:bg-slate-50 text-slate-700 text-xs font-semibold inline-flex items-center">Lịch hẹn cổng</Link>
          </div>
        </Card>

        <Card title="Tiến độ lệnh bãi">
          <Donut
            items={tasks.byStatus.map((s) => ({ label: (TASK_STATUS[s.status] || {}).label || s.status, value: s.n }))}
            centerLabel="Lệnh"
            size={150}
            empty="Chưa có lệnh bãi."
          />
        </Card>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <Card title="Mức sử dụng theo khối bãi" right={hotBlocks.length ? <Pill tone="red">{hotBlocks.length} khối ≥ 90%</Pill> : <Pill tone="green">Ổn định</Pill>} className="lg:col-span-3">
          {yard.blocks.length === 0 ? <Empty>Chưa có sơ đồ bãi.</Empty> : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-3">
              {yard.blocks.map((b) => {
                const pct = b.total ? Math.round((b.used / b.total) * 100) : 0
                return (
                  <div key={b.block}>
                    <div className="flex items-center justify-between text-xs mb-1">
                      <span className="font-semibold text-slate-800">Khối {b.block}{b.reefer ? <span className="ml-1.5 text-sky-600 font-medium">· cont lạnh</span> : null}</span>
                      <span className="text-slate-500 tabular-nums">{b.used}/{b.total} ô</span>
                    </div>
                    <Meter value={b.used} max={b.total} color={barColor(pct)} />
                  </div>
                )
              })}
            </div>
          )}
        </Card>

      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <Card title="Lịch hẹn cổng đang xử lý và sắp đến" className="lg:col-span-3">
          {vehicles.list.length === 0 && vehicles.arrivals.length === 0 ? <Empty>Không có xe trong cảng hoặc sắp đến.</Empty> : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left text-xs text-slate-500 border-b border-slate-100">
                    <th className="py-2 font-semibold">Biển số</th>
                    <th className="py-2 font-semibold">Tài xế</th>
                    <th className="py-2 font-semibold">Loại chuyến</th>
                    <th className="py-2 font-semibold">Doanh nghiệp</th>
                    <th className="py-2 font-semibold">Hẹn lúc</th>
                    <th className="py-2 font-semibold">Trạng thái</th>
                  </tr>
                </thead>
                <tbody>
                  {[...vehicles.list.map((v) => ({ ...v, inPort: true })), ...vehicles.arrivals].map((v) => {
                    const st = v.inPort ? { label: 'Đang trong cảng', tone: 'green' } : (BOOKING_STATUS[v.status] || { label: v.status, tone: 'slate' })
                    return (
                      <tr key={`${v.id}-${v.inPort ? 'in' : 'arr'}`} className="border-b border-slate-50 last:border-0">
                        <td className="py-2.5 pr-3 font-semibold text-slate-900 tabular-nums">{v.plate || '—'}</td>
                        <td className="py-2.5 pr-3 text-slate-700">{v.driver || '—'}</td>
                        <td className="py-2.5 pr-3 text-slate-700">{TRIP_TYPE[v.type] || v.type}</td>
                        <td className="py-2.5 pr-3 text-slate-600 max-w-[200px] truncate" title={v.carrier}>{v.carrier || '—'}</td>
                        <td className="py-2.5 pr-3 text-slate-600 tabular-nums">{fmtDateTime(v.appointmentStart)}</td>
                        <td className="py-2.5"><Pill tone={st.tone}>{st.label}</Pill></td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}
        </Card>

      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <Card title="Lệnh vừa hoàn thành">
          {tasks.recentDone.length === 0 ? <Empty>Chưa có lệnh nào hoàn thành.</Empty> : (
            <ul className="space-y-2.5 text-sm">
              {tasks.recentDone.map((t) => (
                <li key={t.code} className="flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <span className="font-semibold text-slate-900 tabular-nums">{t.container}</span>
                    <span className="text-slate-500"> · {t.type}{t.location ? ` · ${t.location}` : ''}</span>
                  </div>
                  <span className="text-xs text-slate-500 tabular-nums whitespace-nowrap">{fmtTime(t.doneAt)}</span>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card title="Sự kiện vận hành trực tiếp" right={<Pill tone={events.length ? 'green' : 'slate'}>{events.length ? 'Đang nhận' : 'Chưa có sự kiện'}</Pill>}>
          {events.length === 0 ? <Empty>Sự kiện mới từ cổng, bãi và phương tiện sẽ hiện ở đây.</Empty> : (
            <ul className="space-y-2.5 text-sm">
              {events.map((e, idx) => (
                <li key={`${e.eventId || idx}-${e.domain}`} className="flex items-center justify-between gap-3">
                  <span className="font-medium text-slate-800 truncate">{e.label || e.entityId || e.domain}</span>
                  <span className="text-xs text-emerald-700 font-semibold whitespace-nowrap">{e.status}</span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </div>
  )
}
