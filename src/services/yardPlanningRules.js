/**
 * yardPlanningRules.js
 * TẬP TRUNG TOÀN BỘ QUY TẮC QUY HOẠCH BÃI CẢNG TIÊN SA DÙNG CHUNG TOÀN BỘ HỆ THỐNG
 * (Chuẩn hóa từ YardSlotReservationModal, BlockDetail, manifestPortSyncService)
 */

import { yardReservationStore } from './yardReservationStore.js'
import { renderableYardSlots } from '../features/yard-design/positions.js'

export function compatibleYardInventory(inventory, planVersion) {
  return Array.isArray(inventory?.slots) && inventory?.terminalPlan?.version === planVersion ? inventory : null
}

export const padPos = (val) => String(val || 1).padStart(2, '0')

/**
 * Lấy mã định danh chuẩn của container
 */
export function getContainerKey(c) {
  if (!c) return ''
  if (typeof c === 'string') return c.trim().toUpperCase()
  return String(c.containerNumber || c.containerId || c.containerNo || c.id || '').trim().toUpperCase()
}

/**
 * Kiểm tra container 20ft hay 40ft
 */
export function isContainer20(c) {
  if (!c) return false
  const sizeNum = Number(c.containerLengthFt || c.size || c.autoYardSlot?.size || c.slot?.size || 0)
  if (sizeNum === 20) return true
  if (sizeNum === 40 || sizeNum === 45) return false

  const bayNum = Number(c.bay || c.autoYardSlot?.bay || c.slot?.bay || 0)
  const t = String(c.containerType || c.isoType || c.type || '').toUpperCase()

  if (t.includes('20') || /^2[0-9A-Z]/.test(t) || t.includes('22G') || t.includes('22R') || t.includes('20GP') || t.includes('20DC')) {
    return true
  }
  if (t.includes('40') || t.includes('45') || /^4[0-9A-Z]/.test(t) || t.includes('42G') || t.includes('45G') || t.includes('40HC') || t.includes('40GP')) {
    return false
  }

  // Tiên Sa convention: Bay lẻ (01, 03, 05...) là vị trí 20ft (1 ô đơn)
  if (bayNum > 0 && bayNum % 2 !== 0) {
    return true
  }
  // Bay chẵn (02, 06, 10...) là vị trí 40ft (2 ô kép)
  if (bayNum > 0 && bayNum % 2 === 0) {
    return false
  }

  return false
}

/**
 * Kiểm tra container lạnh (Reefer)
 */
export function isContainerReefer(c) {
  if (!c) return false
  const iso = String(c.isoType || c.containerType || '').toUpperCase()
  const temp = String(c.tempRequired || '')
  return Boolean(c.isReefer || c.isRf || c.cargoType === 'REEFER') || /RF|RH|R[01]/.test(iso) || temp.includes('-') || temp.toLowerCase().includes('frozen')
}

/**
 * Kiểm tra container nguy hiểm (DG)
 */
export function isContainerDG(c) {
  if (!c) return false
  const dg = String(c.dgClass || '')
  return Boolean(c.isDG) || dg.includes('IMO') || dg.includes('Class')
}

/**
 * CÁC NHÓM BLOCK PHÂN KHU CHUẨN CẢNG TIÊN SA:
 * - HÀNG XUẤT KHẨU: Nằm ở các dãy gần cầu tàu (A01–A04 gần cầu 4–5, B01–B02 gần cầu 1 STS, C01–C03 gần cầu 2)
 * - HÀNG NHẬP KHẨU: Ưu tiên gần cổng trước -> Chọn C10 lùi dần về C04, rồi qua B04, B03 (C10, C09, C08, C07, C06, C05, C04, B04, B03)
 * - HÀNG LẠNH (REEFER): Khu D chuyên dụng có ổ cắm điện (D01–D02)
 * - Chỉ sắp xếp vào các khu A, B, C, D (Không dùng khu E, F).
 */
export const EXPORT_BLOCKS = ['A01', 'A02', 'A03', 'A04', 'B01', 'B02', 'C01', 'C02', 'C03']
export const IMPORT_BLOCK_PRIORITY = ['C10', 'C09', 'C08', 'C07', 'C06', 'C05', 'C04', 'B04', 'B03']
export const IMPORT_BLOCKS = IMPORT_BLOCK_PRIORITY
export const REEFER_BLOCKS = ['D01', 'D02']

export function isExportBlock(blockCode) {
  const code = String(blockCode || '').toUpperCase()
  return EXPORT_BLOCKS.includes(code)
}

export function isImportBlock(blockCode) {
  const code = String(blockCode || '').toUpperCase()
  return IMPORT_BLOCKS.includes(code)
}

export function resolveTargetBlock(c, direction = 'EXPORT', existingOccupancyByBlock = {}) {
  if (isContainerReefer(c)) return 'D01'
  if (isContainerDG(c)) return 'C01'
  const dir = String(direction || '').toUpperCase()
  if (dir === 'IMPORT') {
    // 1. Ưu tiên mong muốn cho Hàng Nhập: C10 lùi dần về C04, rồi qua B04, B03
    for (const b of IMPORT_BLOCK_PRIORITY) {
      const count = existingOccupancyByBlock[b] || 0
      if (count < 80) {
        return b
      }
    }
    // 2. Linh hoạt khi quá tải / đầy chỗ: Có thể dùng các block xuất còn trống (A01–A04, B01–B02, C01–C03)
    for (const b of EXPORT_BLOCKS) {
      const count = existingOccupancyByBlock[b] || 0
      if (count < 80) {
        return b
      }
    }
    return 'C10'
  }

  // 1. Ưu tiên mong muốn cho Hàng Xuất: các dãy gần cầu tàu (A01–A04, B01–B02, C01–C03)
  for (const b of EXPORT_BLOCKS) {
    const count = existingOccupancyByBlock[b] || 0
    if (count < 80) {
      return b
    }
  }
  // 2. Linh hoạt khi quá tải / đầy chỗ: Có thể tràn sang các block khác (C10 lùi dần, B04, B03)
  for (const b of IMPORT_BLOCK_PRIORITY) {
    const count = existingOccupancyByBlock[b] || 0
    if (count < 80) {
      return b
    }
  }
  return 'B01'
}

