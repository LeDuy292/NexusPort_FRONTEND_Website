import { useState, useMemo, useEffect, useRef } from 'react'
import { padPosition } from '../../features/yard-design/positions'
import { yardReservationStore } from '../../services/yardReservationStore'
import { manifestPortSyncService } from '../../services/manifestPortSyncService'
import { resolveTargetBlock, isContainer20, getContainerKey, getMergedYardSlotsForBlock } from '../../services/yardPlanningRules'
import tienSaLayout from '../../features/yard-design/tienSaLayout.json'
import Select from '../ui/Select'
import { allowedBlocksFor, zoneViolation } from '../../features/yard-design/zoneRules'
import apiClient from '../../services/apiClient'
import { relocationSlotAtModule } from '../../features/yard-design/relocationSlots'

// Helper tính mảng module (0-indexed) mà container chiếm dụng dựa trên Bay & Size
function getModulesForBay(bayNum, size) {
  const b = Number(bayNum) || 1
  if (size === 40 || b % 2 === 0) {
    // 40ft kép chiếm 2 module: bay 2 -> module 0 & 1; bay 6 -> module 2 & 3; bay 10 -> module 4 & 5
    const m = b % 2 === 0 ? Math.floor(b / 2) - 1 : Math.floor((b - 1) / 2)
    const start = Math.max(0, m)
    return [start, start + 1]
  } else {
    // 20ft đơn chiếm 1 module: bay 1 -> module 0; bay 3 -> module 1; bay 5 -> module 2
    const m = Math.floor((b - 1) / 2)
    return [Math.max(0, m)]
  }
}

