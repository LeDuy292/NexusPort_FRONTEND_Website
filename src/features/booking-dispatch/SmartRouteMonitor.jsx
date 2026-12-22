import SmartYardMap from '../../components/Yard/SmartYardMap'
import TienSaMap from '../yard-design/TienSaMap'
import { planYardRoute } from '../yard-design/resolveYardRoute'
import { routeDestination, routePhaseLabel } from '../../utils/smartRoutePresentation'
import '../../pages/Driver/DriverSmartRoute.css'
import './SmartRouteMonitor.css'

export function SmartRouteDetail({ selected, error }) {
  return <div className="yard-monitor-detail"><div className="yard-monitor-heading"><div><strong>{routeDestination(selected)}</strong><p>{selected.truckPlate} · {selected.driverName}</p><p>{routePhaseLabel[selected.journey?.phase]} · {selected.containerNumber} · Vào {selected.gateCode}{selected.operation ? ` · Lệnh ${selected.operation.taskCode || selected.operation.id.slice(0, 8)}` : ''}</p></div></div>
        {!error && <SmartYardMap navigation={selected.navigation} target={selected.target} label={`Lộ trình của xe ${selected.truckPlate || selected.containerNumber}`}
          vehicle={{ plate: selected.truckPlate, bookingType: selected.bookingType, containerNo: selected.containerNumber, driverName: selected.driverName }} />}
        {selected.navigation?.status !== 'available' && selected.navigation?.message && selected.journey?.phase !== 'exited' && <div role="status" className="smart-route-alert">{selected.navigation.message}</div>}
      </div>
}

const SLOT_CODE = /^([A-Z][0-9]{2})[._-]0*([0-9]+)[._-]0*([0-9]+)[._-]0*([0-9]+)$/i

/** Lộ trình dự kiến cho xe chưa vào cổng: từ cổng vào đến ô bãi ghi trên booking. */
export function PlannedRouteDetail({ booking }) {
  const match = SLOT_CODE.exec(String(booking?.description || '').trim())
  if (!match) return null
  const [, block, bay, row, tier] = match
  const target = { type: 'slot', location: booking.description, block: block.toUpperCase(), bay: Number(bay), row: Number(row), tier: Number(tier), source: 'reservation' }
  const navigation = planYardRoute(target)
  const plate = booking.truckPlate || ''
  return <div className="yard-monitor-detail"><div className="yard-monitor-heading"><div><strong>Lộ trình dự kiến · {booking.description}</strong>
    <p>{plate || 'Chưa gán xe'} · {booking.driverName || 'Chưa gán tài xế'}</p><p>Từ cổng vào đến vị trí bãi, xe chưa vào cổng</p></div></div>
    <div className="yard-design-preview" aria-label={`Lộ trình dự kiến của xe ${plate}`}>
      <TienSaMap navigation={navigation} operational routeVehicle={{ plate, bookingType: booking.bookingType, containerNo: booking.containers?.[0]?.containerNo, driverName: booking.driverName }} />
    </div>
    {navigation.status !== 'available' && <div role="status" className="smart-route-alert">{navigation.message}</div>}
  </div>
}