/**
 * Tạo bản ghi vị trí bãi chuẩn hoá
 */
export function createSlotRecord(blockCode, bayNum, rowNum, tierNum, size = 40) {
  const padB = padPos(bayNum)
  const padR = padPos(rowNum)
  const posCode = `${blockCode}.${padB}.${padR}.${tierNum}`
  const posId = `${blockCode}-B${padB}-R${rowNum}-T${tierNum}`

  return {
    block: blockCode,
    blockCode,
    bay: bayNum,
    bayCode: padB,
    bayDisplay: `Bay ${padB}`,
    row: rowNum,
    rowCode: padR,
    tier: tierNum,
    tierCode: String(tierNum),
    size,
    containerLengthFt: size,
    moduleSpan: size === 40 ? 2 : 1,
    moduleStart: size === 40 ? (bayNum % 2 === 0 ? Math.floor(bayNum / 2) - 1 : Math.floor((bayNum - 1) / 2)) : Math.floor((bayNum - 1) / 2),
    gate: 'Gate 1',
    gateDisplay: 'Gate 1 (Cổng Cảng Tiên Sa)',
    posCode,
    slotCode: posCode,
    posId,
    slotId: posId,
    slotName: posCode,
    fullLocation: posCode,
    tag: 'ĐT',
    status: 'reserved',
    isPendingPlacement: true
  }
}

/**
 * Lấy danh sách ô bãi hợp nhất (Backend Inventory + Đặt chỗ cục bộ - Ô giải phóng)
 * Đồng nhất 100% giữa Sơ đồ bãi (/yard) và Modal quy hoạch bãi của Điều độ.
 */
