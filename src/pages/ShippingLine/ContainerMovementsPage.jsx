import { useCallback, useEffect, useMemo, useState } from 'react'
import { shippingLineApi } from './api/shippingLineApi'
import { btn, card, PageHeader, StatCard, Pill, EmptyState, inputCls } from '../../components/Containers/docUi'

const when = (value) => (value ? new Date(value).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' }) : '—')
const day = (value) => (value ? new Date(value).toLocaleDateString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' }) : '—')
const kg = (value) => (value == null ? '—' : `${Number(value).toLocaleString('vi-VN')} kg`)
const voyageTitle = (v) => (v.unlinked ? 'Chưa gắn chuyến tàu' : [v.vesselName, v.voyageNumber].filter(Boolean).join(' / ') || '—')

const STATES = {
  LOADED: ['green', 'Đã lên tàu'],
  IN_YARD_EXPORT: ['blue', 'Trong bãi, chờ xếp'],
  GATED_IN: ['amber', 'Đã vào cổng'],
  NOT_ARRIVED: ['slate', 'Chưa vào cảng'],
  EXCLUDED: ['red', 'Bị loại'],
  IN_YARD: ['green', 'Đang trong bãi'],
  LEFT_YARD: ['purple', 'Đã rời bãi'],
  NOT_DISCHARGED: ['slate', 'Chưa dỡ hạ bãi'],
}
const stateKey = (c, isExport) => (isExport && c.state === 'IN_YARD' ? 'IN_YARD_EXPORT' : c.state)
const VOYAGE_STATUS = { Scheduled: 'Đã lên lịch', Departed: 'Đã rời cảng', Arrived: 'Đã cập cảng', Cancelled: 'Đã hủy' }

const EXPORT_COLUMNS = [
  ['Số container', (c) => <span className="font-mono font-bold text-carbon">{c.containerNo}</span>],
  ['Loại', (c) => c.containerType || '—'],
  ['Booking', (c) => c.bookingNo || '—'],
  ['Seal', (c) => c.sealNo || '—'],
  ['VGM', (c) => kg(c.vgmKg)],
  ['Vị trí bãi', (c) => c.yardPosition || '—'],
  ['Vào cổng', (c) => when(c.gateInAt)],
  ['Lên tàu', (c) => (c.loadedAt ? when(c.loadedAt) : c.state === 'EXCLUDED' && c.exclusionReason ? c.exclusionReason : '—')],
]
const IMPORT_COLUMNS = [
  ['Số container', (c) => <span className="font-mono font-bold text-carbon">{c.containerNo}</span>],
  ['Loại', (c) => c.containerType || '—'],
  ['B/L', (c) => c.blNumber || '—'],
  ['Seal', (c) => c.sealNo || '—'],
  ['Vị trí bãi', (c) => c.yardPosition || '—'],
  ['Hạ bãi', (c) => when(c.dischargedAt)],
  ['Rời bãi', (c) => when(c.leftYardAt)],
]

function Progress({ done, total, tone }) {
  const pct = total ? Math.round((done / total) * 100) : 0
  return (
    <div className="flex items-center gap-2 min-w-32">
      <div className="h-2 flex-1 rounded-full bg-slate-200 overflow-hidden">
        <div className={`h-full rounded-full ${tone}`} style={{ width: `${pct}%` }} />
      </div>
      <span className="text-[11px] font-bold tabular-nums text-carbon whitespace-nowrap">{done}/{total}</span>
    </div>
  )
}

/** Hãng tàu xem từng chuyến tàu: cont nào đã/chưa lên tàu (xuất), đã/chưa dỡ hạ bãi (nhập). Chỉ xem. */
export default function ContainerMovementsPage() {
  const [data, setData] = useState({ exportVoyages: [], importVoyages: [] })
  const [tab, setTab] = useState('export')
  const [search, setSearch] = useState('')
  const [onlyWithContainers, setOnlyWithContainers] = useState(true)
  const [selectedId, setSelectedId] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const load = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const res = await shippingLineApi.getContainerMovements()
      setData({ exportVoyages: res?.exportVoyages || [], importVoyages: res?.importVoyages || [] })
    } catch (err) {
      setError(err?.message || 'Không tải được dữ liệu chuyến tàu.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { load() }, [load])

  const isExport = tab === 'export'
  const source = isExport ? data.exportVoyages : data.importVoyages
  const voyages = useMemo(() => {
    const q = search.trim().toUpperCase()
    return source.filter((v) => (!onlyWithContainers || v.containers.length > 0)
      && (!q || [v.vesselName, v.voyageNumber, ...v.containers.flatMap((c) => [c.containerNo, c.bookingNo, c.blNumber])]
        .some((x) => String(x || '').toUpperCase().includes(q))))
  }, [source, search, onlyWithContainers])
  const selected = voyages.find((v) => v.id === selectedId) || voyages[0] || null

  const doneOf = (v) => (isExport ? v.loaded : v.discharged)
  const totals = useMemo(() => source.reduce((acc, v) => ({
    done: acc.done + (isExport ? v.loaded : v.discharged), pending: acc.pending + v.pending,
  }), { done: 0, pending: 0 }), [source, isExport])

  const switchTab = (key) => { setTab(key); setSelectedId('') }
  const columns = isExport ? EXPORT_COLUMNS : IMPORT_COLUMNS
  const containers = selected
    ? [...selected.containers].sort((a, b) => Number(a.state === 'EXCLUDED') - Number(b.state === 'EXCLUDED'))
    : []

  return (
    <div className="p-6 md:p-8 w-full font-sans flex flex-col gap-6 bg-slate-50 min-h-screen">
      <PageHeader
        badge="Hãng tàu"
        title="Container theo chuyến tàu"
        actions={<button type="button" className={btn} onClick={load} disabled={loading}>
          <span className="material-symbols-outlined text-base">refresh</span>Tải lại
        </button>}
      />

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-5">
        <StatCard label={isExport ? 'Chuyến tàu xuất' : 'Chuyến tàu nhập'} value={source.filter((v) => !v.unlinked).length} hint={isExport ? 'Chiều xuất' : 'Chiều nhập'} tone="text-blue-700" />
        <StatCard label={isExport ? 'Cont đã lên tàu' : 'Cont đã hạ bãi'} value={totals.done} hint="Đã hoàn tất" tone="text-emerald-700" />
        <StatCard label={isExport ? 'Cont chưa lên tàu' : 'Cont chưa hạ bãi'} value={totals.pending} hint="Còn chờ" tone="text-amber-700" />
      </div>

      <div className={card}>
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 mb-5">
          <div className="inline-flex rounded-xl bg-fog p-1 border border-chalk self-start">
            {[['export', 'Chiều xuất (xếp lên tàu)'], ['import', 'Chiều nhập (dỡ hạ bãi)']].map(([key, label]) => (
              <button key={key} type="button" onClick={() => switchTab(key)}
                className={`px-4 h-9 rounded-lg text-xs font-bold cursor-pointer ${tab === key ? 'bg-white text-carbon shadow-sm' : 'text-slate hover:text-carbon'}`}>
                {label}
              </button>
            ))}
          </div>
          <div className="flex flex-col sm:flex-row sm:items-center gap-3">
            <label className="flex items-center gap-2 text-xs font-semibold text-graphite cursor-pointer whitespace-nowrap">
              <input type="checkbox" checked={onlyWithContainers} onChange={(e) => setOnlyWithContainers(e.target.checked)} />
              Chỉ chuyến có cont
            </label>
            <div className="w-full sm:w-80">
              <input className={inputCls} value={search} onChange={(e) => setSearch(e.target.value)}
                placeholder="Tìm tàu, chuyến, số cont, booking, B/L…" />
            </div>
          </div>
        </div>

        {error && <div className="mb-4 rounded-xl border border-rose-300 bg-rose-50 px-4 py-2 text-xs font-semibold text-rose-700">{error}</div>}

        {loading ? (
          <EmptyState icon="hourglass_empty" title="Đang tải dữ liệu…" />
        ) : voyages.length === 0 ? (
          <EmptyState icon="directions_boat" title="Không có chuyến tàu nào">
            {search ? 'Không có kết quả khớp với từ khóa tìm kiếm.' : null}
          </EmptyState>
        ) : (
          <div className="flex flex-col gap-6">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4 gap-4 max-h-[460px] overflow-y-auto p-1">
              {voyages.map((v) => {
                const active = selected?.id === v.id
                return (
                  <button key={v.id} type="button" onClick={() => setSelectedId(v.id)}
                    className={`text-left rounded-xl border p-4 cursor-pointer transition-colors ${active ? 'border-signal-orange bg-orange-50/40 ring-1 ring-signal-orange' : 'border-chalk bg-white hover:bg-fog/60'}`}>
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-bold text-sm text-carbon truncate flex items-center gap-1.5">
                          <span className="material-symbols-outlined text-base text-signal-orange">directions_boat</span>
                          {voyageTitle(v)}
                        </p>
                        <p className="text-[11px] text-slate mt-1">
                          {isExport ? `ETD ${day(v.etd)}${v.pod ? ` · ${v.pod}` : ''}` : v.unlinked ? 'Cont nhận theo tiền tố của hãng' : `ETA ${day(v.eta)}${v.pol ? ` · từ ${v.pol}` : ''}`}
                        </p>
                      </div>
                      {isExport && v.status && <Pill tone={v.status === 'Departed' ? 'purple' : 'blue'}>{VOYAGE_STATUS[v.status] || v.status}</Pill>}
                    </div>
                    <div className="mt-3">
                      <Progress done={doneOf(v)} total={v.total} tone={isExport ? 'bg-emerald-500' : 'bg-blue-500'} />
                      <p className="mt-1.5 text-[11px] text-slate">
                        {isExport ? 'Đã lên tàu' : 'Đã hạ bãi'} {doneOf(v)} · chưa {v.pending}{v.excluded ? ` · bị loại ${v.excluded}` : ''}
                      </p>
                    </div>
                  </button>
                )
              })}
            </div>

            {selected && (
              <div className="min-w-0 border-t border-chalk pt-6">
                <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
                  <div>
                    <h3 className="font-heading text-lg font-extrabold text-carbon">{voyageTitle(selected)}</h3>
                    <p className="text-xs text-slate mt-0.5">
                      {isExport
                        ? `${selected.pol || '—'} → ${selected.pod || '—'} · ETD ${when(selected.etd)}${selected.cyCutoff ? ` · cắt máng ${when(selected.cyCutoff)}` : ''}`
                        : selected.unlinked ? 'Các cont đã dỡ hạ bãi nhưng chưa nằm trong hồ sơ hàng nhập nào' : `${selected.pol || '—'} → cảng · ETA ${when(selected.eta)}`}
                    </p>
                  </div>
                  <div className="flex gap-2">
                    <Pill tone="green">{isExport ? 'Đã lên tàu' : 'Đã hạ bãi'}: {doneOf(selected)}</Pill>
                    <Pill tone="amber">{isExport ? 'Chưa lên tàu' : 'Chưa hạ bãi'}: {selected.pending}</Pill>
                  </div>
                </div>

                {containers.length === 0 ? (
                  <EmptyState icon="inventory_2" title="Chuyến này chưa có container nào" />
                ) : (
                  <div className="overflow-x-auto rounded-xl border border-chalk">
                    <table className="w-full text-xs">
                      <thead className="bg-fog text-slate font-bold uppercase text-[10px] border-b border-chalk">
                        <tr>
                          <th className="py-3.5 px-4 text-left whitespace-nowrap">{columns[0][0]}</th>
                          <th className="py-3.5 px-4 text-left whitespace-nowrap">Trạng thái</th>
                          {columns.slice(1).map(([label]) => <th key={label} className="py-3.5 px-4 text-left whitespace-nowrap">{label}</th>)}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-chalk">
                        {containers.map((c) => {
                          const [tone, label] = STATES[stateKey(c, isExport)] || ['slate', c.state]
                          return (
                            <tr key={c.containerNo} className={`hover:bg-fog/60 ${c.state === 'EXCLUDED' ? 'opacity-60' : ''}`}>
                              <td className="py-3.5 px-4 whitespace-nowrap">{columns[0][1](c)}</td>
                              <td className="py-3.5 px-4 whitespace-nowrap"><Pill tone={tone}>{label}</Pill></td>
                              {columns.slice(1).map(([col, render]) => <td key={col} className="py-3.5 px-4 whitespace-nowrap text-graphite">{render(c)}</td>)}
                            </tr>
                          )
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  )
}
