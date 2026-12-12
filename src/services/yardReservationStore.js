// Shared Yard Reservation Store backed 100% by PostgreSQL (/api/yard-reservations + app_shared_state)
import { remoteStateStore } from './remoteStateStore.js';

const API_BASE = '/api/yard-reservations';
const FREED_SLOTS_KEY = 'yard_freed_slots';

let memoryReservations = [];
let hasSyncedOnce = false;
let isSyncingFromApi = false;
let reservationRead = null;

async function apiRequest(url = '', method = 'GET', body = null) {
  const opts = {
    method,
    headers: {
      'Content-Type': 'application/json',
    },
    credentials: 'include',
    cache: 'no-store',
  };
  if (body) opts.body = JSON.stringify(body);
  const resp = await fetch(`${API_BASE}${url}`, opts);
  if (!resp.ok) {
    const txt = await resp.text();
    throw new Error(`API error ${resp.status}: ${txt}`);
  }
  return resp.status === 204 ? null : resp.json();
}

// Deduplication and stacking validation
function dedupAndValidate(list) {
  const seenContainers = new Set();
  const seenSlots = new Set();
  const deduped = [];

  for (let i = list.length - 1; i >= 0; i--) {
    const item = list[i];
    if (!item || typeof item !== 'object') continue;
    const contKey = (item.containerNo || item.containerId || item.booking?.containerId || '')
      .trim()
      .toUpperCase();
    const block = item.blockCode || item.block || '';
    const slotKey = `${block}-${item.bay}-${item.row}-${item.tier}`;

    if (!contKey && !item.posId && !item.bay) continue;

    let isDuplicate = false;
    if (contKey && contKey !== 'CONT' && contKey !== 'CONT-40') {
      if (seenContainers.has(contKey)) isDuplicate = true;
      else seenContainers.add(contKey);
    }
    if (slotKey && slotKey !== '---') {
      if (seenSlots.has(slotKey)) isDuplicate = true;
      else seenSlots.add(slotKey);
    }
    if (!isDuplicate) deduped.unshift({ ...item });
  }

  // Giữ nguyên tier thực tế (tầng dưới có thể đang có container lưu bãi thực trong yard_slots)
  deduped.forEach((item) => {
    const tier = Math.max(1, Number(item.tier) || 1);
    item.tier = tier;
    if (item.tierCode) item.tierCode = String(tier);
    const padB = String(item.bay).padStart(2, '0');
    const padR = String(item.row).padStart(2, '0');
    const block = item.blockCode || item.block || '';
    if (block && item.bay && item.row) {
      item.slotCode = `${block}.${padB}.${padR}.${tier}`;
      item.posId = `${block}-B${padB}-R${item.row}-T${tier}`;
    }
  });

  return deduped;
}

function filterAccepted(list) {
  return list.filter((item) => {
    const st = String(item.status || '').toLowerCase();
    if (st === 'in_yard' || st === 'occupied') return true;
    if (st === 'pending' || st === 'waiting' || st === 'waitingtransport') return false;
    const appSt = String(item.approvalStatus || item.portApprovalStatus || '').toUpperCase();
    if (appSt === 'PENDING' || appSt === 'PENDING_APPROVAL') return false;
    return true;
  });
}