export function getMergedYardSlotsForBlock(blockCode, inventory, localReservations = [], inYardMap = new Map()) {
  if (!blockCode) return []
  const containerKey = slot => String(slot.containerNumber || slot.containerNo || slot.containerId || '').trim().toUpperCase()
  const isPhysical = slot => Boolean(containerKey(slot)) && ['occupied', 'in_yard'].includes(String(slot.status || '').toLowerCase())
  const physicalSlots = (inventory?.slots || []).filter(isPhysical)
  const sameFootprint = (a, b) => {
    if ((a.blockCode || a.block) !== (b.blockCode || b.block) || Number(a.row) !== Number(b.row) || Number(a.tier) !== Number(b.tier)) return false
    const start = slot => Math.floor((Number(slot.bay) - 1) / 2)
    const span = slot => Number(slot.moduleSpan) || (Number(slot.bay) % 2 === 0 ? 2 : 1)
    return start(a) < start(b) + span(b) && start(b) < start(a) + span(a)
  }
  // Chỉ lấy những slot thực sự có container (không lấy ô trống empty)
  const backendSlots = (inventory?.slots || []).filter(slot => {
    if ((slot.blockCode || slot.block) !== blockCode) return false
    if (String(slot.status || '').toLowerCase() === 'empty') return false
    const hasCont = Boolean(slot.containerNumber || slot.containerId || slot.reservedContainerNumber)
    if (!hasCont) return false
    const isOccupied = slot.status === 'occupied' || slot.status === 'in_yard' || slot.status === 'reserved'
    return hasCont || isOccupied
  })
  const freedSlots = (typeof window !== 'undefined' && yardReservationStore?.getFreedSlots)
    ? new Set(yardReservationStore.getFreedSlots())
    : new Set()

  const blockRes = (localReservations || []).filter(r => {
    if ((r.blockCode || r.block) !== blockCode) return false
    const rKey = `${r.blockCode || r.block}-${Number(r.bay)}-${Number(r.row)}-${Number(r.tier)}`
    if (freedSlots.has(rKey)) return false

    // QUY TẮC BẮT BUỘC: Những container CHƯA ĐƯỢC ACCEPT thì KHÔNG HIỆN trong bãi
    // 1. Nếu container đã vào bãi thực tế (in_yard / occupied) -> luôn hiện
    const st = String(r.status || '').toLowerCase()
    if (st === 'in_yard' || st === 'occupied') return true

    // 2. Nếu trạng thái là Pending / Chưa duyệt / Chờ duyệt -> BỎ QUA KHÔNG HIỆN
    if (st === 'pending' || st === 'waiting' || st === 'waitingtransport') return false
    const appSt = String(r.approvalStatus || r.portApprovalStatus || '').toUpperCase()
    if (appSt === 'PENDING' || appSt === 'PENDING_APPROVAL') return false

    return true
  })

  // 1 container chỉ nằm ở 1 vị trí: Lọc trùng giữ lại đặt chỗ mới nhất
  const seen = new Set()
  const uniqueRes = []
  for (let i = blockRes.length - 1; i >= 0; i--) {
    const r = blockRes[i]
    const key = (r.containerNo && r.containerNo !== 'CONT' && r.containerNo !== 'CONT-40')
      ? r.containerNo.trim().toUpperCase()
      : (r.containerId && r.containerId !== 'CONT')
      ? r.containerId.trim().toUpperCase()
      : `${r.bookingCode || 'BK'}_${r.bay}_${r.row}_${r.tier}`
    if (key && !seen.has(key)) {
      seen.add(key)
      uniqueRes.unshift(r)
    }
  }

  const syntheticSlots = uniqueRes.map(r => {
    const bayNum = Number(r.bay) || 1
    // Bay lẻ (01, 03, 05...) luôn là 20ft (1 ô); Bay chẵn (02, 06...) luôn là 40ft (2 ô)
    const is20 = bayNum % 2 !== 0 || (r.containerType && String(r.containerType).includes('20')) || Number(r.size) === 20 || Number(r.containerLengthFt) === 20
    const size = is20 ? 20 : 40
    const moduleStart = size === 40 ? Math.floor(bayNum / 2) : (Math.floor((bayNum - 1) / 2) + 1)
    const contNo = (r.containerNo || r.containerId || '').trim().toUpperCase()
    const slotCode1 = `${r.blockCode || blockCode}-${String(bayNum).padStart(2, '0')}-${String(r.row).padStart(2, '0')}-${r.tier}`.toUpperCase()
    const slotCode2 = `${r.blockCode || blockCode}.${padPos(bayNum)}.${padPos(r.row)}.${r.tier}`.toUpperCase()

    const isInYard = (contNo ? inYardMap.has(contNo) : (inYardMap.has(slotCode1) || inYardMap.has(slotCode2))) ||
                     String(r.status || '').toLowerCase() === 'in_yard' ||
                     String(r.dischargeStatus || '').toUpperCase() === 'IN_YARD'

    const finalStatus = isInYard ? 'in_yard' : (r.status ? String(r.status).toLowerCase() : 'reserved')

    return {
      id: `res-${r.posId || r.slotId || `${blockCode}-${bayNum}-${r.row}-${r.tier}`}`,
      block: r.blockCode || blockCode,
      blockCode: r.blockCode || blockCode,
      bay: bayNum,
      row: Number(r.row) || 1,
      tier: Number(r.tier) || 1,
      moduleStart: Math.max(0, moduleStart),
      moduleSpan: size === 40 ? 2 : 1,
      containerLengthFt: size,
      size,
      status: finalStatus,
      containerNumber: r.containerNo || r.containerId || 'CONT',
      reservedContainerNumber: r.containerNo || r.containerId || 'CONT',
      bookingDetails: r.booking || {},
      bookingCode: r.bookingCode || r.booking?.id,
      vehiclePlate: r.vehiclePlate || r.booking?.licensePlate,
      driverName: r.driverName || r.booking?.driverName,
      company: r.company || r.booking?.company,
      coveredBays: r.coveredBays || [],
      slotCode: r.posCode || `${r.blockCode || blockCode}.${padPos(bayNum)}.${padPos(r.row)}.${r.tier}`,
    }
  })

  // Giữ vị trí thực tế từ backend, bỏ giữ chỗ cũ trùng container hoặc chiếm cùng ô.
  const resolvedSyntheticSlots = syntheticSlots.filter(slot => !physicalSlots.some(actual =>
    (containerKey(slot) && containerKey(slot) === containerKey(actual)) || sameFootprint(slot, actual)
  ))

  // Tập hợp container đã có vị trí mới hơn ở block khác trong localReservations (tránh vẽ lại bóng ma ở ô cũ từ yard_tasks)
  const reservedInOtherBlock = new Set()
  for (const r of (localReservations || [])) {
    const rBlock = String(r.blockCode || r.block || '').trim().toUpperCase()
    const rCont = String(r.containerNo || r.containerId || '').trim().toUpperCase()
    if (rCont && rCont !== 'CONT' && rCont !== 'CONT-40' && rBlock && rBlock !== blockCode) {
      const st = String(r.status || '').toLowerCase()
      if (st !== 'pending' && st !== 'waiting' && st !== 'waitingtransport') {
        reservedInOtherBlock.add(rCont)
      }
    }
  }

  const filteredBackend = backendSlots.filter(bs => {
    if (isPhysical(bs)) return true
    if (physicalSlots.some(actual =>
      (containerKey(bs) && containerKey(bs) === containerKey(actual)) || sameFootprint(bs, actual)
    )) return false
    const bsBlock = bs.block || blockCode
    const bsSlotKey = `${bsBlock}-${Number(bs.bay)}-${Number(bs.row)}-${Number(bs.tier)}`
    if (freedSlots.has(bsSlotKey)) return false

    const bsCont = (bs.containerNumber || bs.containerId || '').trim().toUpperCase()
    if (bsCont && reservedInOtherBlock.has(bsCont)) {
      return false
    }
    if (bsCont && bsCont !== 'CONT' && bsCont !== 'CONT-40' && resolvedSyntheticSlots.some(ss => {
      const ssCont = (ss.containerNumber || ss.containerId || '').trim().toUpperCase()
      return ssCont && ssCont !== 'CONT' && ssCont !== 'CONT-40' && ssCont === bsCont
    })) {
      return false
    }

    return !resolvedSyntheticSlots.some(ss => {
      if (Number(ss.row) !== Number(bs.row) || Number(ss.tier) !== Number(bs.tier)) {
        return false
      }
      if (Number(ss.bay) === Number(bs.bay)) return true
      if (ss.moduleSpan === 2) {
        const coveredBay1 = (ss.moduleStart - 1) * 2 + 1
        const coveredBay2 = (ss.moduleStart - 1) * 2 + 3
        if (Number(bs.bay) === coveredBay1 || Number(bs.bay) === coveredBay2) {
          return true
        }
      }
      return false
    })
  }).map(bs => {
    const bsCont = (bs.containerNumber || bs.containerId || '').trim().toUpperCase()
    const bsSlot1 = `${bs.block}-${String(bs.bay).padStart(2, '0')}-${String(bs.row).padStart(2, '0')}-${bs.tier}`.toUpperCase()
    const bsSlot2 = `${bs.block}.${padPos(bs.bay)}.${padPos(bs.row)}.${bs.tier}`.toUpperCase()
    const isInYard = bsCont ? inYardMap.has(bsCont) : (inYardMap.has(bsSlot1) || inYardMap.has(bsSlot2))
    return {
      ...bs,
      status: isInYard ? 'in_yard' : String(bs.status || 'occupied').toLowerCase(),
      containerNumber: bs.containerNumber || bs.containerId || 'CONT',
      reservedContainerNumber: bs.reservedContainerNumber || bs.containerNumber || 'CONT',
    }
  })

  return [...resolvedSyntheticSlots, ...filteredBackend]
}

