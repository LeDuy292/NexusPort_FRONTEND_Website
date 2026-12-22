// Chấm xe đang trong cảng trên sơ đồ bãi: xanh dương = xe lấy cont (chiều nhập), tím = xe hạ cont (chiều xuất)
export const isDropoffTruck = (t) => String(t?.bookingType || '').toLowerCase() === 'dropoff'
export const truckColor = (bookingType) => (String(bookingType || '').toLowerCase() === 'dropoff' ? '#7c3aed' : '#2563eb')
export const truckPosition = (t) => (t?.block && t?.bay && t?.row
  ? `${t.block}.${String(t.bay).padStart(2, '0')}.${String(t.row).padStart(2, '0')}.${t.tier || 1}`
  : '')
export const truckTitle = (t) => `Xe ${t.vehiclePlate}${t.driverName ? ` · ${t.driverName}` : ''} · ${isDropoffTruck(t) ? 'hạ' : 'lấy'} cont ${t.containerNo || '—'}${truckPosition(t) ? ` tại ${truckPosition(t)}` : ''}`
