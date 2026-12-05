import { useEffect, useMemo, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import TienSaMap from '../../features/yard-design/TienSaMap'
import sourceLayout from '../../features/yard-design/tienSaLayout.json'
import { cleanDesign } from '../../features/yard-design/geometry'
import BlockDetail from '../../features/yard-design/BlockDetail'
import operationalPlan from '../../features/yard-design/operationalPlan.json'
import expressApiClient from '../../services/expressApiClient'
import YardSlotHistoryModal from '../../components/Yard/YardSlotHistoryModal'
import ContainerYardDetailModal from '../../components/Yard/ContainerYardDetailModal'
import { yardReservationStore } from '../../services/yardReservationStore'
import yardDischargeService from '../../services/yardDischargeService'
import { padPosition } from '../../features/yard-design/positions'
import { computeBlockDensity, getMergedYardSlotsForBlock } from '../../services/yardPlanningRules'
import '../../features/yard-design/YardDesignPreview.css'

const blockFromPosition = value => /^([A-G]\d{2})(?:[.\-]|$)/i.exec(String(value || '').replace(/^Block\s*/i, '').trim())?.[1]?.toUpperCase() || ''

export default function YardDesignPreview({ previewOnly = false, movement: movementProp = null, embedded = false }) {
  const [searchParams] = useSearchParams()
  const movement = useMemo(() => {
    if (movementProp) return movementProp
    const from = searchParams.get('from')
    const to = searchParams.get('to')
    if (!from && !to) return null
    return { from: from || '', to: to || '', containerId: searchParams.get('container') || '' }
  }, [movementProp, searchParams])
  const pageRoot = useRef(null)
  const layout = useMemo(() => cleanDesign(sourceLayout), [])
  const [detail, setDetail] = useState(false)
  const [code, setCode] = useState(() => blockFromPosition(movement?.from))
  const [query, setQuery] = useState('')
  const [message, setMessage] = useState('')
  const [inventory, setInventory] = useState(null)
  const [inventoryError, setInventoryError] = useState('')

  const [activeMovement, setActiveMovement] = useState(movement)

  useEffect(() => {
    setActiveMovement(movement)
  }, [movement])

  // State quản lý Modal tra cứu lịch sử Slot & Container
  const [historyModal, setHistoryModal] = useState({
    isOpen: false,
    mode: 'slot',
    slotCode: '',
    slotId: null,
    containerNo: '',
  })

  // State quản lý Modal thông tin chi tiết Container bãi
  const [containerModal, setContainerModal] = useState({
    isOpen: false,
    data: null,
  })

  // Đồng bộ danh sách giữ chỗ từ Gate Booking sang Sơ đồ bãi Tiên Sa
  const [localReservations, setLocalReservations] = useState(() => yardReservationStore.getReservations())
  const [inYardMap, setInYardMap] = useState(new Map())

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
    const timer = setInterval(syncInYardFromBackend, 5000)
    return () => {
      active = false
      clearInterval(timer)
    }
  }, [])

  useEffect(() => {
    let pending = false
    const refreshInventory = async () => {
      if (pending || previewOnly) return
      pending = true
      try {
        const snapshotRes = await expressApiClient.get('/yard/layout')
        const snapshot = snapshotRes?.data || snapshotRes
        if (snapshot?.terminalPlan?.version === operationalPlan.version) {
          setInventory(snapshot)
          setInventoryError('')
        }
      } catch (err) {
        // silent fallback
      } finally {
        pending = false
      }
    }

    const handleUpdate = () => {
      setLocalReservations(yardReservationStore.getReservations())
      void refreshInventory()
    }
    window.addEventListener('yard-reservation-updated', handleUpdate)
    window.addEventListener('storage', handleUpdate)
    return () => {
      window.removeEventListener('yard-reservation-updated', handleUpdate)
      window.removeEventListener('storage', handleUpdate)
    }
  }, [previewOnly])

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
          throw Error('Tồn kho chưa khớp phiên bản mặt bằng này.')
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
    void refresh()
    yardReservationStore.getReservationsAsync().then((list) => {
      if (active && Array.isArray(list)) setLocalReservations(list)
    }).catch(() => {})
    const timer = setInterval(refresh, 30000)
    window.addEventListener('focus', refresh)
    return () => {
      active = false
      clearInterval(timer)
      window.removeEventListener('focus', refresh)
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
    return getMergedYardSlotsForBlock(selected.code, inventory, localReservations, inYardMap)
  }, [selected, inventory, localReservations, inYardMap])
  const choose = (area) => {
    setCode(area.code)
    setDetail(true)
    setMessage('')
  }

  function search(event) {
    event.preventDefault()
    const raw = query.trim()
    if (!raw) return

    // 1. Nếu là dạng mã Slot (VD: C01.12.01.1 hoặc C01-06-01-1)
    if (/[.-_/s]/.test(raw) && raw.split(/[.-_/s]+/).length >= 3) {
      setHistoryModal({
        isOpen: true,
        mode: 'slot',
        slotCode: raw.toUpperCase(),
        slotId: null,
        containerNo: '',
      })
      setMessage(`Đang mở lịch sử vị trí slot ${raw}…`)
      return
    }

    // 2. Nếu là số Container (4 chữ cái + số hoặc từ 7 ký tự)
    const upper = raw.toUpperCase().replace(/^CONTs*/, '')
    if (/^[A-Z]{3,4}[0-9]{4,}/.test(upper) || upper.length >= 8) {
      setHistoryModal({
        isOpen: true,
        mode: 'container',
        slotCode: '',
        slotId: null,
        containerNo: upper,
      })
      setMessage(`Đang mở lịch sử di chuyển container ${upper}…`)
      return
    }

    // 3. Nếu là tìm Block thông thường
    const term = upper.replace(/^BLOCK\s*/, '')
    const area = layout.areas.find((item) => item.code === term)
    if (area) {
      choose(area)
      return
    }
    setMessage('Không tìm thấy block, slot hoặc container này.')
  }

  const handleOpenHistory = (historyParams) => {
    setHistoryModal({
      isOpen: true,
      mode: historyParams.mode || 'slot',
      slotCode: historyParams.slotCode || '',
      slotId: historyParams.slotId || null,
      containerNo: historyParams.containerNo || '',
    })
  }

  return (
    <div ref={pageRoot} className={`yard-design-preview${embedded ? ' yard-map-embedded' : ''}`}>
      <div className="yard-map-page">
        {!embedded && (
          <header className="yard-page-heading">
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-signal-orange text-white text-xs font-bold shadow-sm hover:bg-signal-orange/90 transition cursor-pointer"
                onClick={() =>
                  setHistoryModal({
                    isOpen: true,
                    mode: 'container',
                    slotCode: '',
                    slotId: null,
                    containerNo: '',
                  })
                }
              >
                <span className="material-symbols-outlined text-sm">timeline</span>
                Tra cứu Lịch sử Slot & Cont
              </button>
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

            {!previewOnly && (
              <p className="yard-page-message" role="status">
                {inventoryError
                  ? `${inventoryError}${inventory ? ' · Đang hiển thị lần cập nhật gần nhất.' : ''}`
                  : inventory
                  ? `${inventory.slots.filter((s) => s.status === 'occupied' || s.status === 'in_yard').length} container đang lưu bãi · ${
                      Math.max(
                        inventory.slots.filter((s) => s.status === 'reserved').length,
                        localReservations.filter((r) => String(r.status || 'reserved').toLowerCase() === 'reserved').length
                      )
                    } vị trí đã giữ · Cập nhật ${new Date(inventory.generatedAt).toLocaleTimeString(
                      'vi-VN'
                    )}`
                  : 'Đang tải tồn kho…'}
              </p>
            )}

            <div hidden={detail}>
              <TienSaMap
                layout={sourceLayout}
                selectedCode={code}
                onSelectArea={choose}
                blockDensity={blockDensity}
                movement={activeMovement ? { fromBlock: blockFromPosition(activeMovement.from), toBlock: blockFromPosition(activeMovement.to) } : undefined}
              />
            </div>

            {detail && selected && (
              <BlockDetail
                key={selected.code}
                area={selected}
                inventorySlots={mergedInventorySlots}
                focusPosition={
                  blockFromPosition(activeMovement?.from) === selected.code
                    ? activeMovement.from
                    : blockFromPosition(activeMovement?.to) === selected.code
                    ? activeMovement.to
                    : undefined
                }
                maxModules={Math.max(...layout.areas.map((area) => area.planning.bayModules))}
                onBack={() => setDetail(false)}
                onOpenHistory={handleOpenHistory}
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
                      setDetail(false)
                    }}
                  >
                    Bỏ chọn
                  </button>
                </>
              ) : (
                <span>Chọn một block trên bản đồ để xem khu bãi hoặc click vào ô Slot để xem lịch sử.</span>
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

        {/* Modal tra cứu lịch sử Slot & Container */}
        <YardSlotHistoryModal
          isOpen={historyModal.isOpen}
          onClose={() => setHistoryModal((prev) => ({ ...prev, isOpen: false }))}
          initialMode={historyModal.mode}
          initialSlotCode={historyModal.slotCode}
          initialSlotId={historyModal.slotId}
          initialContainerNo={historyModal.containerNo}
        />

        {/* Modal hiển thị chi tiết Container bãi */}
        <ContainerYardDetailModal
          isOpen={containerModal.isOpen}
          onClose={() => setContainerModal({ isOpen: false, data: null })}
          containerData={containerModal.data}
          onOpenHistory={handleOpenHistory}
        />
      </div>
    </div>
  )
}