/**
 * THUẬT TOÁN QUY HOẠCH CONTAINER TRONG 1 BLOCK (CHUẨN TIÊN SA):
 * 1. Gom toàn bộ container cùng chuyến tàu về chung 1 Block (B01 cho hàng xuất, A01 cho hàng nhập).
 * 2. BẢO VỆ VỊ TRÍ ĐÃ CÓ SẴN (Collision Avoidance): Kiểm tra existingOccupiedSlots, tuyệt đối KHÔNG đè lên cont cũ.
 *    (Bảo lưu toàn bộ container kể cả mã CONT hoặc đặt chỗ, nhường chỗ hoàn toàn cho container cũ).
 * 3. TẬP TRUNG CONTAINER CỦA TÀU VÀO 1 BAY TRƯỚC:
 *    - Cont 40ft: Xếp dồn tại Bay chẵn (Bay 02, Bay 06...) từ Row 1..maxRows còn trống.
 *    - Cont 20ft: Xếp dồn tập trung vào 1 Bay lẻ (Bay 01) từ Row 1..maxRows còn trống, KHÔNG tách đôi sang 2 bay khác nhau!
 *    - Chỉ khi Bay hiện tại hết ô trống ở Tier 1 mới mở rộng sang Bay tiếp theo (Bay 03, Bay 05...).
 * 4. Luôn xuất phát từ Tier 1 (nền bãi). Không bao giờ đặt Tier 2 khi Tier 1 đang trống.
 * 5. Đảm bảo hiển thị đủ 100% container, không trùng vị trí (Zero Collision).
 */
