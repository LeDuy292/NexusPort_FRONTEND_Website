export const journeySteps = [
  ['Sẵn sàng', 'Tài xế xác nhận đến khu chờ, sẵn sàng và nhận lệnh vào còn hạn.'],
  ['Cổng vào', 'Cổng quét biển số, đối soát khai báo và lệnh vào trước khi mở cổng.'],
  ['Đến điểm giao nhận', 'Tài xế xác nhận khi đến đúng vị trí được phân công.'],
  ['Giao nhận container', 'Nhân viên bãi xác nhận tác nghiệp. Tài xế kiểm tra và xác nhận bàn giao.'],
  ['Đến cổng ra', 'Đủ container của cùng booking đã hoàn tất. Tài xế đi theo tuyến tới cổng ra.'],
  ['Qua cổng ra', 'Cổng ra quét biển số và kiểm tra cùng booking, lượt vào và toàn bộ xác nhận container.'],
  ['Hoàn thành', 'Xe đã được ghi nhận ra khỏi bãi; sức chứa được giải phóng cho xe tiếp theo.'],
]
export function journeyStep(booking, route) {
  const journey = route?.journey
  if (journey?.phase === 'exited' || journey?.gateOutAt || booking?.group === 'exited') return 6
  if (journey?.phase === 'ready_for_gate_out') return route.navigation?.origin?.gateCode === journey.exitGateCode ? 5 : 4
  if (journey?.phase === 'at_yard') return 3
  if (route?.gateTransactionId || booking?.group === 'inside') return 2
  return booking?.gateEntryOrder?.status === 'active' ? 1 : 0
}
