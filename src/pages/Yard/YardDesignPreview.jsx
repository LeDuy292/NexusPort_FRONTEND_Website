import { useEffect, useMemo, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import TienSaMap from '../../features/yard-design/TienSaMap'
import sourceLayout from '../../features/yard-design/tienSaLayout.json'
import { cleanDesign } from '../../features/yard-design/geometry'
import BlockDetail from '../../features/yard-design/BlockDetail'
import operationalPlan from '../../features/yard-design/operationalPlan.json'
import expressApiClient from '../../services/expressApiClient'
import ContainerYardDetailModal from '../../components/Yard/ContainerYardDetailModal'
import { yardReservationStore } from '../../services/yardReservationStore'
import yardDischargeService from '../../services/yardDischargeService'
import { renderableYardSlots } from '../../features/yard-design/positions'
import { readYardView, writeYardView } from '../../features/yard-design/yardViewState'
import { computeBlockDensity, getMergedYardSlotsForBlock } from '../../services/yardPlanningRules'
import { isDropoffTruck, truckColor, truckStatusText, truckTitle } from '../../features/yard-design/truckMarkers'
import '../../features/yard-design/YardDesignPreview.css'

const blockFromPosition = value => /^([A-G]\d{2})(?:[.\-]|$)/i.exec(String(value || '').replace(/^Block\s*/i, '').trim())?.[1]?.toUpperCase() || ''

export default function YardDesignPreview({ previewOnly = false, movement: movementProp = null, embedded = false }) {
  const [searchParams, setSearchParams] = useSearchParams()
  const movement = useMemo(() => {
    if (movementProp) return movementProp
    const from = searchParams.get('from')
    const to = searchParams.get('to')
    if (!from && !to) return null
    return { from: from || '', to: to || '', containerId: searchParams.get('container') || '' }
  }, [movementProp, searchParams])
  const pageRoot = useRef(null)
  const layout = useMemo(() => cleanDesign(sourceLayout), [])
  const [localDetail, setDetail] = useState(false)
  const [localCode, setCode] = useState(() => blockFromPosition(movement?.from))
  const urlView = useMemo(() => readYardView(searchParams, layout.areas), [searchParams, layout.areas])
  const detail = embedded ? localDetail : Boolean(urlView)
  const code = embedded ? localCode : urlView?.block || blockFromPosition(movement?.from)
  const [query, setQuery] = useState('')
  const [message, setMessage] = useState('')
  const [inventory, setInventory] = useState(null)
  const [inventoryError, setInventoryError] = useState('')

  const [activeMovement, setActiveMovement] = useState(movement)

  useEffect(() => {
    setActiveMovement(movement)
  }, [movement])

  // State quản lý Modal thông tin chi tiết Container bãi
  const [containerModal, setContainerModal] = useState({
    isOpen: false,
    data: null,
  })

  // Đồng bộ danh sách giữ chỗ từ Gate Booking sang Sơ đồ bãi Tiên Sa
  const [localReservations, setLocalReservations] = useState(() => yardReservationStore.getReservations())
  const [inYardMap, setInYardMap] = useState(new Map())
  const [trucks, setTrucks] = useState([])

  // Xe đang trong cảng và ô xe đang lấy/hạ cont: dữ liệu nhỏ, làm mới 15s/lần khi tab đang hiển thị
  useEffect(() => {
    if (previewOnly) return undefined
    let active = true
    const loadTrucks = async () => {
      if (document.hidden) return
      try {
        const list = await expressApiClient.get('/yard/trucks-in-yard')
        if (active) setTrucks(Array.isArray(list) ? list : (list?.data || []))
      } catch {
        // giữ danh sách cũ nếu lỗi tạm thời
      }
    }
    void loadTrucks()
    const timer = setInterval(loadTrucks, 15000)
    const onVisible = () => { if (!document.hidden) void loadTrucks() }
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      active = false
      clearInterval(timer)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [previewOnly])

  useEffect(() => {
    let active = true
    const syncInYardFromBackend = async () => {
      try {
        const plans = await yardDischargeService.getPlans()
        if (Array.isArray(plans)) {
          const map = new Map()
          for (const p of plans) {
            for (const c of (p.containers || [])) {
              if (c.dischargeStatus === 'IN_YARD') {
                const cNo = (c.containerNumber || '').trim().toUpperCase()
                if (cNo) map.set(cNo, 'in_yard')
                if (c.reservedSlot) {
                  const rawSlot = c.reservedSlot.trim().toUpperCase()
                  map.set(rawSlot, 'in_yard')
                  // Format variants: D01-06-04-1 and D01.06.04.1
                  map.set(rawSlot.replace(/-/g, '.'), 'in_yard')
                  map.set(rawSlot.replace(/\./g, '-'), 'in_yard')
                }
              }
            }
          }
          if (active) setInYardMap(map)
        }
      } catch (err) {
        console.warn('Lỗi đồng bộ IN_YARD trong YardDesignPreview:', err)
      }
    }
    syncInYardFromBackend()
    return () => {
      active = false
    }
  }, [])

  useEffect(() => {
    if (previewOnly) return
    let active = true, pending = false
    const refresh = async () => {
      if (pending || document.hidden) return
      pending = true
      try {
        const snapshotRes = await expressApiClient.get('/yard/layout')
        const snapshot = snapshotRes?.data || snapshotRes
        if (snapshot?.terminalPlan?.version !== operationalPlan.version)
          throw Error('Tồn kho chưa khớp phiên bản mặt bằng hiện tại. Chưa thể xác nhận container và mật độ bãi; cần đồng bộ dữ liệu mặt bằng.')
        if (active) {
          setInventory(snapshot)
          setInventoryError('')
        }
      } catch (error) {
        if (active) setInventoryError(error.message || 'Không tải được tồn kho.')
      } finally {
        pending = false
      }
    }
    const loadReservations = () => yardReservationStore.getReservationsAsync().then((list) => {
      if (active && Array.isArray(list)) setLocalReservations(list)
    }).catch(() => {})
    void refresh()
    void loadReservations()
    // Tồn kho bãi tự làm mới 30s/lần khi tab đang hiển thị (và ngay khi quay lại tab), để ô giữ chỗ/ô có cont
    // khớp với chấm xe (15s/lần) mà không phải tải lại trang.
    const timer = setInterval(() => { void refresh(); void loadReservations() }, 30000)
    const onVisible = () => { if (!document.hidden) { void refresh(); void loadReservations() } }
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      active = false
      clearInterval(timer)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [previewOnly])

  useEffect(() => {
    if (detail) pageRoot.current?.closest('main')?.scrollTo({ top: 0 })
  }, [code, detail])

  const selected = layout.areas.find((area) => area.code === code)

  // Tính mật độ bãi theo từng block dùng chung chuẩn với mọi màn hình dùng TienSaMap
  const blockDensity = useMemo(
    () => computeBlockDensity(layout.areas, inventory, localReservations, inYardMap),
    [layout.areas, inventory, localReservations, inYardMap]
  )

  // Gộp dữ liệu tồn kho API Backend với danh sách đã Giữ chỗ (Dùng chung hàm chuẩn với Modal Điều Độ)
  const mergedInventorySlots = useMemo(() => {
    if (!selected) return []
    return renderableYardSlots(selected, getMergedYardSlotsForBlock(selected.code, inventory, localReservations, inYardMap))
  }, [selected, inventory, localReservations, inYardMap])
  const choose = (area) => {
    setCode(area.code)
    setDetail(true)
    if (!embedded) setSearchParams(previous => writeYardView(previous, area.code))
    setMessage('')
  }
  const showPort = () => {
    setDetail(false)
    if (!embedded) setSearchParams(previous => writeYardView(previous, null))
  }
  const rememberPosition = view => {
    if (!embedded) setSearchParams(previous => writeYardView(previous, code, view), { replace: true })
  }

  function search(event) {
    event.preventDefault()
    const upper = query.trim().toUpperCase().replace(/^CONT\s+/, '')
    if (!upper) return
    const term = upper.replace(/^BLOCK\s*/, '')
    const area = layout.areas.find((item) => item.code === term)
    if (area) {
      choose(area)
      return
    }
    const showPosition = (block, position) => {
      choose(block)
      if (!embedded) setSearchParams(previous => writeYardView(previous, block.code, {
        size: Number(position.bay) % 2 === 0 ? 40 : 20,
        module: Math.floor((Number(position.bay) - 1) / 2),
        row: Number(position.row), tier: Number(position.tier),
      }))
    }
    const position = /^([A-G]\d{2})[.\-_\s]+(\d{1,3})[.\-_\s]+(\d{1,2})[.\-_\s]+(\d{1,2})$/.exec(upper)
    if (position) {
      const block = layout.areas.find(item => item.code === position[1])
      const bay = Number(position[2]), row = Number(position[3]), tier = Number(position[4])
      const span = bay % 2 === 0 ? 2 : 1
      if (block && bay > 0 && Math.floor((bay - 1) / 2) + span <= block.planning.bayModules && row >= 1 && row <= block.planning.rows && tier >= 1 && tier <= block.planning.tiers) {
        showPosition(block, { bay, row, tier })
        return
      }
    } else {
      for (const block of layout.areas) {
        const slots = renderableYardSlots(block, getMergedYardSlotsForBlock(block.code, inventory, localReservations, inYardMap))
        const found = slots.find(slot => String(slot.containerNumber || slot.reservedContainerNumber || slot.containerNo || '').toUpperCase() === upper)
        if (found) {
          showPosition(block, found)
          return
        }
      }
    }
    setMessage('Không tìm thấy block, slot hoặc container này.')
  }

  return (
    <div ref={pageRoot} className={`yard-design-preview${embedded ? ' yard-map-embedded' : ''}`}>
      <div className="yard-map-page">
        {!embedded && (
          <header className="yard-page-heading">
            <div className="flex flex-wrap items-center gap-3">
              <form className="yard-map-search" onSubmit={search}>
                <label className="yard-sr-only" htmlFor="design-map-search">
                  Tìm block, slot hoặc container
                </label>
                <input
                  id="design-map-search"
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  placeholder="Block (A01, B02) hoặc Cont (HLCU...)..."
                />
                <button type="submit">Tìm</button>
              </form>
            </div>
          </header>
        )}

        {(
          <>
            {activeMovement && (
              <div className="yard-movement-summary" role="status">
                <strong>Container {activeMovement.containerId || activeMovement.containerNumber || 'đang di chuyển'}</strong>
                <span><i className="yard-movement-from" /> Nguồn: {activeMovement.from || 'Chưa có vị trí'}</span>
                <span><i className="yard-movement-to" /> Đích: {activeMovement.to || 'Chưa có vị trí'}</span>
                <button
                  type="button"
                  onClick={() => setActiveMovement(null)}
                  className="ml-auto text-xs text-slate-500 hover:text-slate-800 underline cursor-pointer"
                >
                  Đóng hướng dẫn
                </button>
              </div>
            )}

            {message && (
              <p className="yard-page-message" role="status">
                {message}
              </p>
            )}

            {!previewOnly && inventoryError && (
              <p className="yard-page-message" role="alert">{inventoryError}</p>
            )}

            {!previewOnly && (
              <div className="yard-truck-strip flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs" aria-live="polite">
                <strong className="flex items-center gap-1 text-slate-700">
                  <span className="material-symbols-outlined text-base">local_shipping</span>
                  Xe trong cảng: {trucks.length}
                </strong>
                <span className="flex items-center gap-1 text-slate-500"><i style={{ display: 'inline-block', width: 9, height: 9, borderRadius: '50%', background: truckColor('pickup') }} /> Lấy cont</span>
                <span className="flex items-center gap-1 text-slate-500"><i style={{ display: 'inline-block', width: 9, height: 9, borderRadius: '50%', background: truckColor('dropoff') }} /> Hạ cont</span>
                {trucks.map((t) => {
                  const area = t.block ? layout.areas.find((a) => a.code === t.block) : null
                  return (
                    <button
                      type="button"
                      key={`${t.vehiclePlate}-${t.containerNo}`}
                      title={truckTitle(t)}
                      disabled={!area}
                      onClick={() => area && choose(area)}
                      className="flex items-center gap-1.5 rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 font-semibold text-slate-700 enabled:hover:bg-slate-100 enabled:cursor-pointer disabled:opacity-70"
                    >
                      <i style={{ display: 'inline-block', width: 8, height: 8, borderRadius: '50%', background: truckColor(t.bookingType) }} />
                      {t.vehiclePlate} · {isDropoffTruck(t) ? 'hạ' : 'lấy'} {t.containerNo || '—'} · {truckStatusText(t)}
                    </button>
                  )
                })}
              </div>
            )}

            <div hidden={detail}>
              <TienSaMap
                layout={sourceLayout}
                selectedCode={code}
                onSelectArea={choose}
                blockDensity={blockDensity}
                autoLoadInventory={false}
                trucks={trucks}
                movement={activeMovement ? { fromBlock: blockFromPosition(activeMovement.from), toBlock: blockFromPosition(activeMovement.to) } : undefined}
              />
            </div>

            {detail && selected && inventoryError && !inventory && (
              <section className="yard-block-detail" aria-label={`Chi tiết block ${selected.code}`}>
                <header className="yard-detail-heading">
                  <div><button type="button" onClick={showPort}>← Toàn cảng</button><h2>Block {selected.code}</h2></div>
                </header>
                <p role="status">Chưa xác định được tồn kho của block này vì dữ liệu chưa khớp mặt bằng. Không thể kết luận các ô đang trống.</p>
              </section>
            )}
            {detail && selected && !(inventoryError && !inventory) && (
              <BlockDetail
                key={selected.code}
                area={selected}
                initialView={embedded ? undefined : urlView?.selection}
                onViewChange={rememberPosition}
                inventorySlots={mergedInventorySlots}
                trucks={trucks.filter((t) => t.block === selected.code)}
                density={blockDensity?.[selected.code]}
                focusPosition={
                  blockFromPosition(activeMovement?.from) === selected.code
                    ? activeMovement.from
                    : blockFromPosition(activeMovement?.to) === selected.code
                    ? activeMovement.to
                    : undefined
                }
                maxModules={Math.max(...layout.areas.map((area) => area.planning.bayModules))}
                onBack={showPort}
                onOpenContainerDetail={(contData) => {
                  setContainerModal({ isOpen: true, data: contData })
                }}
              />
            )}

            <div className="yard-selection-strip" aria-live="polite">
              {selected ? (
                <>
                  <strong>Block {selected.code}</strong>
                  <span>
                    {layout.sectors.find((sector) => sector.code === selected.sector)?.label}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setCode('')
                      showPort()
                    }}
                  >
                    Bỏ chọn
                  </button>
                </>
              ) : (
                <span>Chọn một block để xem mức sử dụng và vị trí container.</span>
              )}
            </div>

            <details className="yard-block-directory">
              <summary>
                Danh sách block <span>7 khu · 32 block</span>
              </summary>
              {layout.sectors.map((zone) => (
                <div className="yard-block-group" key={zone.code}>
                  <strong>{zone.label}</strong>
                  <div>
                    {layout.areas
                      .filter((area) => area.sector === zone.code)
                      .map((area) => (
                        <button
                          type="button"
                          key={area.code}
                          aria-label={`Chọn block ${area.code}`}
                          aria-pressed={code === area.code}
                          onClick={() => choose(area)}
                        >
                          {area.code}
                        </button>
                      ))}
                  </div>
                </div>
              ))}
            </details>
          </>
        )}

        {/* Modal hiển thị chi tiết Container bãi */}
        <ContainerYardDetailModal
          isOpen={containerModal.isOpen}
          onClose={() => setContainerModal({ isOpen: false, data: null })}
          containerData={containerModal.data}
        />
      </div>
    </div>
  )
}