export function planContainersForBlock(containersInBlock, blockCode = 'B01', existingOccupiedSlots = [], maxRows = 6, maxModules = 28) {
  const conts20 = []
  const conts40 = []

  containersInBlock.forEach(c => {
    if (isContainer20(c)) conts20.push(c)
    else conts40.push(c)
  })

  // Helper trích xuất trọng lượng container (kg)
  const getWeight = (c) => {
    const raw = c?.grossWeightKg ?? c?.weight ?? c?.grossWeight ?? c?.vgmWeight ?? c?.grossKg
    const num = Number(raw)
    return (!isNaN(num) && num > 0) ? num : 20000
  }

  // QUY TẮC AN TOÀN TRỌNG TẢI: CON NẶNG NẰM DƯỚI, CON NHẸ NẰM TRÊN
  // Sắp xếp các container giảm dần theo trọng lượng:
  // Container nặng hơn ưu tiên xếp trước vào Tier 1 (nền bãi).
  // Container nhẹ hơn sẽ được xếp lên các tầng trên (Tier 2, Tier 3...).
  conts40.sort((a, b) => getWeight(b) - getWeight(a))
  conts20.sort((a, b) => getWeight(b) - getWeight(a))

  const slotMap = new Map()

  const assignSlot = (item, slot) => {
    slotMap.set(item, slot)
    const key = getContainerKey(item)
    if (key) slotMap.set(key, slot)
  }

  // 1. Bản đồ chiếm dụng ô (Occupancy Map) tránh trùng vị trí
  const occupiedGrid = new Map()
  const getOccupancyKey = (mod, r, t) => `${mod}-${r}-${t}`
  const isOccupied = (mod, r, t) => occupiedGrid.has(getOccupancyKey(mod, r, t))
  const setOccupied = (mod, r, t, info = true) => {
    occupiedGrid.set(getOccupancyKey(mod, r, t), info)
  }

  // Nạp toàn bộ các container đã có sẵn trong bãi (existingOccupiedSlots)
  // BẢO VỆ 100% TẤT CẢ CONTAINER TRÊN MẶT BẰNG (kể cả CONT hay bất kỳ mã nào)
  (existingOccupiedSlots || []).forEach(s => {
    if (!s) return
    const bCode = s.blockCode || s.block
    if (bCode && bCode !== blockCode) return

    const st = String(s.status || '').toLowerCase()
    const hasStatus = st === 'occupied' || st === 'in_yard' || st === 'reserved'
    const cNo = String(s.containerNumber || s.containerId || s.reservedContainerNumber || '').trim().toUpperCase()
    const hasCont = Boolean(cNo) && cNo !== 'UNDEFINED' && cNo !== 'NULL' && st !== 'empty' && st !== 'available'
    if (!hasStatus && !hasCont) return

    const row = Number(s.row) || 1
    const tier = Number(s.tier) || 1
    const bayNum = Number(s.bay) || 1
    const is20 = (bayNum > 0 && bayNum % 2 !== 0) || isContainer20(s)
    const is40 = !is20
    const slotInfo = { ...s, grossWeightKg: getWeight(s), size: is20 ? 20 : 40 }

    if (is40) {
      const startMod = bayNum % 2 === 0 ? Math.floor(bayNum / 2) - 1 : Math.floor((bayNum - 1) / 2)
      setOccupied(startMod, row, tier, slotInfo)
      setOccupied(startMod + 1, row, tier, slotInfo)
    } else {
      const targetMod = Math.floor((bayNum - 1) / 2)
      setOccupied(targetMod, row, tier, slotInfo)
    }
  })

  // 2. XẾP CONTAINER 40FT TRƯỚC (Bay chẵn: Bay 02, Bay 06, Bay 10... module m = 0, 2, 4...)
  // Bước 2a: Ưu tiên lấp KÍN mọi ô Tier 1 còn trống từ đầu dãy (Bay 02 Row 01→06 rồi mới sang Bay 06...) để không bỏ trống ô phía trước
  const isSlot40 = (info) =>
    Boolean(info) &&
    ((Number(info.bay) > 0 && Number(info.bay) % 2 === 0) ||
      Number(info.size || info.containerLengthFt) === 40 ||
      !isContainer20(info))

  let c40Idx = 0
  outer40Tier1: for (let m = 0; m < maxModules - 1; m += 2) {
    const bayNum = m * 2 + 2
    for (let r = 1; r <= maxRows; r++) {
      if (c40Idx >= conts40.length) break outer40Tier1

      const tier1Free = !isOccupied(m, r, 1) && !isOccupied(m + 1, r, 1)
      if (!tier1Free) continue

      const bottomCont = conts40[c40Idx++]
      const bottomWeight = getWeight(bottomCont)
      const slotBottom = createSlotRecord(blockCode, bayNum, r, 1, 40)
      assignSlot(bottomCont, slotBottom)
      setOccupied(m, r, 1, { ...slotBottom, grossWeightKg: bottomWeight })
      setOccupied(m + 1, r, 1, { ...slotBottom, grossWeightKg: bottomWeight })
    }
  }

  // Bước 2b: Nếu vẫn còn cont 40ft (hết Tier 1), xếp chồng lên Tier 2 của các ô 40ft hợp lệ (cả ô sẵn có và ô mới xếp)
  // QUY TẮC BẮT BUỘC: Cont tầng 2 (nhẹ hơn hoặc bằng) nằm trên cont tầng 1 (nặng hơn)
  if (c40Idx < conts40.length) {
    outer40Tier2: for (let m = 0; m < maxModules - 1; m += 2) {
      const bayNum = m * 2 + 2
      for (let r = 1; r <= maxRows; r++) {
        if (c40Idx >= conts40.length) break outer40Tier2

        const leftT1 = occupiedGrid.get(getOccupancyKey(m, r, 1))
        const rightT1 = occupiedGrid.get(getOccupancyKey(m + 1, r, 1))
        const tier2Free = !isOccupied(m, r, 2) && !isOccupied(m + 1, r, 2)
        if (!tier2Free || !leftT1 || !rightT1 || !isSlot40(leftT1) || !isSlot40(rightT1)) continue

        const topCont = conts40[c40Idx]
        const topWeight = getWeight(topCont)
        const baseWeight = Math.min(getWeight(leftT1), getWeight(rightT1))
        if (topWeight <= baseWeight) {
          c40Idx++
          const slotTop = createSlotRecord(blockCode, bayNum, r, 2, 40)
          assignSlot(topCont, slotTop)
          setOccupied(m, r, 2, { ...slotTop, grossWeightKg: topWeight })
          setOccupied(m + 1, r, 2, { ...slotTop, grossWeightKg: topWeight })
        }
      }
    }
  }

  // 3. XẾP CONTAINER 20FT SAU ĐÓ — ƯU TIÊN GHÉP ĐÔI (01 + 03, 05 + 07...) TRÊN CÙNG ROW
  // - Bước 3a: Nếu đã có sẵn 1 container 20ft nằm lẻ ở Bay 01 (hoặc Bay 03) thì CHÊM ngay container 20ft mới
  //            vào ô kế bên cùng Row (Bay 03 hoặc Bay 01) để ghép đủ cặp 01-03, tiết kiệm hàng trống cho cont 40ft.
  // - Bước 3b: Xếp các cặp 20ft mới theo từng đôi (m, m+1) trên cùng một Row (Bay 01 + Bay 03 -> rồi sang Row tiếp theo).
  const isSlot20 = (info) =>
    Boolean(info) &&
    ((Number(info.bay) > 0 && Number(info.bay) % 2 !== 0) ||
      Number(info.size || info.containerLengthFt) === 20 ||
      isContainer20(info))

  let c20Idx = 0

  // Bước 3a: Chêm vào các cặp 20ft còn thiếu 1 nửa (VD: Row 03 đã có Bay 01 -> chêm vào Row 03 Bay 03)
  outer20PairExisting: for (let m = 0; m < maxModules - 1; m += 2) {
    const leftBay = m * 2 + 1       // 01, 05, 09...
    const rightBay = (m + 1) * 2 + 1 // 03, 07, 11...
    for (let r = 1; r <= maxRows; r++) {
      if (c20Idx >= conts20.length) break outer20PairExisting

      const leftInfo = occupiedGrid.get(getOccupancyKey(m, r, 1))
      const rightInfo = occupiedGrid.get(getOccupancyKey(m + 1, r, 1))

      // Bay trái (01) đã có 20ft, Bay phải (03) đang trống -> chêm vào Bay phải (03)
      if (leftInfo && isSlot20(leftInfo) && !rightInfo) {
        const cont = conts20[c20Idx++]
        const weight = getWeight(cont)
        const slot = createSlotRecord(blockCode, rightBay, r, 1, 20)
        assignSlot(cont, slot)
        setOccupied(m + 1, r, 1, { ...slot, grossWeightKg: weight })
      } else if (rightInfo && isSlot20(rightInfo) && !leftInfo) {
        // Bay phải (03) đã có 20ft, Bay trái (01) đang trống -> chêm vào Bay trái (01)
        const cont = conts20[c20Idx++]
        const weight = getWeight(cont)
        const slot = createSlotRecord(blockCode, leftBay, r, 1, 20)
        assignSlot(cont, slot)
        setOccupied(m, r, 1, { ...slot, grossWeightKg: weight })
      }
    }
  }

  // Bước 3b: Xếp các container 20ft còn lại theo từng cặp (Bay 01 + Bay 03) trên cùng Row trước khi chuyển Row
  if (c20Idx < conts20.length) {
    outer20Tier1: for (let m = 0; m < maxModules; m += 2) {
      const leftBay = m * 2 + 1
      const hasRight = m + 1 < maxModules
      const rightBay = (m + 1) * 2 + 1
      for (let r = 1; r <= maxRows; r++) {
        if (c20Idx >= conts20.length) break outer20Tier1

        if (!isOccupied(m, r, 1)) {
          const cont = conts20[c20Idx++]
          const weight = getWeight(cont)
          const slot = createSlotRecord(blockCode, leftBay, r, 1, 20)
          assignSlot(cont, slot)
          setOccupied(m, r, 1, { ...slot, grossWeightKg: weight })
        }

        if (hasRight && c20Idx < conts20.length && !isOccupied(m + 1, r, 1)) {
          const cont2 = conts20[c20Idx++]
          const weight2 = getWeight(cont2)
          const slot2 = createSlotRecord(blockCode, rightBay, r, 1, 20)
          assignSlot(cont2, slot2)
          setOccupied(m + 1, r, 1, { ...slot2, grossWeightKg: weight2 })
        }
      }
    }
  }

  // Bước 3c: Nếu vẫn còn cont 20ft chưa xếp được ở Tier 1 (bãi đầy nền), xếp Tier 2 trên các ô 20ft hợp lệ
  // (Ưu tiên ghép đôi 01-03 cùng Row và đảm bảo cont trên nhẹ hơn hoặc bằng cont dưới)
  if (c20Idx < conts20.length) {
    outer20Tier2: for (let m = 0; m < maxModules; m += 2) {
      const pairMods = m + 1 < maxModules ? [m, m + 1] : [m]
      for (let r = 1; r <= maxRows; r++) {
        for (const mod of pairMods) {
          if (c20Idx >= conts20.length) break outer20Tier2
          const bayNum = mod * 2 + 1
          const tier1Occupied = isOccupied(mod, r, 1)
          const tier2Free = !isOccupied(mod, r, 2)
          const t1Info = occupiedGrid.get(getOccupancyKey(mod, r, 1))
          const t1Is20 = isSlot20(t1Info)
          const t1Weight = getWeight(t1Info)

          const candidateCont = conts20[c20Idx]
          const candidateWeight = getWeight(candidateCont)

          if (tier1Occupied && tier2Free && t1Is20 && candidateWeight <= t1Weight) {
            c20Idx++
            const slot = createSlotRecord(blockCode, bayNum, r, 2, 20)
            assignSlot(candidateCont, slot)
            setOccupied(mod, r, 2, { ...slot, grossWeightKg: candidateWeight })
          }
        }
      }
    }
  }

  return slotMap
}

