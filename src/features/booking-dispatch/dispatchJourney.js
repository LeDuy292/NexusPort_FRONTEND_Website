export const journeySteps = [
  ['Sẵn sàng', 'Tài xế xác nhận đến khu chờ, sẵn sàng và nhận lệnh vào còn hạn.'],
  ['Check in', 'Cổng vào quét biển số, đối soát khai báo và lệnh vào để xác nhận xe vào cảng.'],
  ['Đến điểm giao nhận', 'Tài xế xác nhận khi đến đúng vị trí được phân công.'],
  ['Giao nhận container', 'Nhân viên bãi xác nhận tác nghiệp. Tài xế kiểm tra và xác nhận bàn giao.'],
  ['Check out', 'Sau khi hoàn tất giao nhận container, tài xế đến cổng ra. Cổng đối soát booking, lượt vào và xác nhận xe rời cảng.'],
  ['Hoàn thành', 'Xe đã rời cảng và chuyến đã hoàn tất.'],
]
export function journeyStep(booking, route) {
  const journey = route?.journey
  if (journey?.phase === 'exited' || journey?.gateOutAt || booking?.group === 'exited') return 5
  if (journey?.phase === 'ready_for_gate_out') return 4
  if (journey?.phase === 'at_yard') return 3
  if (route?.gateTransactionId || booking?.group === 'inside') return 2
  return booking?.gateEntryOrder?.status === 'active' ? 1 : 0
}