export default function YardSlotReservationModal({
  isOpen,
  onClose,
  block,
  booking,
  currentReservation,
  onConfirm,
  siblingContainers = [],
  manualOverrides = {},
  skipAutoSync = false,
  selectionOnly = false,
}) {
  // Toàn bộ các Khu Bãi (Block) chuẩn Cảng Tiên Sa từ Bản đồ thiết kế
  const availableBlocks = useMemo(() => {
    const rawAreas = tienSaLayout.areas || tienSaLayout.blocks || []
    return rawAreas.map(a => ({
      code: a.code || a.blockCode,
      blockCode: a.code || a.blockCode,
      zone: a.zone || a.sourceGroup || '',
      note: a.note || '',
      maxRows: a.planning?.rows || 6,
      maxTiers: a.planning?.tiers || 4,
      planning: a.planning || { bayModules: 28, rows: 6, tiers: 4 }
    }))
  }, [])

  // Chỉ cho chọn block đúng khu của container: lạnh -> khu lạnh, thường -> khu thường
  const zoneBlocks = useMemo(() => {
    const allowed = allowedBlocksFor(booking, availableBlocks)
    return allowed.length ? allowed : availableBlocks
  }, [booking, availableBlocks])

  // Hiện trạng bãi THẬT: bắt buộc tải xong dữ liệu bãi thành công rồi mới hiển thị lưới đặt chỗ
  const [liveSlots, setLiveSlots] = useState([])
  const [configuredSlots, setConfiguredSlots] = useState([])
  const [storeReservations, setStoreReservations] = useState(() => yardReservationStore.getReservationsSync() || [])
  const [yardStatus, setYardStatus] = useState('loading') // 'loading' | 'ready' | 'error'
  const [yardLoadError, setYardLoadError] = useState('')
  const [reloadNonce, setReloadNonce] = useState(0)
  useEffect(() => {
    if (!isOpen) {
      setYardStatus('loading')
      setYardLoadError('')
      return undefined
    }
    let alive = true
    setYardStatus('loading')
    setYardLoadError('')
    Promise.all([
      apiClient.get('/yard/layout'),
      yardReservationStore.getReservationsAsync().catch(() => null),
    ])
      .then(([res, fetchedRes]) => {
        if (!alive) return
        const raw = res?.data?.slots || res?.slots || res?.data?.data?.slots
        if (!Array.isArray(raw)) {
          throw new Error('Dữ liệu sơ đồ bãi không hợp lệ.')
        }
        // Chỉ lấy những slot thực sự có container (loại bỏ ô trống và ô mồ côi không có mã container)
        const occ = raw.filter(
          (s) =>
            s &&
            s.status !== 'empty' &&
            Boolean(s.containerNumber || s.containerId || s.reservedContainerNumber)
        )
        setLiveSlots(occ)
        setConfiguredSlots(raw)
        if (Array.isArray(fetchedRes)) setStoreReservations(fetchedRes)
        setYardStatus('ready')
      })
      .catch((err) => {
        if (!alive) return
        setLiveSlots([])
        setConfiguredSlots([])
        setYardLoadError(err?.message || 'Không thể tải dữ liệu mặt bằng bãi. Vui lòng thử lại.')
        setYardStatus('error')
      })
    return () => { alive = false }
  }, [isOpen, reloadNonce])

  // State Block đang được chọn để tương tác 2D
  const [activeBlock, setActiveBlock] = useState(block)

  useEffect(() => {
    // Block được truyền vào sai khu thì đổi sang block đầu tiên đúng khu
    const wanted = block && !zoneViolation(booking, block.blockCode || block.code) ? block : (zoneBlocks[0] || block)
    if (wanted) {
      setActiveBlock(wanted)
    } else if (availableBlocks.length > 0 && !activeBlock) {
      setActiveBlock(availableBlocks[0])
    }
  }, [block, isOpen, availableBlocks, zoneBlocks, booking]) // eslint-disable-line react-hooks/exhaustive-deps

  // Determine default container size from booking (e.g. '40FT HC' -> 40, '20FT' -> 20)
  const isDefault40 = useMemo(() => {
    const type = (booking?.containerType || '').toUpperCase()
    return type.includes('40') || type.includes('45') || (!type.includes('20') && Boolean(type))
  }, [booking?.containerType])

  const [size, setSize] = useState(isDefault40 ? 40 : 20)
  const [currentTier, setCurrentTier] = useState(1)
  const [warningMessage, setWarningMessage] = useState('')
  const [successNotice, setSuccessNotice] = useState('')
  
  // Total modules, rows and tiers for this block
  const bayModules = useMemo(() => {
    if (activeBlock?.planning?.bayModules) return activeBlock.planning.bayModules
    if (activeBlock?.slots?.length) {
      const maxBay = Math.max(...activeBlock.slots.map((s) => Number(s.bay) || 1))
      return Math.max(10, Math.ceil(maxBay / 2))
    }
    return 28 // Default 28 modules cho Cảng Tiên Sa
  }, [activeBlock])

  const maxRows = activeBlock?.maxRows || activeBlock?.planning?.rows || 6
  const maxTiers = activeBlock?.maxTiers || activeBlock?.planning?.tiers || 4

  // Selection state: { module, row, tier } hoặc null nếu chưa chọn ô nào trong block hiện tại
  const [selection, setSelection] = useState(null)
  const [existingReservation, setExistingReservation] = useState(null)
  const prevOpenRef = useRef(false)
  const prevBlockCodeRef = useRef('')

  const currentBlockCode = activeBlock?.blockCode || activeBlock?.code || 'A01'
  const currentContId = (booking?.containerId || booking?.containerNo || '').trim().toUpperCase()
  const currentBookId = (booking?.id || booking?.bookingCode || '').trim().toUpperCase()

  // 1. TẬP HỢP TOÀN BỘ CÁC CONTAINER ĐANG CÓ MẶT TẠI BLOCK NÀY (ĐỒNG NHẤT 100% VỚI /yard VÀ MODAL PHÂN BỔ TÀU)
  const existingYardContainers = useMemo(() => {
    if (!isOpen) return []
    const curBlock = String(currentBlockCode || '').trim().toUpperCase()
    const targetContKey = String(currentContId || '').trim().toUpperCase()

    const result = []
    const seenSlots = new Set()

    const addContRecord = (item, source) => {
      if (!item || item.status === 'empty') return

      const rawCont = (item.containerNumber || item.containerNo || item.containerId || '').trim().toUpperCase()
      // Bỏ qua nếu không có mã container thực tế (tránh hiện đuôi UUID slot mồ côi như 98895C / E40430)
      if (!rawCont) return

      const cId = rawCont
      // Bỏ qua container hiện tại đang được điều độ chọn vị trí mới
      if (targetContKey && (cId === targetContKey || (rawCont && rawCont === targetContKey))) return

      const override = manualOverrides[cId] || manualOverrides[item.containerNumber] || manualOverrides[item.id]
      const slot = override || item.autoYardSlot || item.slot || item
      const blockCode = (
        override?.blockCode ||
        override?.block ||
        slot.blockCode ||
        slot.block ||
        item.blockCode ||
        item.block ||
        resolveTargetBlock(item, 'IMPORT') ||
        curBlock
      ).trim().toUpperCase()

      if (blockCode !== curBlock) return

      const is20 = isContainer20({ ...item, ...slot }) || (Number(slot.bay || item.bay || 0) % 2 !== 0)
      const sizeNum = is20 ? 20 : 40
      const bayNum = Number(override?.bay || slot.bay || item.bay || (is20 ? 1 : 2))
      const rowNum = Number(override?.row || slot.row || item.row || 1)
      const grossKg = Number(item.grossWeightKg || 22000)
      const tierNum = Number(override?.tier || slot.tier || item.tier || (grossKg >= 22000 ? 1 : 2))
      const coveredMods = getModulesForBay(bayNum, sizeNum)

      const key = `${rowNum}-${tierNum}-${coveredMods[0]}`
      if (seenSlots.has(key)) return
      seenSlots.add(key)

      const isSibling = source === 'sibling' || Boolean(item.isSiblingVessel)
      const isRes = source === 'store' || item.status === 'reserved'

      result.push({
        id: item.id || `occ-${cId || key}`,
        block: curBlock,
        blockCode: curBlock,
        bay: bayNum,
        row: rowNum,
        tier: tierNum,
        size: sizeNum,
        containerLengthFt: sizeNum,
        moduleSpan: sizeNum === 40 ? 2 : 1,
        moduleStart: coveredMods[0] + 1,
        coveredModules: coveredMods,
        status: isSibling ? 'sibling_vessel' : (isRes ? 'reserved' : (item.status || 'occupied')),
        containerNumber: cId || item.containerNumber || 'CONT BÃI',
        isSiblingVessel: isSibling,
        isOtherReserved: isRes && !isSibling,
        isBackendOccupied: !isSibling && !isRes,
        vesselName: item.vesselName || booking?.vesselName || '',
        grossWeightKg: grossKg,
      })
    }

    // 1. Các container cùng tàu/cùng chuyến đang duyệt (hiển thị màu riêng để nhận biết)
    (siblingContainers || []).forEach(c => addContRecord(c, 'sibling'))

    // 2. Dữ liệu ô bãi hợp nhất (Backend Inventory + Đặt chỗ thực tế) - ĐỒNG BỘ 100% VỚI /yard
    const sourceSlots = liveSlots
      ? liveSlots.filter((s) => String(s.block || '').toUpperCase() === curBlock)
      : (block?.slots || [])

    const merged = getMergedYardSlotsForBlock(curBlock, { slots: sourceSlots }, storeReservations, new Map())
    merged.forEach(m => addContRecord(m, m.status === 'reserved' ? 'store' : 'backend'))

    return result
  }, [isOpen, currentBlockCode, currentContId, currentBookId, block?.slots, liveSlots, storeReservations, siblingContainers, manualOverrides])

  // Khi mở Modal: tự động lấy vị trí hiện tại đã lưu của container này để hiển thị chuẩn xác (chỉ khởi tạo khi mở hoặc đổi block, không reset khi re-render)
  useEffect(() => {
    if (isOpen) {
      const isNewOpen = !prevOpenRef.current || prevBlockCodeRef.current !== currentBlockCode
      if (isNewOpen) {
        prevOpenRef.current = true
        prevBlockCodeRef.current = currentBlockCode
        setWarningMessage('')
        const allRes = yardReservationStore.getReservations()
        
        const storeRes = allRes.find((r) => {
          const rCont = (r.containerId || r.containerNo || r.booking?.containerId || '').trim().toUpperCase()
          const rBook = (r.bookingCode || r.booking?.id || '').trim().toUpperCase()
          return (currentContId && rCont === currentContId) || (currentBookId && rBook === currentBookId)
        })
        const existingRes = selectionOnly ? null : (
          storeRes ||
          currentReservation ||
          booking?.autoYardSlot ||
          booking?.reservedSlot ||
          booking?.slotInfo)

        setExistingReservation(existingRes || null)

        const initialSize = !selectionOnly && existingRes?.size ? Number(existingRes.size) : (isDefault40 ? 40 : 20)
        setSize(initialSize)

        const isReservedInThisBlock = Boolean(
          existingRes &&
          existingRes.bay &&
          existingRes.row &&
          String(existingRes.blockCode || existingRes.block || '').trim().toUpperCase() === String(currentBlockCode).trim().toUpperCase()
        )

        if (isReservedInThisBlock) {
          // Container ĐÃ nằm tại chính Block này -> Highlight đúng vị trí đang nằm
          const bayNum = Number(existingRes.bay)
          const coveredMods = getModulesForBay(bayNum, initialSize)
          const modIdx = Math.max(0, Math.min(coveredMods[0], bayModules - (initialSize === 40 ? 2 : 1)))
          const resTier = Number(existingRes.tier) || 1
          setCurrentTier(resTier)

          setSelection({
            module: modIdx,
            row: Number(existingRes.row) || maxRows,
            tier: resTier,
          })
        } else {
          // Chỉ khởi tạo rỗng khi vừa mở modal
          setSelection(null)
          setCurrentTier(1)
        }
      }
    } else {
      prevOpenRef.current = false
    }
  }, [isOpen, currentBlockCode, currentContId, currentBookId, isDefault40, bayModules, currentReservation, maxRows, selectionOnly])

  // Tọa độ gốc nơi container đang thực sự nằm trong Block này (nếu có)
  const originCellInThisBlock = useMemo(() => {
    if (!existingReservation) return null
    const resBlock = String(existingReservation.blockCode || existingReservation.block || '').trim().toUpperCase()
    if (resBlock !== String(currentBlockCode).trim().toUpperCase()) return null
    const resSize = Number(existingReservation.size) || (isDefault40 ? 40 : 20)
    const bayNum = Number(existingReservation.bay) || (resSize === 40 ? 2 : 1)
    const coveredMods = getModulesForBay(bayNum, resSize)
    const modIdx = Math.max(0, Math.min(coveredMods[0], bayModules - (resSize === 40 ? 2 : 1)))
    return {
      module: modIdx,
      row: Number(existingReservation.row) || 1,
      tier: Number(existingReservation.tier) || 1,
      size: resSize,
      bay: bayNum,
      coveredModules: coveredMods,
    }
  }, [existingReservation, currentBlockCode, isDefault40, bayModules])

  // Handle switching container size (20ft vs 40ft)
  const handleChooseSize = (newSize) => {
    setSize(newSize)
    setWarningMessage('')
    if (selection) {
      setSelection((curr) => ({
        ...curr,
        module: Math.min(curr.module, Math.max(0, bayModules - (newSize === 40 ? 2 : 1))),
      }))
    }
  }

  // Helper tìm container đang nằm tại toạ độ moduleIndex, row, tier
  const findExistingContainerAt = (modIdx, rowNum, tierNum) => {
    return existingYardContainers.find((item) => {
      if (Number(item.row) !== Number(rowNum) || Number(item.tier) !== Number(tierNum)) return false
      const itemSize = Number(item.size || item.containerLengthFt || (item.moduleSpan === 2 ? 40 : 20))
      const coveredMods = item.coveredModules || getModulesForBay(item.bay, itemSize)
      return coveredMods.includes(modIdx)
    })
  }

  // Calculate coordinates & codes cho vị trí đang chọn
  const primaryBay = selection ? (size === 40 ? selection.module * 2 + 2 : selection.module * 2 + 1) : null
  const coveredBays = selection
    ? (size === 40 
        ? [selection.module * 2 + 1, selection.module * 2 + 3]
        : [selection.module * 2 + 1])
    : []

  const posCode = selection ? `${currentBlockCode}.${padPosition(primaryBay)}.${padPosition(selection.row)}.${currentTier}` : ''
  const posId = selection ? `${currentBlockCode}-${padPosition(primaryBay)}-R${padPosition(selection.row)}-T${currentTier}` : ''
  const configuredDestination = selectionOnly && selection
    ? relocationSlotAtModule(configuredSlots, currentBlockCode, selection.module, selection.row, currentTier, size) : null
  const unconfiguredDestination = selectionOnly && (!configuredDestination ||
    Number(configuredDestination.bay) !== primaryBay || configuredDestination.status !== 'empty')

  // Kiểm tra xem vị trí đang chọn có bị va chạm với container nào không
  const conflictContainer = useMemo(() => {
    if (!selection) return null
    for (const mod of (size === 40 ? [selection.module, selection.module + 1] : [selection.module])) {
      const busy = findExistingContainerAt(mod, selection.row, currentTier)
      if (busy) return busy
    }
    return null
  }, [selection, size, currentTier, existingYardContainers])

  if (!isOpen || !block) return null

  // Xử lý khi click vào ô trên mặt bằng
  const handleCellClick = (moduleIndex, row) => {
    setWarningMessage('')
    if (selectionOnly) {
      const configured = relocationSlotAtModule(configuredSlots, currentBlockCode, moduleIndex, row, currentTier, size)
      if (!configured || configured.status !== 'empty') {
        setWarningMessage('Ô này chưa được cấu hình cho đúng cỡ container hoặc hiện không còn trống. Vui lòng chọn ô khác.')
        return
      }
      moduleIndex = Math.floor((Number(configured.bay) - 1) / 2)
    }

    // 1. Kiểm tra xem ô được click có chứa container đang lưu/giữ chỗ khác không
    const clickedBusy = findExistingContainerAt(moduleIndex, row, currentTier)
    if (clickedBusy) {
      setWarningMessage(`⚠️ Ô này đã có container ${clickedBusy.containerNumber} (${clickedBusy.status === 'reserved' ? 'Đã giữ chỗ' : 'Đang lưu bãi'}). Không thể xếp đè!`)
      return
    }

    // 2. Nếu là container 40ft (chiếm 2 ô)
    if (size === 40) {
      // Nếu click vào ô cuối cùng của bãi thì dịch lùi lại 1 ô
      const adjustedModule = moduleIndex >= bayModules - 1 ? bayModules - 2 : moduleIndex
      
      // Kiểm tra cả 2 ô liền kề
      const busy1 = findExistingContainerAt(adjustedModule, row, currentTier)
      const busy2 = findExistingContainerAt(adjustedModule + 1, row, currentTier)

      if (busy1 || busy2) {
        const busyCont = busy1 || busy2
        setWarningMessage(`⚠️ Vị trí 40ft (Bay ${padPosition(adjustedModule * 2 + 1)} + Bay ${padPosition(adjustedModule * 2 + 3)}) bị vướng container ${busyCont.containerNumber}. Vui lòng chọn vị trí trống khác!`)
        return
      }

      // 3. KIỂM TRA QUY TẮC ĐỠ TẦNG & GÓC CHỊU LỰC CHO CONTAINER 40FT:
      if (currentTier > 1) {
        const lowerCont1 = findExistingContainerAt(adjustedModule, row, currentTier - 1)
        const lowerCont2 = findExistingContainerAt(adjustedModule + 1, row, currentTier - 1)

        // Không có container nào ở tầng dưới -> Lơ lửng
        if (!lowerCont1 && !lowerCont2) {
          setWarningMessage(`❌ Không thể chọn vị trí này: Tầng dưới (Tier ${currentTier - 1}) đang trống! Container không thể lơ lửng trên không, bắt buộc phải xếp từ nền bãi (Tier 1) lên.`)
          return
        }

        // Chỉ có 1 container 20ft ở dưới, ô kia trống -> Thiếu gù chịu lực
        if ((lowerCont1 && !lowerCont2) || (!lowerCont1 && lowerCont2)) {
          const presentCont = lowerCont1 || lowerCont2
          setWarningMessage(`❌ Vi phạm góc chịu lực: Không thể đặt container 40ft lên trên chỉ 1 container 20ft (${presentCont.containerNumber || '20ft'}). 4 trụ góc của cont 40ft sẽ bị hẫng lơ lửng gây sập đổ! Tầng dưới bắt buộc phải là container 40ft hoặc đủ 2 container 20ft đỡ 4 góc.`)
          return
        }

        // Quy tắc an toàn trọng tải: Con nhẹ nằm trên, con nặng nằm dưới
        const curWeight = Number(booking?.grossWeightKg || booking?.weight || booking?.vgmWeight || 0)
        if (curWeight > 0) {
          const w1 = Number(lowerCont1?.grossWeightKg || lowerCont1?.weight || lowerCont1?.vgmWeight || 0)
          const w2 = Number(lowerCont2?.grossWeightKg || lowerCont2?.weight || lowerCont2?.vgmWeight || 0)
          if (w1 > 0 && curWeight > w1) {
            setWarningMessage(`❌ Vi phạm quy tắc an toàn trọng tải (Nặng nằm dưới, nhẹ nằm trên): Container đang chọn (${curWeight.toLocaleString('vi-VN')} kg) nặng hơn container đỡ bên dưới (${w1.toLocaleString('vi-VN')} kg). Quy tắc an toàn Cảng Tiên Sa yêu cầu container nặng phải xếp ở tầng dưới và container nhẹ nằm trên để chống sập đổ!`)
            return
          }
          if (w2 > 0 && curWeight > w2) {
            setWarningMessage(`❌ Vi phạm quy tắc an toàn trọng tải (Nặng nằm dưới, nhẹ nằm trên): Container đang chọn (${curWeight.toLocaleString('vi-VN')} kg) nặng hơn container đỡ bên dưới (${w2.toLocaleString('vi-VN')} kg). Quy tắc an toàn Cảng Tiên Sa yêu cầu container nặng phải xếp ở tầng dưới và container nhẹ nằm trên để chống sập đổ!`)
            return
          }
        }
      }

      setSelection({
        module: adjustedModule,
        row,
        tier: currentTier,
      })
    } else {
      // Container 20ft
      // 3. KIỂM TRA QUY TẮC ĐỠ TẦNG CHO CONTAINER 20FT:
      if (currentTier > 1) {
        const lowerCont = findExistingContainerAt(moduleIndex, row, currentTier - 1)
        if (!lowerCont) {
          setWarningMessage(`❌ Không thể chọn vị trí này: Tầng dưới (Tier ${currentTier - 1}) đang trống! Container bắt buộc phải có container đỡ bên dưới hoặc xếp từ Tier 1.`)
          return
        }

        // Không cho phép xếp 20ft lên nóc cont 40ft
        const isLower40 = lowerCont.moduleSpan === 2 || Number(lowerCont.containerLengthFt) === 40 || Number(lowerCont.size) === 40
        if (isLower40) {
          setWarningMessage(`❌ Vi phạm kỹ thuật chất xếp bãi: Không được xếp container 20ft lên trên container 40ft (${lowerCont.containerNumber || '40ft'}), vì gù chịu lực giữa của cont 20ft sẽ ấn vào giữa nóc cont 40ft gây bẹp thủng nóc!`)
          return
        }

        // Quy tắc an toàn trọng tải: Con nhẹ nằm trên, con nặng nằm dưới
        const curWeight = Number(booking?.grossWeightKg || booking?.weight || booking?.vgmWeight || 0)
        const lowerW = Number(lowerCont?.grossWeightKg || lowerCont?.weight || lowerCont?.vgmWeight || 0)
        if (curWeight > 0 && lowerW > 0 && curWeight > lowerW) {
          setWarningMessage(`❌ Vi phạm quy tắc an toàn trọng tải (Nặng nằm dưới, nhẹ nằm trên): Container đang chọn (${curWeight.toLocaleString('vi-VN')} kg) nặng hơn container đỡ bên dưới (${lowerW.toLocaleString('vi-VN')} kg). Quy tắc an toàn Cảng Tiên Sa yêu cầu container nặng phải xếp ở tầng dưới và container nhẹ nằm trên để chống sập đổ!`)
          return
        }
      }

      setSelection({
        module: moduleIndex,
        row,
        tier: currentTier,
      })
    }
  }

  const handleConfirmReservation = () => {
    if (!selection || conflictContainer || unconfiguredDestination || yardStatus !== 'ready') return

    const wrongZone = zoneViolation(booking, currentBlockCode)
    if (wrongZone) {
      setWarningMessage(`❌ ${wrongZone}`)
      return
    }

    // Kiểm tra an toàn xếp tầng lần cuối trước khi xác nhận
    if (currentTier > 1) {
      const curW = Number(booking?.grossWeightKg || booking?.weight || booking?.vgmWeight || 0)
      if (size === 40) {
        const lower1 = findExistingContainerAt(selection.module, selection.row, currentTier - 1)
        const lower2 = findExistingContainerAt(selection.module + 1, selection.row, currentTier - 1)
        if (!lower1 && !lower2) {
          setWarningMessage(`❌ Không thể xác nhận: Tầng dưới (Tier ${currentTier - 1}) đang trống!`)
          return
        }
        if ((lower1 && !lower2) || (!lower1 && lower2)) {
          setWarningMessage(`❌ Vi phạm góc chịu lực: Không thể đặt container 40ft lên trên chỉ 1 container 20ft!`)
          return
        }
        if (curW > 0) {
          const w1 = Number(lower1?.grossWeightKg || lower1?.weight || lower1?.vgmWeight || 0)
          const w2 = Number(lower2?.grossWeightKg || lower2?.weight || lower2?.vgmWeight || 0)
          if (w1 > 0 && curW > w1) {
            setWarningMessage(`❌ Vi phạm an toàn trọng tải: Container (${curW.toLocaleString('vi-VN')} kg) nặng hơn container tầng dưới (${w1.toLocaleString('vi-VN')} kg). Phải xếp container nhẹ nằm trên, container nặng nằm dưới!`)
            return
          }
          if (w2 > 0 && curW > w2) {
            setWarningMessage(`❌ Vi phạm an toàn trọng tải: Container (${curW.toLocaleString('vi-VN')} kg) nặng hơn container tầng dưới (${w2.toLocaleString('vi-VN')} kg). Phải xếp container nhẹ nằm trên, container nặng nằm dưới!`)
            return
          }
        }
      } else {
        const lower = findExistingContainerAt(selection.module, selection.row, currentTier - 1)
        if (!lower) {
          setWarningMessage(`❌ Không thể xác nhận: Tầng dưới (Tier ${currentTier - 1}) đang trống!`)
          return
        }
        const isLower40 = lower.moduleSpan === 2 || Number(lower.containerLengthFt) === 40 || Number(lower.size) === 40
        if (isLower40) {
          setWarningMessage(`❌ Không được xếp container 20ft lên trên container 40ft!`)
          return
        }
        if (curW > 0) {
          const lowerW = Number(lower?.grossWeightKg || lower?.weight || lower?.vgmWeight || 0)
          if (lowerW > 0 && curW > lowerW) {
            setWarningMessage(`❌ Vi phạm an toàn trọng tải: Container (${curW.toLocaleString('vi-VN')} kg) nặng hơn container tầng dưới (${lowerW.toLocaleString('vi-VN')} kg). Phải xếp container nhẹ nằm trên, container nặng nằm dưới!`)
            return
          }
        }
      }
    }

    const reservation = {
      posId,
      posCode,
      slotId: posId,
      blockCode: currentBlockCode,
      bay: padPosition(primaryBay),
      bayDisplay: size === 40 ? `Bay ${padPosition(primaryBay)} (${coveredBays.map(padPosition).join(' + ')})` : `Bay ${padPosition(primaryBay)}`,
      coveredBays: coveredBays.map(padPosition),
      tier: String(currentTier).padStart(2, '0'),
      row: padPosition(selection.row),
      size,
      containerNo: booking?.containerId,
      containerId: booking?.containerId,
    };

    // Relocation chooses a destination; only task completion changes yard data.
    if (selectionOnly) {
      onConfirm?.(reservation);
      onClose?.();
      return;
    }

    setSuccessNotice(`✅ Đã chọn vị trí: Block ${currentBlockCode} · Bay ${padPosition(primaryBay)} (Hàng ${selection.row} · Tầng ${currentTier}) cho container ${booking?.containerId || ''}!`)

    // Giải phóng vị trí bãi cũ khi đổi sang ô mới để không lưu cả 2 vị trí
    const oldRes = currentReservation || existingReservation
    if (oldRes && (
      (oldRes.blockCode && oldRes.blockCode !== currentBlockCode) ||
      (oldRes.block && oldRes.block !== currentBlockCode) ||
      Number(oldRes.bay) !== Number(primaryBay) ||
      Number(oldRes.row) !== Number(selection.row) ||
      Number(oldRes.tier) !== Number(currentTier)
    )) {
      yardReservationStore.freeSlot({
        blockCode: oldRes.blockCode || oldRes.block,
        block: oldRes.blockCode || oldRes.block,
        bay: Number(oldRes.bay),
        row: Number(oldRes.row),
        tier: Number(oldRes.tier),
        containerNo: booking?.containerId || oldRes.containerNo,
        containerId: booking?.containerId || oldRes.containerId,
      })
    }

    onConfirm?.(reservation);
    // Sync with transport system - BẮT BUỘC giữ xe & tài xế khi đổi bãi (bỏ qua nếu caller tự gọi syncYardSlotAcrossAll)
    if (!skipAutoSync) {
      const rawManifestId = booking?.manifestId || booking?.sourceManifestId || null
      const safeManifestId = rawManifestId && rawManifestId !== 'ALL' ? rawManifestId : null
      manifestPortSyncService.syncYardSlotAcrossAll({
        containerNumber: reservation.containerNo || '',
        bookingCode: booking?.id || booking?.bookingCode || null,
        manifestId: safeManifestId,
        newSlotCoordinate: posCode,
        reason: 'Điều độ viên đổi vị trí bãi',
        status: 'reserved',
        vehiclePlate: booking?.licensePlate || booking?.vehiclePlate || oldRes?.vehiclePlate || null,
        driverName: booking?.driverName || oldRes?.driverName || null,
        company: booking?.company || oldRes?.company || null,
        vesselName: booking?.vesselName || '',
        voyageNumber: booking?.voyageNumber || ''
      }).catch(err => console.warn('Sync error', err));
    }

    setTimeout(() => {
      onClose?.();
    }, 300);
  }

  const isReservedInOtherBlock = existingReservation && 
    (existingReservation.blockCode !== currentBlockCode && existingReservation.block !== currentBlockCode)

  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center p-2 sm:p-3 bg-carbon/80 backdrop-blur-sm animate-in zoom-in-95 duration-150 font-sans"
      role="dialog"
      aria-modal="true"
    >
      <div className="bg-white w-[97vw] max-w-[1460px] rounded-3xl p-4 sm:p-5 space-y-2.5 shadow-2xl flex flex-col border border-chalk">
        
        {/* Header */}
        <div className="flex flex-wrap justify-between items-center border-b border-chalk pb-2.5 gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-orange-50 border border-orange-200/80 flex items-center justify-center text-orange-600 shrink-0">
              <span className="material-symbols-outlined text-2xl">grid_view</span>
            </div>
            <div>
              <span className="text-[10px] font-extrabold text-orange-600 uppercase font-mono tracking-wider block">
                SƠ ĐỒ BÃI TIÊN SA · CHỌN VỊ TRÍ BAY &amp; SLOT 2D
              </span>
              <div className="flex items-center gap-2">
                <h3 className="font-heading text-base sm:text-lg font-black text-slate-900 leading-tight">
                  BLOCK {currentBlockCode}
                </h3>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-3">
            {/* Bộ Chọn Block (Đổi Khu Bãi Cảng Tiên Sa) */}
            <div className="flex items-center gap-2 bg-slate-50 border border-slate-200/90 px-3 py-1.5 rounded-xl shadow-2xs">
              <span className="material-symbols-outlined text-sm text-orange-600">location_on</span>
              <span className="text-xs font-bold text-slate-700">Khu Bãi:</span>
              <Select
                value={currentBlockCode}
                onChange={(e) => {
                  const targetCode = e.target.value
                  const found = availableBlocks.find(b => b.blockCode === targetCode)
                  if (found) {
                    setActiveBlock(found)
                    setSelection(null)
                    setWarningMessage('')
                  }
                }}
                className="bg-white text-xs font-black font-mono text-orange-700 border border-orange-200 rounded-lg px-2.5 py-1 focus:outline-none focus:ring-2 focus:ring-orange-500 cursor-pointer shadow-xs"
              >
                {zoneBlocks.map(b => (
                  <option key={b.blockCode} value={b.blockCode}>
                    Block {b.blockCode} {b.zone ? `· Khu ${b.zone}` : ''}
                  </option>
                ))}
              </Select>
            </div>

            <button
              type="button"
              onClick={onClose}
              className="w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 flex items-center justify-center text-slate-600 transition cursor-pointer"
            >
              <span className="material-symbols-outlined text-base">close</span>
            </button>
          </div>
        </div>

        {/* Chờ tải xong dữ liệu bãi thực tế rồi mới hiển thị khu vực đặt chỗ */}
        {yardStatus === 'loading' && (
          <div className="py-16 px-6 rounded-2xl border border-slate-200 bg-slate-50/70 flex flex-col items-center justify-center gap-3 text-center">
            <span className="material-symbols-outlined text-3xl text-orange-500 animate-spin">progress_activity</span>
            <div className="text-sm font-bold text-slate-800">Đang tải dữ liệu tồn kho mặt bằng bãi Block {currentBlockCode}...</div>
            <div className="text-xs text-slate-500">Hệ thống đang đồng bộ vị trí các container hiện có để tránh xếp trùng ô.</div>
          </div>
        )}

        {yardStatus === 'error' && (
          <div className="py-14 px-6 rounded-2xl border border-rose-200 bg-rose-50/60 flex flex-col items-center justify-center gap-3 text-center">
            <span className="material-symbols-outlined text-3xl text-rose-500">cloud_off</span>
            <div className="text-sm font-bold text-rose-900">Chưa tải được dữ liệu mặt bằng bãi</div>
            <div className="text-xs text-rose-700 max-w-md">{yardLoadError}</div>
            <button
              type="button"
              onClick={() => setReloadNonce((n) => n + 1)}
              className="mt-1 px-4 py-2 rounded-xl bg-orange-500 hover:bg-orange-600 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer shadow-xs transition"
            >
              <span className="material-symbols-outlined text-sm">refresh</span>
              <span>Thử tải lại bãi</span>
            </button>
          </div>
        )}

        {yardStatus === 'ready' && (
          <>
        {/* Thông báo thành công khi xác nhận vị trí */}
        {successNotice && (
          <div className="flex items-center gap-2.5 p-3 rounded-2xl bg-emerald-50 border-2 border-emerald-500 text-emerald-950 text-xs shadow-md animate-in fade-in duration-200">
            <span className="material-symbols-outlined text-emerald-600 text-xl flex-shrink-0">check_circle</span>
            <span className="font-extrabold flex-1 text-emerald-900">{successNotice}</span>
          </div>
        )}

        {/* Thông báo va chạm hoặc vị trí Block khác */}
        {warningMessage && (
          <div className="flex items-center gap-2.5 p-2.5 rounded-2xl bg-red-50 border border-red-300 text-red-900 text-xs shadow-xs animate-in fade-in duration-200">
            <span className="material-symbols-outlined text-red-600 text-lg flex-shrink-0">warning</span>
            <span className="font-bold flex-1">{warningMessage}</span>
            <button
              type="button"
              onClick={() => setWarningMessage('')}
              className="text-red-700 hover:text-red-900 font-bold text-xs"
            >
              ✕
            </button>
          </div>
        )}

        {/* Toolbar: Booking Container & Chọn Tầng Tier */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-2 rounded-2xl bg-slate-50 border border-slate-200">
          {/* Booking Container info */}
          <div className="flex items-center gap-2.5">
            <div className="text-xs">
              <span className="text-slate-500 block text-[10px] uppercase font-bold tracking-wider">Booking Container:</span>
              <span className="font-mono font-black text-slate-900 text-sm">
                {booking?.containerId || 'EMCU9284712'}
              </span>
            </div>
            <span className="px-2 py-0.5 rounded-md bg-orange-50 border border-orange-200 text-[11px] font-black text-orange-700 font-mono">
              {booking?.containerType || `${size}RF`}
            </span>
          </div>

          {/* Chọn Tầng (Tier) Selector */}
          <div className="flex items-center gap-2">
            <span className="text-xs font-bold text-slate-600">Chọn Tầng (Tier):</span>
            <div className="inline-flex rounded-xl bg-slate-100 p-1 border border-slate-200 text-xs font-bold shadow-2xs gap-1">
              {[...Array(maxTiers)].map((_, i) => i + 1).map((tierNum) => (
                <button
                  key={`tier-${tierNum}`}
                  type="button"
                  onClick={() => {
                    setWarningMessage('')
                    setCurrentTier(tierNum)
                    if (selection && tierNum > 1) {
                      // Kiểm tra xem vị trí đang chọn có đủ điều kiện đỡ tầng ở tầng mới không
                      let isValidAtNewTier = true
                      if (size === 40) {
                        const lower1 = findExistingContainerAt(selection.module, selection.row, tierNum - 1)
                        const lower2 = findExistingContainerAt(selection.module + 1, selection.row, tierNum - 1)
                        if (!lower1 && !lower2) {
                          isValidAtNewTier = false
                        } else if ((lower1 && !lower2) || (!lower1 && lower2)) {
                          isValidAtNewTier = false
                        }
                      } else {
                        const lower = findExistingContainerAt(selection.module, selection.row, tierNum - 1)
                        if (!lower) {
                          isValidAtNewTier = false
                        } else {
                          const isLower40 = lower.moduleSpan === 2 || Number(lower.containerLengthFt) === 40 || Number(lower.size) === 40
                          if (isLower40) isValidAtNewTier = false
                        }
                      }

                      if (isValidAtNewTier) {
                        setSelection((curr) => ({ ...curr, tier: tierNum }))
                      } else {
                        // Không chặn người dùng chuyển tầng; chỉ bỏ chọn vị trí cũ và thông báo hướng dẫn
                        setSelection(null)
                        setWarningMessage(`ℹ️ Đã chuyển sang Tầng T${tierNum}. Vui lòng chọn vị trí có container đỡ ở Tầng T${tierNum - 1} bên dưới để xếp chồng.`)
                      }
                    } else if (selection) {
                      setSelection((curr) => ({ ...curr, tier: tierNum }))
                    }
                  }}
                  className={`px-3 py-1 rounded-lg transition text-xs font-mono font-black cursor-pointer ${
                    currentTier === tierNum
                      ? 'bg-orange-500 text-white shadow-xs'
                      : 'bg-white text-slate-600 hover:text-slate-900 border border-slate-200/80'
                  }`}
                  title={`Tầng ${tierNum} ${tierNum === 1 ? '(Nền bãi)' : ''}`}
                >
                  T{tierNum}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Thông số Block & Chú thích trực quan */}
        <div className="flex flex-wrap items-center justify-between text-xs text-slate-600 border-b border-slate-100 pb-2 px-1">
          <div className="flex flex-wrap items-center gap-3">
            <span><strong className="text-slate-900 font-mono font-bold">{bayModules}</strong> mô-đun dọc Bay</span>
            <span><strong className="text-slate-900 font-mono font-bold">{maxRows}</strong> row</span>
            <span><strong className="text-slate-900 font-mono font-bold">{maxTiers}</strong> tier tối đa</span>
            <span className="px-2.5 py-0.5 rounded-lg bg-orange-50 border border-orange-200 text-orange-700 font-bold text-[11px]">
              Đang chiếm tại Block {currentBlockCode}:{' '}
              <strong className="font-mono font-black">
                {existingYardContainers.length + (originCellInThisBlock || selection ? 1 : 0)} vị trí
              </strong>{' '}
              ({existingYardContainers.length + (originCellInThisBlock || selection ? 1 : 0)} Cont)
            </span>
          </div>

          {/* Legend chuẩn CAD đồng nhất 100% với Sơ đồ bãi /yard */}
          <div className="flex flex-wrap items-center gap-3 text-[11px]">
            <div className="flex items-center gap-1.5">
              <span className="w-4 h-3 rounded bg-emerald-500"></span>
              <span className="font-medium text-slate-700">Vị trí Cont đang nằm</span>
            </div>
            <div className="flex items-center gap-1.5">
              <span className="w-4 h-3 rounded bg-orange-500"></span>
              <span className="font-medium text-slate-700">Vị trí mới chọn</span>
            </div>
            <div className="flex items-center gap-1.5">
              <span className="w-4 h-3 rounded bg-[#fef08a] border border-[#d97706]"></span>
              <span className="font-bold text-amber-900">Cont cùng tàu (ĐT)</span>
            </div>
            <div className="flex items-center gap-1.5">
              <span className="w-4 h-3 rounded bg-[#fef3c7] border border-[#f59e0b]"></span>
              <span className="font-medium text-amber-900">Đã giữ vị trí (CONT)</span>
            </div>
            <div className="flex items-center gap-1.5">
              <span className="w-4 h-3 rounded bg-[#d9dde2] border border-[#84919c]"></span>
              <span className="font-medium text-slate-700">Đang lưu bãi</span>
            </div>
            <div className="flex items-center gap-1.5">
              <span className="w-4 h-3 rounded bg-[#f8fafc] border border-dashed border-slate-300"></span>
              <span className="text-slate-500">Ô trống</span>
            </div>
          </div>
        </div>

        {/* SƠ ĐỒ MẶT BẰNG BAY × ROW TRỰC QUAN */}
        <div className="flex flex-col space-y-1.5">
          {/* Grid Viewport */}
          <div className="w-full border border-slate-200 rounded-2xl bg-white p-3 shadow-2xs">
            <div
              className="grid gap-1 w-full select-none"
              style={{
                gridTemplateColumns: `58px repeat(${bayModules}, minmax(0, 1fr))`,
              }}
            >
              {/* Header row: Bay numbers */}
              <div className="text-[10px] font-mono font-bold text-slate-500 flex items-center justify-center border-b border-slate-100 pb-1">
                ROW/BAY
              </div>
              {Array.from({ length: bayModules }, (_, i) => {
                const bayNum = i * 2 + 1
                const isBayCovered = coveredBays.includes(bayNum)
                return (
                  <div
                    key={`bay-head-${i}`}
                    className={`text-[10px] font-mono text-center pb-1 border-b transition ${
                      isBayCovered
                        ? 'font-black text-orange-600 border-orange-500 scale-105'
                        : 'font-semibold text-slate-400 border-slate-100'
                    }`}
                  >
                    {padPosition(bayNum)}
                  </div>
                )
              })}

              {/* Data rows */}
              {Array.from({ length: maxRows }, (_, i) => maxRows - i).map((row) => {
                let skipUntil = -1

                return (
                  <div key={`row-group-${row}`} className="contents">
                    {/* Row label on the left */}
                    <div className="text-[11px] font-mono font-bold text-slate-600 flex items-center justify-start pr-1 h-9">
                      Row {padPosition(row)}
                    </div>

                    {/* Modules in this row */}
                    {Array.from({ length: bayModules }, (_, moduleIdx) => {
                      if (moduleIdx <= skipUntil) {
                        return null
                      }

                      // 1. Kiểm tra nếu là VỊ TRÍ ĐANG ĐƯỢC CHỌN
                      const isSelected = Boolean(selection && (selection.tier === currentTier || !selection.tier) && row === selection.row && moduleIdx === selection.module)
                      const isOriginCell = Boolean(
                        originCellInThisBlock &&
                        originCellInThisBlock.tier === currentTier &&
                        row === originCellInThisBlock.row &&
                        (originCellInThisBlock.coveredModules ? originCellInThisBlock.coveredModules.includes(moduleIdx) : moduleIdx === originCellInThisBlock.module)
                      )

                      if (isSelected) {
                        const span = size === 40 ? 2 : 1
                        if (span > 1) {
                          skipUntil = moduleIdx + span - 1
                        }

                        return (
                          <button
                            key={`cell-${moduleIdx}-${row}`}
                            type="button"
                            style={span > 1 ? { gridColumn: `span ${span}` } : {}}
                            onClick={() => handleCellClick(moduleIdx, row)}
                            className={`h-9 border-2 rounded-xl z-20 shadow-xs px-1 flex flex-col items-center justify-center cursor-pointer transition ${
                              isOriginCell
                                ? 'border-emerald-600 bg-emerald-600 text-white ring-2 ring-emerald-500/30'
                                : 'border-orange-500 bg-orange-50 text-orange-700 ring-2 ring-orange-500/25'
                            }`}
                            title={`Container ${booking?.containerId || '40FT'}: Bay ${padPosition(primaryBay)} · Row ${padPosition(row)} · Tầng T${currentTier}`}
                          >
                            <span className="text-[10px] font-black tracking-tight truncate w-full text-center font-mono leading-none">
                              📦 {booking?.containerId || 'CONT-CHỌN'}
                            </span>
                            <span className={`text-[7.5px] font-black uppercase tracking-tighter leading-none mt-0.5 ${
                              isOriginCell ? 'text-emerald-100' : 'text-orange-600'
                            }`}>
                              {isOriginCell ? '📍 ĐANG NẰM' : '➔ VỊ TRÍ MỚI'}
                            </span>
                          </button>
                        )
                      }

                      // 1.5 Vị trí cũ
                      if (isOriginCell) {
                        const span = originCellInThisBlock.size === 40 ? 2 : 1
                        if (span > 1) {
                          skipUntil = moduleIdx + span - 1
                        }

                        return (
                          <button
                            key={`cell-origin-${moduleIdx}-${row}`}
                            type="button"
                            style={span > 1 ? { gridColumn: `span ${span}` } : {}}
                            onClick={() => handleCellClick(moduleIdx, row)}
                            className="h-9 border-2 border-dashed border-emerald-500 bg-emerald-50 text-emerald-900 rounded-xl z-15 px-1 flex flex-col items-center justify-center cursor-pointer hover:bg-emerald-100 transition"
                            title={`Vị trí hiện tại của ${booking?.containerId}`}
                          >
                            <span className="text-[10px] font-black tracking-tight truncate w-full text-center font-mono leading-none">
                              📍 {booking?.containerId}
                            </span>
                          </button>
                        )
                      }

                      // 2. Container khác (hoặc cont cùng tàu, cont lưu bãi)
                      const existingCont = findExistingContainerAt(moduleIdx, row, currentTier)
                      if (existingCont) {
                        const is40Cont = existingCont.moduleSpan === 2 || Number(existingCont.containerLengthFt) === 40
                        const span = is40Cont ? 2 : 1
                        if (span > 1) {
                          skipUntil = moduleIdx + span - 1
                        }

                        const contStatus = (existingCont.status || '').toLowerCase()
                        const isRes = contStatus === 'reserved'
                        const isSibling = Boolean(existingCont.isSiblingVessel)
                        const isOccupiedInYard = !isRes && !isSibling

                        const contDisplay = existingCont.containerNumber || 'CONT'
                        const shortCont = contDisplay.length > 7 ? contDisplay.slice(-6) : contDisplay

                        return (
                          <button
                            key={`cell-${moduleIdx}-${row}`}
                            type="button"
                            style={span > 1 ? { gridColumn: `span ${span}` } : {}}
                            onClick={() => {
                              if (isSibling) {
                                setWarningMessage(`⚠️ Vị trí này đã được phân bổ cho container CÙNG TÀU ${existingCont.containerNumber} (${is40Cont ? '40ft' : '20ft'} - Bay ${padPosition(existingCont.bay)} · Row ${padPosition(row)} · Tier ${currentTier}). Vui lòng né ô này và chọn ô trống khác!`)
                              } else if (isRes) {
                                setWarningMessage(`⚠️ Vị trí đã có container ${existingCont.containerNumber} (Đã giữ chỗ trước). Không thể xếp đè!`)
                              } else {
                                setWarningMessage(`⚠️ Vị trí đang có container ${existingCont.containerNumber} (Đang lưu bãi thực tế). Không thể xếp đè!`)
                              }
                            }}
                            className={`h-9 border rounded-lg z-10 px-1 py-0.5 flex flex-col items-center justify-center cursor-not-allowed transition ${
                              isSibling
                                ? 'bg-[#fef08a] border-[#d97706] text-[#78350f] shadow-xs'
                                : isRes
                                  ? 'bg-[#fef3c7] border-[#f59e0b] text-[#92400e] shadow-xs'
                                  : 'bg-[#d9dde2] border-[#84919c] text-[#334155]'
                            }`}
                            title={
                              isSibling
                                ? `🚢 CÙNG TÀU (ĐT): Cont ${existingCont.containerNumber} (${is40Cont ? '40ft' : '20ft'} - Bay ${padPosition(existingCont.bay)})`
                                : `ĐÃ BẬN: Cont ${existingCont.containerNumber} (${isRes ? 'Đã giữ chỗ' : 'Đang lưu bãi thực tế'})`
                            }
                          >
                            <span className="text-[10px] font-mono font-bold tracking-tight truncate w-full text-center leading-tight">
                              {isSibling ? 'ĐT' : 'CONT'}
                            </span>
                            {shortCont && shortCont !== 'CONT' && shortCont !== 'CONT BÃI' && !shortCont.startsWith('SLOT-') && (
                              <span className="text-[8px] font-mono font-medium truncate opacity-75 leading-none mt-0.5">
                                {shortCont}
                              </span>
                            )}
                          </button>
                        )
                      }

                      // 3. Ô TRỐNG
                      if (selectionOnly) {
                        const configured = relocationSlotAtModule(configuredSlots, currentBlockCode, moduleIdx, row, currentTier, size)
                        if (!configured || configured.status !== 'empty') return <button
                          key={`cell-${moduleIdx}-${row}`} type="button" disabled
                          title="Ô chưa được cấu hình cho cỡ container này hoặc không còn trống"
                          className="h-9 border border-dashed border-slate-200 bg-slate-100 rounded-xl cursor-not-allowed opacity-50"
                          aria-label="Ô không khả dụng" />
                      }
                      if (currentTier > 1) {
                        const lowerCont = findExistingContainerAt(moduleIdx, row, currentTier - 1)
                        if (!lowerCont) {
                          // TẦNG DƯỚI ĐANG TRỐNG -> Hiển thị cảnh báo "⚠️ Trống T1" y chang ảnh của người dùng
                          return (
                            <button
                              key={`cell-${moduleIdx}-${row}`}
                              type="button"
                              onClick={() => handleCellClick(moduleIdx, row)}
                              className="h-9 border border-amber-200 bg-[#fffdf5] hover:bg-amber-100/60 rounded-xl p-0.5 flex items-center justify-center cursor-pointer transition shadow-2xs group"
                              title={`Tầng dưới (Tier ${currentTier - 1}) đang trống! Không thể lơ lửng, cần có container đỡ bên dưới.`}
                            >
                              <div className="w-full h-full border border-dashed border-amber-300 group-hover:border-amber-400 rounded-lg flex items-center justify-center transition">
                                <span className="text-xs text-amber-600 select-none opacity-80 group-hover:opacity-100 transition">
                                  ⚠️
                                </span>
                              </div>
                            </button>
                          )
                        } else {
                          // TẦNG DƯỚI ĐÃ CÓ CONTAINER -> CÓ THỂ CHỒNG LÊN ĐƯỢC!
                          const isLower40 = lowerCont.moduleSpan === 2 || Number(lowerCont.containerLengthFt) === 40 || Number(lowerCont.size) === 40
                          return (
                            <button
                              key={`cell-${moduleIdx}-${row}`}
                              type="button"
                              onClick={() => handleCellClick(moduleIdx, row)}
                              className="h-9 border-2 border-slate-300 bg-slate-100 hover:bg-orange-50 hover:border-orange-500 rounded-xl p-0.5 flex items-center justify-center cursor-pointer transition shadow-xs group"
                              title={`Có cont ${lowerCont.containerNumber || (isLower40 ? '40ft' : '20ft')} đỡ ở Tier ${currentTier - 1}. Nhấp để xếp chồng lên Tier ${currentTier}!`}
                            >
                              <div className="w-full h-full rounded-lg flex items-center justify-center gap-1 transition px-0.5 bg-slate-200/80 group-hover:bg-orange-100">
                                <span className="font-mono font-black text-[11px] text-slate-700 group-hover:text-orange-700">
                                  {isLower40 ? '40' : '20'}
                                </span>
                              </div>
                            </button>
                          )
                        }
                      }

                      // Ô TRỐNG Ở TẦNG 1 (Nền bãi)
                      return (
                        <button
                          key={`cell-${moduleIdx}-${row}`}
                          type="button"
                          onClick={() => handleCellClick(moduleIdx, row)}
                          className="h-9 border border-slate-200/90 bg-[#f8fafc] hover:bg-orange-50 hover:border-orange-400 rounded-xl p-0.5 flex items-center justify-center cursor-pointer transition shadow-2xs group"
                          title={`Chọn vị trí trống: Bay ${padPosition(moduleIdx * 2 + 1)} Row ${padPosition(row)} Tầng T${currentTier}`}
                        >
                          <div className="w-full h-full border border-dashed border-slate-300/80 group-hover:border-orange-300 rounded-lg flex items-center justify-center transition"></div>
                        </button>
                      )
                    })}
                  </div>
                )
              })}
            </div>
          </div>
        </div>

        {/* Footer: Position Summary & Action buttons */}
        <div className="pt-3 border-t border-chalk flex flex-wrap items-center justify-between gap-3 bg-white">
          <div className="flex items-center gap-3">
            <div className={`w-10 h-10 rounded-2xl flex items-center justify-center ${
              !selection 
                ? 'bg-slate-100 text-slate-500' 
                : conflictContainer 
                ? 'bg-red-100 text-red-600' 
                : 'bg-emerald-100 text-emerald-700'
            }`}>
              <span className="material-symbols-outlined text-xl">
                {!selection ? 'touch_app' : conflictContainer ? 'error' : 'task_alt'}
              </span>
            </div>
            <div>
              {selection ? (
                <>
                  <div className="flex items-center gap-2">
                    <span className="text-[10px] font-extrabold uppercase tracking-wider text-slate block">
                      VỊ TRÍ ĐANG CHỌN CHO CONT {size}FT:
                    </span>
                    <span className="px-2 py-0.5 rounded-md bg-fog font-mono font-bold text-xs text-signal-orange border border-chalk">
                      {posCode}
                    </span>
                  </div>
                  <div className="text-sm font-extrabold text-carbon flex items-center gap-2">
                    <span className="text-signal-orange">BLOCK {currentBlockCode}</span> •{' '}
                    <span>
                      {size === 40 ? (
                        <>
                          BAY {padPosition(primaryBay)}{' '}
                          <span className="text-xs font-semibold text-slate font-mono">
                            ({padPosition(coveredBays[0])} + {padPosition(coveredBays[1])})
                          </span>
                        </>
                      ) : (
                        `BAY ${padPosition(primaryBay)}`
                      )}
                    </span> •{' '}
                    <span>TẦNG {currentTier}</span> •{' '}
                    <span>HÀNG {padPosition(selection.row)}</span>
                  </div>
                  {conflictContainer && (
                    <span className="text-[11px] font-bold text-red-600 block mt-0.5">
                      ⚠️ Ô đã có container {conflictContainer.containerNumber} ({conflictContainer.status === 'reserved' ? 'Đã giữ chỗ' : 'Lưu bãi'}). Vui lòng chọn ô khác!
                    </span>
                  )}
                </>
              ) : (
                <div>
                  <span className="text-xs font-bold text-slate block">
                    CHƯA CHỌN VỊ TRÍ TẠI BLOCK {currentBlockCode}
                  </span>
                  <span className="text-xs text-slate/70">
                    Nhấp vào 1 ô trống trên sơ đồ mặt bằng để chọn vị trí xếp container {booking?.containerId || ''}.
                  </span>
                </div>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="px-5 py-2.5 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 text-xs font-bold transition cursor-pointer"
            >
              Hủy bỏ
            </button>
            <button
              type="button"
              disabled={!selection || Boolean(conflictContainer) || unconfiguredDestination || yardStatus !== 'ready'}
              onClick={handleConfirmReservation}
              className={`px-6 py-2.5 rounded-xl text-xs font-black transition flex items-center gap-2 ${
                !selection || conflictContainer || unconfiguredDestination || yardStatus !== 'ready'
                  ? 'bg-slate-200/90 text-slate-400 cursor-not-allowed shadow-none'
                  : 'bg-orange-500 hover:bg-orange-600 text-white shadow-md cursor-pointer'
              }`}
            >
              <span className="material-symbols-outlined text-sm">how_to_reg</span>
              {!selection ? 'Vui lòng chọn 1 ô trên sơ đồ' : conflictContainer ? 'Vị trí bị trùng - Không thể chọn' : 'Xác Nhận Giữ Chỗ Vị Trí Này'}
            </button>
          </div>
        </div>
          </>
        )}

      </div>
    </div>
  )
}