/**
 * QUY HOẠCH TOÀN BỘ DANH SÁCH CONTAINER CỦA CHUYẾN TÀU
 * Trả về:
 * - highlightBlocks: Map các block có container (ví dụ { B01: { count: 8, containers }, D01: { count: 2, containers } })
 * - plannedContainers: Danh sách container đã được gắn autoYardSlot chuẩn
 * - slotMap: Map tra cứu vị trí theo containerKey hoặc object
 */
export function planAllManifestContainers(rawContainerList = [], direction = 'EXPORT', existingOccupiedBookings = [], yardInventory = null) {
  const highlightBlocks = {}

  // 1. Phân loại block chuẩn (B01 cho khô xuất, C10 lùi dần cho khô nhập, D01 cho lạnh, C01 cho nguy hiểm)
  const occupancyTracker = {}
  // Gom cont cùng chuyến tàu đứng cạnh nhau (sắp xếp ổn định theo chuyến, cả hàng xuất và hàng nhập) để được xếp liền kề trong bãi
  const voyageKeyOf = (c) => String(c.voyageNumber || c.voyage || c.manifestNumber || c.vesselName || '').trim().toUpperCase()
  const planningOrder = rawContainerList
    .map((c, i) => ({ c, i, k: voyageKeyOf(c) }))
    .sort((x, y) => (x.k < y.k ? -1 : x.k > y.k ? 1 : x.i - y.i))
    .map(x => x.c)
  planningOrder.forEach(c => {
    const targetBlock = resolveTargetBlock(c, direction, occupancyTracker)
    occupancyTracker[targetBlock] = (occupancyTracker[targetBlock] || 0) + 1
    if (!highlightBlocks[targetBlock]) {
      highlightBlocks[targetBlock] = { count: 0, containers: [] }
    }
    highlightBlocks[targetBlock].count += 1
    highlightBlocks[targetBlock].containers.push(c)
  })

  const globalSlotMap = new Map()

  // Thu thập các slot đã có từ trước (từ existingOccupiedBookings hoặc yardReservationStore)
  const currentManifestContNumbers = new Set(
    rawContainerList.map(c => getContainerKey(c)).filter(Boolean)
  )

  const storeRes = (typeof window !== 'undefined' && yardReservationStore?.getReservations)
    ? (yardReservationStore.getReservations() || [])
    : []

  const allExisting = []
  const seenOccKeys = new Set()

  // 1.1 Thu thập các container trong manifest đã có vị trí được lưu từ trước (hoặc điều độ đã đổi bãi)
  const explicitContainerReservations = new Map()
  storeRes.forEach(r => {
    const cNo = String(r.containerNo || r.containerId || '').trim().toUpperCase()
    if (cNo && currentManifestContNumbers.has(cNo)) {
      explicitContainerReservations.set(cNo, r)
    }
  })

  // Nếu container đã có vị trí chốt trong generatedBookings (autoYardSlot / yardSlot) mà RAM store chưa có thì vẫn giữ nguyên tuyệt đối
  rawContainerList.forEach(c => {
    const cNo = getContainerKey(c)
    if (!cNo || explicitContainerReservations.has(cNo)) return
    const saved = c.autoYardSlot
    if (saved && (saved.blockCode || saved.block) && saved.bay && saved.row) {
      explicitContainerReservations.set(cNo, {
        blockCode: saved.blockCode || saved.block,
        bay: saved.bay,
        row: saved.row,
        tier: saved.tier || 1,
        size: saved.size || (isContainer20(c) ? 20 : 40),
        status: c.status === 'InYard' || c.dischargeStatus === 'IN_YARD' ? 'in_yard' : 'reserved',
      })
    } else if (c.yardSlot) {
      const m = /^([A-G]\d{2})[.-](\d{1,3})[.-](\d{1,3})[.-](\d{1,2})$/i.exec(String(c.yardSlot).trim())
      if (m) {
        explicitContainerReservations.set(cNo, {
          blockCode: m[1].toUpperCase(),
          bay: Number(m[2]),
          row: Number(m[3]),
          tier: Number(m[4]),
          size: Number(m[2]) % 2 !== 0 ? 20 : 40,
          status: c.status === 'InYard' || c.dischargeStatus === 'IN_YARD' ? 'in_yard' : 'reserved',
        })
      }
    }
  })

  // Đăng ký vị trí đã giữ vào globalSlotMap và chiếm dụng trước để các cont khác né ra
  explicitContainerReservations.forEach((r, cNo) => {
    const bayNum = Number(r.bay) || 1
    const rowNum = Number(r.row) || 1
    const tierNum = Number(r.tier) || 1
    const bCode = r.blockCode || r.block || 'C10'
    const is20 = isContainer20(r) || (bayNum % 2 !== 0)
    const slotRec = createSlotRecord(bCode, bayNum, rowNum, tierNum, is20 ? 20 : 40)
    slotRec.status = 'reserved'
    slotRec.isManualOverride = true
    globalSlotMap.set(cNo, slotRec)
    allExisting.push(slotRec)
    seenOccKeys.add(`${bCode}-${bayNum}-${rowNum}-${tierNum}`)
  })

  const addExistingSlot = (s) => {
    if (!s) return
    const cNo = String(s.containerNo || s.containerId || s.containerNumber || '').trim().toUpperCase()
    if (cNo && currentManifestContNumbers.has(cNo)) return
    const key = `${s.blockCode || s.block}-${s.bay}-${s.row}-${s.tier}`
    if (!seenOccKeys.has(key)) {
      seenOccKeys.add(key)
      allExisting.push(s)
    }
  }

  storeRes.forEach(addExistingSlot)
  ;(existingOccupiedBookings || []).forEach(b => {
    if (b.autoYardSlot) addExistingSlot({ ...b.autoYardSlot, containerNumber: b.containerId })
  })

  // Bổ sung toàn bộ các ô tồn kho backend (/yard/layout)
  if (yardInventory?.slots) {
    yardInventory.slots.forEach(s => {
      const st = String(s.status || '').toLowerCase()
      if (st === 'occupied' || st === 'in_yard' || st === 'reserved' || (s.containerNumber && st !== 'empty')) {
        addExistingSlot(s)
      }
    })
  }

  // 2. Lập kế hoạch xếp dồn không va chạm cho từng block (chỉ xếp những container chưa có vị trí giữ trước)
  Object.keys(highlightBlocks).forEach(bCode => {
    const blockConts = highlightBlocks[bCode].containers
    const blockContsToPlan = blockConts.filter(c => !globalSlotMap.has(getContainerKey(c)))
    const blockExisting = allExisting.filter(s => (s.blockCode || s.block) === bCode)
    const blockMap = planContainersForBlock(blockContsToPlan, bCode, blockExisting)
    blockContsToPlan.forEach(c => {
      const key = getContainerKey(c)
      const slot = blockMap.get(c) || (key ? blockMap.get(key) : null)
      if (slot) {
        globalSlotMap.set(c, slot)
        if (key) globalSlotMap.set(key, slot)
      }
    })
  })

  // 3. Gắn autoYardSlot vào container
  const plannedContainers = rawContainerList.map((c, idx) => {
    const key = getContainerKey(c)
    const slot = globalSlotMap.get(c) || (key ? globalSlotMap.get(key) : null) || c.autoYardSlot || createSlotRecord('C10', 2, (idx % 6) + 1, 1, 40)
    return {
      ...c,
      autoYardSlot: slot
    }
  })

  return {
    highlightBlocks,
    plannedContainers,
    slotMap: globalSlotMap
  }
}