export const yardReservationStore = {
  // Lấy danh sách từ memory cache đã đồng bộ từ PostgreSQL (tự kéo từ DB nếu chưa sync)
  getReservations: () => {
    try {
      if (typeof window !== 'undefined' && !isSyncingFromApi && !hasSyncedOnce) {
        hasSyncedOnce = true;
        yardReservationStore.getReservationsAsync().catch(() => {});
      }
      return dedupAndValidate(filterAccepted(memoryReservations));
    } catch {
      return [];
    }
  },

  // Synchronous accessor alias
  getReservationsSync: () => {
    return yardReservationStore.getReservations();
  },

  // Async accessor đồng bộ trực tiếp từ Database PostgreSQL
  getReservationsAsync: () => {
    if (reservationRead) return reservationRead;
    reservationRead = (async () => {
      isSyncingFromApi = true;
      hasSyncedOnce = true;
      try {
        const data = await apiRequest('', 'GET');
        const list = Array.isArray(data) ? data : [];
        const validated = dedupAndValidate(filterAccepted(list));
        memoryReservations = validated;
        if (typeof window !== 'undefined') {
          window.dispatchEvent(new CustomEvent('yard-reservation-updated', { detail: { syncFromApi: true } }));
        }
        return validated;
      } catch (err) {
        console.warn('[yardReservationStore] getReservationsAsync warning:', err.message);
        return dedupAndValidate(filterAccepted(memoryReservations));
      } finally {
        isSyncingFromApi = false;
        reservationRead = null;
      }
    })();
    return reservationRead;
  },

  // Lấy vị trí đặt chỗ của 1 container hoặc booking cụ thể
  getReservation: (identifier) => {
    try {
      if (!identifier) return null;
      const key = String(identifier).trim().toUpperCase();
      const list = yardReservationStore.getReservations();
      return (
        list.find((r) => {
          const rCont = (r.containerNo || r.containerId || r.booking?.containerId || '').trim().toUpperCase();
          const rBook = (r.bookingCode || r.booking?.id || r.bookingId || '').trim().toUpperCase();
          if (rCont && (rCont === key || (key.length >= 7 && rCont.includes(key)) || (rCont.length >= 7 && key.includes(rCont)))) {
            return true;
          }
          if (rBook && (rBook === key || rBook.includes(key) || key.includes(rBook))) {
            return true;
          }
          return false;
        }) || null
      );
    } catch {
      return null;
    }
  },

  // Thêm hoặc cập nhật nhiều reservations cùng lúc lên PostgreSQL
  addReservationsBatch: async (reservations = [], options = {}) => {
    if (!Array.isArray(reservations) || reservations.length === 0) return [];
    try {
      const newItems = reservations.map((r) => {
        const contId = (r.containerId || r.containerNo || r.booking?.containerId || '').trim().toUpperCase();
        return {
          ...r,
          containerNo: contId,
          containerId: contId,
          createdAt: r.createdAt || new Date().toISOString(),
        };
      });
      const updated = dedupAndValidate([...memoryReservations, ...newItems]);
      memoryReservations = updated;
      if (!options?.silent && typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('yard-reservation-updated', { detail: { batch: true, count: newItems.length } }));
      }
      await apiRequest('/batch', 'POST', newItems).catch((err) => {
        console.warn('[yardReservationStore] Batch DB write warning:', err.message);
      });
      return updated;
    } catch (e) {
      console.warn('Batch add reservation warning:', e);
      return [];
    }
  },

  // Thêm hoặc cập nhật một reservation lên PostgreSQL
  addReservation: async (reservation, options = {}) => {
    if (!reservation) return null;
    try {
      const contId = (reservation.containerId || reservation.containerNo || reservation.booking?.containerId || '').trim().toUpperCase();
      const newItem = {
        ...reservation,
        containerNo: contId,
        containerId: contId,
        createdAt: reservation.createdAt || new Date().toISOString(),
      };

      // Gỡ khỏi danh sách freedSlots trên DB nếu vị trí này được tái sử dụng
      const newSlotKey = `${newItem.blockCode || newItem.block}-${Number(newItem.bay)}-${Number(newItem.row)}-${Number(newItem.tier)}`;
      const freed = remoteStateStore.get(FREED_SLOTS_KEY, []);
      if (Array.isArray(freed) && freed.includes(newSlotKey)) {
        remoteStateStore.set(FREED_SLOTS_KEY, freed.filter((k) => k !== newSlotKey));
      }

      const updated = dedupAndValidate([...memoryReservations, newItem]);
      memoryReservations = updated;
      if (!options?.silent && typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('yard-reservation-updated', { detail: newItem }));
      }

      try {
        const saved = await apiRequest('', 'POST', newItem);
        return saved || newItem;
      } catch {
        return newItem;
      }
    } catch (err) {
      console.warn('Add reservation error:', err);
      return null;
    }
  },

  // Alias để tương thích an toàn
  saveReservation: async (reservation, options = {}) => {
    return yardReservationStore.addReservation(reservation, options);
  },

  // Giải phóng / Xóa vị trí cũ trên PostgreSQL khi container được đổi chỗ
  freeSlot: (slotData) => {
    if (!slotData) return;
    try {
      const block = String(slotData.blockCode || slotData.block || '').trim().toUpperCase();
      const bay = Number(slotData.bay);
      const row = Number(slotData.row);
      const tier = Number(slotData.tier);
      const contId = String(slotData.containerNo || slotData.containerId || '').trim().toUpperCase();

      const slotKey = block && !Number.isNaN(bay) && !Number.isNaN(row) && !Number.isNaN(tier)
        ? `${block}-${bay}-${row}-${tier}`
        : null;

      if (slotKey) {
        const freed = remoteStateStore.get(FREED_SLOTS_KEY, []);
        const nextFreed = Array.isArray(freed) ? [...freed] : [];
        if (!nextFreed.includes(slotKey)) {
          nextFreed.push(slotKey);
          if (nextFreed.length > 200) nextFreed.splice(0, nextFreed.length - 200);
          remoteStateStore.set(FREED_SLOTS_KEY, nextFreed);
        }
      }

      memoryReservations = memoryReservations.filter((r) => {
        const rBlock = String(r.blockCode || r.block || '').trim().toUpperCase();
        const rBay = Number(r.bay);
        const rRow = Number(r.row);
        const rTier = Number(r.tier);
        const rCont = String(r.containerNo || r.containerId || '').trim().toUpperCase();

        if (slotKey && rBlock === block && rBay === bay && rRow === row && rTier === tier) {
          return false;
        }
        if (contId && contId !== 'CONT' && contId !== 'CONT-40' && rCont === contId) {
          return false;
        }
        return true;
      });

      const params = new URLSearchParams();
      if (block) params.set('blockCode', block);
      if (!Number.isNaN(bay)) params.set('bay', String(bay));
      if (!Number.isNaN(row)) params.set('row', String(row));
      if (!Number.isNaN(tier)) params.set('tier', String(tier));
      if (contId) params.set('containerId', contId);
      apiRequest(`/slot?${params.toString()}`, 'DELETE').catch(() => null);

      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('yard-reservation-updated', {
          detail: { freedSlot: slotKey, containerId: contId },
        }));
      }
    } catch (err) {
      console.warn('Lỗi freeSlot trong yardReservationStore:', err);
    }
  },

  // Lấy danh sách các slot đã giải phóng từ PostgreSQL cache
  getFreedSlots: () => {
    const freed = remoteStateStore.get(FREED_SLOTS_KEY, []);
    return Array.isArray(freed) ? freed : [];
  },

  // Xóa một reservation dựa trên posId
  removeReservation: async (posId) => {
    try {
      memoryReservations = memoryReservations.filter((r) => r.posId !== posId);
      if (typeof window !== 'undefined') {
        window.dispatchEvent(
          new CustomEvent('yard-reservation-updated', { detail: { posId, removed: true } })
        );
      }
      await apiRequest(`/${encodeURIComponent(posId)}`, 'DELETE').catch(() => null);
    } catch (err) {
      console.error('Failed to remove reservation', err);
    }
  },

  // Xoá toàn bộ vị trí đã lưu của một container cụ thể
  clearContainerReservation: async (containerId) => {
    try {
      const key = (containerId || '').trim().toUpperCase();
      if (!key) return;
      memoryReservations = memoryReservations.filter((r) => {
        const rCont = (r.containerId || r.containerNo || r.booking?.containerId || '')
          .trim()
          .toUpperCase();
        return rCont !== key;
      });
      if (typeof window !== 'undefined') {
        window.dispatchEvent(
          new CustomEvent('yard-reservation-updated', { detail: { clearedContainer: key } })
        );
      }
      await apiRequest(`/container/${encodeURIComponent(key)}`, 'DELETE').catch(() => null);
    } catch (err) {
      console.error('Failed to clear container reservation', err);
    }
  },

  // Xóa toàn bộ vị trí bãi trên PostgreSQL
  clearAll: async () => {
    try {
      memoryReservations = [];
      remoteStateStore.remove(FREED_SLOTS_KEY);
      if (typeof window !== 'undefined') {
        window.dispatchEvent(
          new CustomEvent('yard-reservation-updated', { detail: { allCleared: true } })
        );
      }
      await apiRequest('', 'DELETE').catch(() => null);
    } catch (err) {
      console.error('Failed to clear all reservations', err);
    }
  },
};

// Khởi tạo: Tự động kéo toàn bộ vị trí bãi từ Database PostgreSQL deploy về
if (typeof window !== 'undefined') {
  yardReservationStore.getReservationsAsync().catch(() => {});
}
