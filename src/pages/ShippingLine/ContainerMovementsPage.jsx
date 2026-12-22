import { useCallback, useEffect, useMemo, useState } from 'react'
import { shippingLineApi } from './api/shippingLineApi'
import { btn, card, PageHeader, StatCard, Pill, EmptyState, inputCls, Pager, theadCls } from '../../components/Containers/docUi'

const PAGE_SIZE = 15
const when = (value) => (value ? new Date(value).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' }) : '—')
const kg = (value) => (value == null ? '—' : `${Number(value).toLocaleString('vi-VN')} kg`)
const voyageOf = (row) => [row.vesselName, row.voyageNumber].filter(Boolean).join(' / ') || '—'

const EXPORT_COLUMNS = [
  ['Số container', (r) => <span className="font-mono font-bold text-carbon">{r.containerNo}</span>],
  ['Loại', (r) => r.containerType || '—'],
  ['Booking', (r) => r.bookingNo || '—'],
  ['Tàu / Chuyến', voyageOf],
  ['Cảng dỡ', (r) => r.pod || '—'],
  ['Seal', (r) => r.sealNo || '—'],
  ['VGM', (r) => kg(r.vgmKg)],
  ['Xếp lên tàu lúc', (r) => when(r.loadedAt)],
]

const IMPORT_COLUMNS = [
  ['Số container', (r) => <span className="font-mono font-bold text-carbon">{r.containerNo}</span>],
  ['Loại', (r) => r.containerType || '—'],
  ['B/L', (r) => r.blNumber || '—'],
  ['Tàu / Chuyến', voyageOf],
  ['Hạ bãi lúc', (r) => when(r.dischargedAt)],
  ['Vị trí bãi', (r) => r.yardPosition || '—'],
  ['Trạng thái', (r) => (r.yardStatus === 'IN_YARD'
    ? <Pill tone="green">Đang trong bãi</Pill>
    : <Pill tone="slate">Đã rời bãi {r.leftYardAt ? `· ${when(r.leftYardAt)}` : ''}</Pill>)],
]

/** Hãng tàu xem cont đã xếp lên tàu (chiều xuất) và cont đã dỡ hạ bãi (chiều nhập). Chỉ xem. */
export default function ContainerMovementsPage() {
  const [data, setData] = useState({ exportLoaded: [], importDischarged: [] })
  const [tab, setTab] = useState('export')
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(1)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const load = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const res = await shippingLineApi.getContainerMovements()
      setData({ exportLoaded: res?.exportLoaded || [], importDischarged: res?.importDischarged || [] })
    } catch (err) {
      setError(err?.message || 'Không tải được dữ liệu container.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { load() }, [load])
  useEffect(() => { setPage(1) }, [tab, search])

  const isExport = tab === 'export'
  const source = isExport ? data.exportLoaded : data.importDischarged
  const rows = useMemo(() => {
    const q = search.trim().toUpperCase()
    if (!q) return source
    return source.filter((r) => [r.containerNo, r.bookingNo, r.blNumber, r.vesselName, r.voyageNumber]
      .some((v) => String(v || '').toUpperCase().includes(q)))
  }, [source, search])
  const pageCount = Math.max(1, Math.ceil(rows.length / PAGE_SIZE))
  const visible = rows.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE)
  const columns = isExport ? EXPORT_COLUMNS : IMPORT_COLUMNS
  const inYard = data.importDischarged.filter((r) => r.yardStatus === 'IN_YARD').length

  return (
    <div className="p-6 md:p-8 w-full font-sans flex flex-col gap-6 bg-slate-50 min-h-screen">
      <PageHeader
        badge="Hãng tàu"
        title="Container xếp tàu & hạ bãi"
        actions={<button type="button" className={btn} onClick={load} disabled={loading}>
          <span className="material-symbols-outlined text-base">refresh</span>Tải lại
        </button>}
      />

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-5">
        <StatCard label="Đã xếp lên tàu (xuất)" value={data.exportLoaded.length} hint="Chiều xuất" tone="text-blue-700"
          active={isExport} onClick={() => setTab('export')} />
        <StatCard label="Đã hạ bãi (nhập)" value={data.importDischarged.length} hint="Chiều nhập" tone="text-emerald-700"
          active={!isExport} onClick={() => setTab('import')} />
        <StatCard label="Cont nhập còn trong bãi" value={inYard} hint="Chưa được lấy ra" tone="text-amber-700" />
      </div>

      <div className={card}>
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-5">
          <div className="inline-flex rounded-xl bg-fog p-1 border border-chalk">
            {[['export', 'Đã xếp lên tàu (chiều xuất)'], ['import', 'Đã hạ bãi (chiều nhập)']].map(([key, label]) => (
              <button key={key} type="button" onClick={() => setTab(key)}
                className={`px-4 h-9 rounded-lg text-xs font-bold cursor-pointer ${tab === key ? 'bg-white text-carbon shadow-sm' : 'text-slate hover:text-carbon'}`}>
                {label}
              </button>
            ))}
          </div>
          <div className="w-full md:w-80">
            <input className={inputCls} value={search} onChange={(e) => setSearch(e.target.value)}
              placeholder={isExport ? 'Tìm số cont, booking, tàu, chuyến…' : 'Tìm số cont, B/L, tàu, chuyến…'} />
          </div>
        </div>

        {error && <div className="mb-3 rounded-xl border border-rose-300 bg-rose-50 px-4 py-2 text-xs font-semibold text-rose-700">{error}</div>}

        {loading ? (
          <EmptyState icon="hourglass_empty" title="Đang tải dữ liệu…" />
        ) : rows.length === 0 ? (
          <EmptyState icon={isExport ? 'directions_boat' : 'warehouse'}
            title={isExport ? 'Chưa có container nào được xếp lên tàu' : 'Chưa có container nhập nào được hạ bãi'}>
            {search ? 'Không có kết quả khớp với từ khóa tìm kiếm.' : null}
          </EmptyState>
        ) : (
          <>
            <div className="overflow-x-auto rounded-xl border border-chalk">
              <table className="w-full text-xs">
                <thead className={theadCls}>
                  <tr>{columns.map(([label]) => <th key={label} className="py-3.5 px-4 text-left whitespace-nowrap">{label}</th>)}</tr>
                </thead>
                <tbody className="divide-y divide-chalk">
                  {visible.map((row, i) => (
                    <tr key={`${row.containerNo}-${i}`} className="hover:bg-fog/60">
                      {columns.map(([label, render]) => <td key={label} className="py-3.5 px-4 whitespace-nowrap text-graphite">{render(row)}</td>)}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pager page={page} pageCount={pageCount} total={rows.length} pageSize={PAGE_SIZE} onChange={setPage} />
          </>
        )}
      </div>
    </div>
  )
}