/**
 * KIỂM TRA QUY TẮC KỸ THUẬT XẾP TẦNG (TÁI SỬ DỤNG TỪ YardSlotReservationModal)
 * - Tầng 1 (nền bãi) luôn hợp lệ.
 * - Tầng > 1 bắt buộc phải có cont ở tầng dưới (Tier - 1).
 * - Cấm xếp 20ft lên nóc 40ft (tránh thủng nóc).
 * - Cấm xếp 40ft lên 1 cont 20ft (trụ góc hẫng lơ lửng).
 * - QUY TẮC AN TOÀN TRỌNG TẢI: Con nhẹ nằm trên, con nặng nằm dưới (Cấm xếp cont nặng đè lên cont nhẹ).
 */
export function validateStackingRule({ size, tier, lowerContainer1, lowerContainer2, currentContainerWeight, upperWeight }) {
  if (tier <= 1) return { valid: true }

  const upperW = Number(upperWeight || currentContainerWeight || 0)

  if (size === 40) {
    if (!lowerContainer1 && !lowerContainer2) {
      return {
        valid: false,
        message: `Tầng dưới (Tier ${tier - 1}) đang trống! Container không thể lơ lửng trên không, bắt buộc phải xếp từ nền bãi (Tier 1) lên.`
      }
    }
    if ((lowerContainer1 && !lowerContainer2) || (!lowerContainer1 && lowerContainer2)) {
      const present = lowerContainer1 || lowerContainer2
      return {
        valid: false,
        message: `Vi phạm góc chịu lực: Không thể đặt container 40ft lên trên chỉ 1 container 20ft (${present.containerNumber || '20ft'}). 4 trụ góc của cont 40ft sẽ bị hẫng lơ lửng gây sập đổ!`
      }
    }
    // Quy tắc an toàn trọng tải: Con nhẹ nằm trên, con nặng nằm dưới
    if (upperW > 0) {
      const w1 = Number(lowerContainer1?.grossWeightKg || lowerContainer1?.weight || lowerContainer1?.vgmWeight || 0)
      const w2 = Number(lowerContainer2?.grossWeightKg || lowerContainer2?.weight || lowerContainer2?.vgmWeight || 0)
      if (w1 > 0 && upperW > w1) {
        return {
          valid: false,
          message: `Vi phạm quy tắc an toàn trọng tải (Nặng nằm dưới, nhẹ nằm trên): Container phía trên (${upperW.toLocaleString('vi-VN')} kg) nặng hơn container đỡ bên dưới (${w1.toLocaleString('vi-VN')} kg). Quy tắc an toàn Cảng Tiên Sa yêu cầu container nặng phải xếp ở tầng dưới và container nhẹ nằm trên để chống sập đổ!`
        }
      }
      if (w2 > 0 && upperW > w2) {
        return {
          valid: false,
          message: `Vi phạm quy tắc an toàn trọng tải (Nặng nằm dưới, nhẹ nằm trên): Container phía trên (${upperW.toLocaleString('vi-VN')} kg) nặng hơn container đỡ bên dưới (${w2.toLocaleString('vi-VN')} kg). Quy tắc an toàn Cảng Tiên Sa yêu cầu container nặng phải xếp ở tầng dưới và container nhẹ nằm trên để chống sập đổ!`
        }
      }
    }
  } else {
    // 20ft
    if (!lowerContainer1) {
      return {
        valid: false,
        message: `Tầng dưới (Tier ${tier - 1}) đang trống! Container bắt buộc phải có container đỡ bên dưới hoặc xếp từ Tier 1.`
      }
    }
    const isLower40 = lowerContainer1.moduleSpan === 2 || Number(lowerContainer1.containerLengthFt || lowerContainer1.size) === 40
    if (isLower40) {
      return {
        valid: false,
        message: `Vi phạm kỹ thuật chất xếp bãi: Không được xếp container 20ft lên trên container 40ft (${lowerContainer1.containerNumber || '40ft'}), vì gù chịu lực giữa của cont 20ft sẽ ấn vào giữa nóc cont 40ft gây bẹp thủng nóc!`
      }
    }
    // Quy tắc an toàn trọng tải: Con nhẹ nằm trên, con nặng nằm dưới
    if (upperW > 0) {
      const lowerW = Number(lowerContainer1?.grossWeightKg || lowerContainer1?.weight || lowerContainer1?.vgmWeight || 0)
      if (lowerW > 0 && upperW > lowerW) {
        return {
          valid: false,
          message: `Vi phạm quy tắc an toàn trọng tải (Nặng nằm dưới, nhẹ nằm trên): Container phía trên (${upperW.toLocaleString('vi-VN')} kg) nặng hơn container đỡ bên dưới (${lowerW.toLocaleString('vi-VN')} kg). Quy tắc an toàn Cảng Tiên Sa yêu cầu container nặng phải xếp ở tầng dưới và container nhẹ nằm trên để chống sập đổ!`
        }
      }
    }
  }

  return { valid: true }
}

