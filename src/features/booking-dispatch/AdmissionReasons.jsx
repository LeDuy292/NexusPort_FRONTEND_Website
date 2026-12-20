export default function AdmissionReasons({ booking }) {
  const reasons = [...new Set([
    ...(booking.coordination?.blockReasons || []),
    ...(booking.coordination?.automaticBlockReasons || []),
  ])]
  if (!reasons.length) return null
  return <div className="arrival-message" role="status" aria-live="polite">
    <strong>Chưa được gọi vào cổng</strong>
    <ul className="list-disc pl-5 mt-2 space-y-1">{reasons.map(reason => <li key={reason}>{reason}</li>)}</ul>
  </div>
}