/**
 * Tính mật độ bãi & danh sách ô (Bay × Row) đang có container cho toàn bộ block trên bản đồ 2D Tiên Sa.
 * Dùng chung giữa trang Bản Đồ Bãi (/yard) và các modal điều độ (VesselYardAllocationModal, BookingActionModals...).
 */
export function computeBlockDensity(areas = [], inventory = null, localReservations = [], inYardMap = new Map()) {
  if (!inventory?.slots || !Array.isArray(areas) || areas.length === 0) return null
  const pad2 = (n) => String(n).padStart(2, '0')
  const result = {}
  for (const area of areas) {
    const merged = renderableYardSlots(area, getMergedYardSlotsForBlock(area.code, inventory, localReservations, inYardMap))
    const seenContainers = new Set()
    const seenPositions = new Set()
    const occupied = merged.filter((s) => {
      if (s.status !== 'occupied' && s.status !== 'in_yard') return false
      if (!s.containerNumber && !s.containerId) return false
      const container = getContainerKey(s)
      const position = `${s.bay}:${s.row}:${s.tier}`
      if ((container && seenContainers.has(container)) || seenPositions.has(position)) return false
      if (container) seenContainers.add(container)
      seenPositions.add(position)
      return true
    })
    const reserved = merged.filter((s) => s.status === 'reserved')
    const activeSlots = [...occupied, ...reserved]
    const bayModules = Number(area.planning?.bayModules || 0)
    const rows = Number(area.planning?.rows || 1)
    const tiers = Number(area.planning?.tiers || 1)
    const capacityTeu = bayModules * rows * tiers
    const occupiedTeu = occupied.reduce((sum, s) => {
      const span = Number(s.moduleSpan || (isContainer20(s) ? 1 : 2))
      return sum + (span > 0 ? span : 1)
    }, 0)
    const percent = capacityTeu > 0 ? Math.min(100, (occupiedTeu / capacityTeu) * 100) : 0
    const maxEvenBay = Math.max(1, bayModules * 2 - 2)
    const cellMap = new Map()
    const occupiedFootprint = new Set()
    for (const s of activeSlots) {
      const bayNum = Number(s.bay || 1)
      const is40 = bayNum % 2 === 0
      const span = is40 ? 2 : 1
      const startMod = is40
        ? Math.floor(bayNum / 2) - 1
        : Math.floor((bayNum - 1) / 2)
      const endMod = startMod + span
      const rowIdx = Number(s.row) - 1
      const key = `${startMod}:${endMod}:${rowIdx}`
      const isRes = s.status === 'reserved'
      if (!isRes) {
        for (let module = startMod; module < endMod; module += 1) {
          occupiedFootprint.add(`${module}:${rowIdx}`)
        }
      }
      const existing = cellMap.get(key)
      if (existing) {
        existing.tiers += 1
        if (isRes) {
          existing.reservedTiers += 1
          existing.hasReserved = true
        } else {
          existing.occupiedTiers += 1
          existing.hasOccupied = true
        }
      } else {
        cellMap.set(key, {
          startMod,
          endMod,
          rowIdx,
          tiers: 1,
          occupiedTiers: isRes ? 0 : 1,
          reservedTiers: isRes ? 1 : 0,
          hasOccupied: !isRes,
          hasReserved: isRes,
        })
      }
    }
    result[area.code] = {
      count: occupied.length,
      reservedCount: reserved.length,
      totalCount: occupied.length + reserved.length,
      occupiedTeu,
      capacityTeu,
      percent,
      groundOccupiedTeu: occupiedFootprint.size,
      groundCapacityTeu: bayModules * rows,
      groundPercent: bayModules * rows > 0 ? (occupiedFootprint.size / (bayModules * rows)) * 100 : 0,
      firstSlot: `${area.code}.01.01.1`,
      lastSlot: `${area.code}.${pad2(maxEvenBay)}.01.1`,
      cells: Array.from(cellMap.values()),
    }
  }
  return result
}
