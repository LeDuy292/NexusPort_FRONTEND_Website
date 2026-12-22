import { useEffect, useMemo, useRef, useState } from "react";
import referenceLayout from "./tienSaLayout.json";
import operationalPlan from "./operationalPlan.json";
import expressApiClient from "../../services/expressApiClient";
import { yardReservationStore } from "../../services/yardReservationStore";
import { computeBlockDensity, compatibleYardInventory } from "../../services/yardPlanningRules";
import {
  areaPolygon,
  pointInArea,
  cleanDesign,
  roundedPolygon,
  STRAIGHT_ANGLE,
} from "./geometry";
import "./TienSaMap.css";
import { getDensityTheme, formatDensityPercent } from './density';
import { truckColor, truckTitle } from './truckMarkers';

// Cache ngắn 15s dùng chung cho mọi modal/màn hình gọi TienSaMap mà không truyền sẵn blockDensity
let sharedYardSnapshot = null;
let sharedYardFetchedAt = 0;
let sharedYardInFlight = null;
const SHARED_SNAPSHOT_TTL_MS = 15000;

export function invalidateSharedYardSnapshot() {
  sharedYardSnapshot = null;
  sharedYardFetchedAt = 0;
}

function fetchSharedYardSnapshot(force = false) {
  if (!force && sharedYardSnapshot && Date.now() - sharedYardFetchedAt < SHARED_SNAPSHOT_TTL_MS) {
    return Promise.resolve(sharedYardSnapshot);
  }
  if (!sharedYardInFlight) {
    sharedYardInFlight = expressApiClient
      .get("/yard/layout")
      .then((res) => {
        const snap = compatibleYardInventory(res?.data || res, operationalPlan.version);
        if (snap?.slots) {
          sharedYardSnapshot = snap;
          sharedYardFetchedAt = Date.now();
        }
        if (!snap) invalidateSharedYardSnapshot();
        return sharedYardSnapshot;
      })
      .catch(() => sharedYardSnapshot)
      .finally(() => {
        sharedYardInFlight = null;
      });
  }
  return sharedYardInFlight;
}

const points = (polygon) => polygon.map((point) => point.join(",")).join(" ");
const activate = (callback) => (event) => {
  if (["Enter", " "].includes(event.key)) {
    event.preventDefault();
    callback();
  }
};
const facilityNames = {
  "CFS-01": "Kho CFS",
  "CFS-02": "CFS 2",
  OFFICE: "Văn phòng",
  CUSTOMS: "Hải quan",
  WAREHOUSE: "Kho",
  WORKSHOP: "Xưởng",
};

export default function TienSaMap({
  layout = referenceLayout,
  selectedCode,
  onSelectArea,
  navigation,
  operational = false,
  movement,
  highlightBlocks = null,
  blockDensity = null,
  inventory = null,
  autoLoadInventory = true,
  trucks = null,
  routeVehicle = null,
}) {
  const design = useMemo(() => cleanDesign(layout), [layout]);
  const [autoInventory, setAutoInventory] = useState(() => sharedYardSnapshot);
  useEffect(() => {
    if (!autoLoadInventory || blockDensity || inventory) return undefined;
    let active = true;
    fetchSharedYardSnapshot().then((snap) => {
      if (active && snap?.slots) setAutoInventory(snap);
    });
    return () => {
      active = false;
    };
  }, [autoLoadInventory, blockDensity, inventory]);
  const resolvedBlockDensity = useMemo(() => {
    if (blockDensity) return blockDensity;
    const snap = compatibleYardInventory(inventory || (autoLoadInventory ? autoInventory : null), operationalPlan.version);
    if (!snap?.slots) return null;
    return computeBlockDensity(design.areas, snap, yardReservationStore.getReservations());
  }, [autoLoadInventory, blockDensity, inventory, autoInventory, design.areas]);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const viewport = useRef(null),
    drag = useRef(null);
  const drawing = design;
  // Xe không đứng ở ô nào trong bãi thì vẽ ở cổng
  const gateTrucks = (trucks || []).filter((t) => t.stage === 'DONE' || !(t.block && t.bay > 0 && t.row > 0));
  const assignedRoute =
    navigation?.status === "available" &&
    navigation?.map?.terminalPlan?.version === operationalPlan.version
      ? navigation.waypoints
      : [];
  const geometryAngle = -STRAIGHT_ANGLE;
  const upright = (x, y) =>
    geometryAngle ? `rotate(${-geometryAngle} ${x} ${y})` : undefined;
  const frame = { x: 230, y: 240, width: 1580, height: 1040 };
  const view = frame;
  const visibleAreas = drawing.areas;
  const fit = () => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
  };
  const changeZoom = (value) => {
    const next = Math.max(1, Math.min(3, value));
    setZoom(next);
    if (next === 1) setPan({ x: 0, y: 0 });
  };
  const startDrag = (event) => {
    if (
      event.button !== 0 ||
      (onSelectArea && event.target.closest("[data-map-item]"))
    )
      return;
    const box = event.currentTarget.getBoundingClientRect();
    drag.current = {
      x: event.clientX,
      y: event.clientY,
      pan,
      scale: Math.max(
        view.width / zoom / box.width,
        view.height / zoom / box.height,
      ),
    };
    event.currentTarget.setPointerCapture(event.pointerId);
  };
  const moveDrag = (event) => {
    if (!drag.current) return;
    const item = drag.current;
    const dx = (event.clientX - item.x) * item.scale;
    const dy = (event.clientY - item.y) * item.scale;
    const maxPanX = Math.max(350, view.width * (1 - 0.7 / zoom));
    const maxPanY = Math.max(400, view.height * (1 - 0.7 / zoom));
    setPan({
      x: Math.max(-350, Math.min(maxPanX, item.pan.x - dx)),
      y: Math.max(-250, Math.min(maxPanY, item.pan.y - dy)),
    });
  };

  const handleWheelRef = useRef(null);
  handleWheelRef.current = (event) => {
    event.preventDefault();
    if (event.ctrlKey || event.metaKey) {
      const delta = -event.deltaY * 0.002;
      changeZoom(zoom + delta);
    } else {
      const box = viewport.current?.getBoundingClientRect();
      const scale = box ? Math.max(view.width / zoom / box.width, view.height / zoom / box.height) : 1;
      const maxPanX = Math.max(350, view.width * (1 - 0.7 / zoom));
      const maxPanY = Math.max(400, view.height * (1 - 0.7 / zoom));
      setPan((prev) => ({
        x: Math.max(-350, Math.min(maxPanX, prev.x + (event.shiftKey ? event.deltaY : event.deltaX) * scale)),
        y: Math.max(-250, Math.min(maxPanY, prev.y + event.deltaY * scale)),
      }));
    }
  };

  useEffect(() => {
    const el = viewport.current;
    if (!el) return undefined;
    const listener = (event) => handleWheelRef.current?.(event);
    el.addEventListener("wheel", listener, { passive: false });
    return () => el.removeEventListener("wheel", listener);
  }, []);
  return (
    <section className="tien-sa-design-map" aria-label="Mặt bằng cảng Tiên Sa">
      <div className="yard-map-controls">
        <div className="yard-map-view-controls">
          <button
            type="button"
            aria-label="Thu nhỏ bản đồ"
            disabled={zoom === 1}
            onClick={() => changeZoom(zoom - 0.35)}
          >
            −
          </button>
          <span>{Math.round(zoom * 100)}%</span>
          <button
            type="button"
            aria-label="Phóng to bản đồ"
            disabled={zoom === 3}
            onClick={() => changeZoom(zoom + 0.35)}
          >
            +
          </button>
          <button type="button" onClick={fit}>
            Vừa khung
          </button>
          <button
            type="button"
            onClick={() => viewport.current?.requestFullscreen?.()}
          >
            Toàn màn hình
          </button>
        </div>
      </div>
      <div className="yard-layout-legend">
          <>
            <span>
              <i className="reference-key" />
              Block theo sơ đồ
            </span>
            <span>
              <i className="proposed-key" />
              Block bổ sung
            </span>
            {resolvedBlockDensity && <>
              <span><i className="density-low-key" /> Dưới 45%</span>
              <span><i className="density-medium-key" /> Từ 45% đến dưới 90%</span>
              <span><i className="density-high-key" /> Từ 90%</span>
              <span className="yard-density-note">Viền và % tính theo sức chứa tất cả các tầng.</span>
            </>}
            {operational && assignedRoute.length > 0 && (
              <span>● Điểm đầu · Tuyến màu cam đến điểm được phân công</span>
            )}
          </>
      </div>
      <div
        ref={viewport}
        className="yard-layout-viewport can-pan"
      >
        <svg
          className="yard-layout-drawing"
          viewBox={`${view.x + pan.x} ${view.y + pan.y} ${view.width / zoom} ${view.height / zoom}`}
          role="group"
          aria-label="Sơ đồ cảng Tiên Sa"
          onPointerDown={startDrag}
          onPointerMove={moveDrag}
          onPointerUp={() => {
            drag.current = null;
          }}
          onPointerCancel={() => {
            drag.current = null;
          }}
        >
            <g
              data-map-geometry="source"
              transform={geometryAngle ? `rotate(${geometryAngle})` : undefined}
            >
                <path
                  d={roundedPolygon(design.terminal, 9)}
                  fill="#fff"
                  stroke="#b9c6c7"
                  strokeWidth="1.1"
                />
              {design.aprons.map((item) => (
                <path
                  className="yard-apron"
                  key={item.code}
                  d={roundedPolygon(item.polygon, 2)}
                  fill="#eef0e9"
                  stroke="#a4b1ad"
                  strokeWidth="1.3"
                />
              ))}
              {drawing.yardEnclosures.map((item) => (
                <path
                  data-yard-outline={item.code}
                  key={item.code}
                  d={roundedPolygon(item.polygon, 12)}
                  fill="none"
                  stroke="#6c96aa"
                  strokeWidth="1.6"
                />
              ))}
              {drawing.mixedYards.map((item) => (
                <path
                  data-mixed-yard={item.code}
                  key={item.code}
                  d={roundedPolygon(item.polygon, 10)}
                  fill="#f2f3ec"
                  stroke="#a2b1aa"
                  strokeWidth="1.2"
                />
              ))}
              {drawing.roads.map((road) => (
                <g
                  key={road.id}
                  data-circulation-lane={road.id}
                  data-waiting-area={road.queue ? "office" : undefined}
                >
                  {road.polygon ? (
                    <path
                      data-flared-road="office"
                      d={roundedPolygon(road.polygon, 2)}
                      fill="#e1e7e9"
                    />
                  ) : (
                    <polyline
                      points={points(road.points)}
                      fill="none"
                      stroke="#e1e7e9"
                      strokeWidth={road.width}
                      strokeLinejoin="round"
                      strokeLinecap="round"
                    />
                  )}
                  {road.laneDividers ? (
                    road.laneDividers.map((divider, index) => (
                      <polyline
                        key={index}
                        data-lane-divider={index + 1}
                        points={points(divider)}
                        fill="none"
                        stroke="#fff"
                        strokeWidth=".9"
                        strokeDasharray="7 5"
                      />
                    ))
                  ) : road.lanes ? (
                    Array.from({ length: road.lanes - 1 }, (_, i) => {
                      const offset = road.width * ((i + 1) / road.lanes - 0.5);
                      return (
                        <line
                          key={i}
                          data-lane-divider={i + 1}
                          x1={road.points[0][0]}
                          y1={road.points[0][1] + offset}
                          x2={road.points[1][0]}
                          y2={road.points[1][1] + offset}
                          stroke="#fff"
                          strokeWidth=".9"
                          strokeDasharray="7 5"
                        />
                      );
                    })
                  ) : (
                    <polyline
                      points={points(road.points)}
                      fill="none"
                      stroke="#fff"
                      strokeWidth="1"
                      strokeDasharray="5 5"
                      strokeLinejoin="round"
                    />
                  )}
                </g>
              ))}
              {drawing.transferLanes.map((lane) => (
                <g key={lane.id} data-bay-access={lane.id}>
                  <polyline
                    points={points(lane.points)}
                    fill="none"
                    stroke="#e1e7e9"
                    strokeWidth={lane.width}
                    strokeLinecap="butt"
                  />
                  <polyline
                    points={points(lane.points)}
                    fill="none"
                    stroke="#fff"
                    strokeWidth=".65"
                    strokeDasharray="4 5"
                  />
                </g>
              ))}
              {drawing.facilities
                .filter((item) => !item.external)
                .map((facility) => {
                  const shape = areaPolygon(facility),
                    center = shape.reduce(
                      (sum, p) => [
                        sum[0] + p[0] / shape.length,
                        sum[1] + p[1] / shape.length,
                      ],
                      [0, 0],
                    );
                  const name = facilityNames[facility.code];
                  const labelAngle = 90;
                  return (
                    <g
                      key={facility.code}
                      className="yard-building"
                      data-building-code={facility.code}
                    >
                      <polygon
                        points={points(shape)}
                        fill={
                          ["OFFICE", "CUSTOMS", "BUILDING-02"].includes(
                            facility.code,
                          )
                            ? "#edce91"
                            : facility.kind === "power"
                              ? "#9fabb6"
                              : facility.status === "unconfirmed"
                                ? "#f8f8f4"
                                : "#d5e5ee"
                        }
                        stroke="#91a8b2"
                        strokeWidth="1"
                      />
                      {name && (
                        <text
                          transform={`rotate(${labelAngle} ${center.join(" ")})`}
                          x={center[0]}
                          y={center[1] + 4}
                          textAnchor="middle"
                          className="yard-facility-label"
                        >
                          {name}
                        </text>
                      )}
                    </g>
                  );
                })}
              {visibleAreas.map((area) => {
                const shape = areaPolygon(area),
                  center = area.label,
                  proposed = area.geometryStatus === "proposed",
                  active = selectedCode === area.code,
                  movementFrom = movement?.fromBlock === area.code,
                  movementTo = movement?.toBlock === area.code,
                  highlightInfo = highlightBlocks ? highlightBlocks[area.code] : null,
                  isHighlighted = Boolean(highlightInfo),
                  densityInfo = resolvedBlockDensity ? resolvedBlockDensity[area.code] : null,
                  densityTheme = !movementFrom && !movementTo ? getDensityTheme(densityInfo) : null;
                const divisions = area.planning.bayModules,
                  rows = area.planning.rows;
                const activeCells = !movementFrom && !movementTo ? (densityInfo?.cells || []) : [];
                const areaTrucks = trucks ? trucks.filter((t) => t.block === area.code && t.bay > 0 && t.row > 0 && t.row <= rows) : [];
                return (
                  <g
                    key={area.code}
                    className={onSelectArea ? "design-area-hit" : undefined}
                    data-map-item="block"
                    data-area-code={area.code}
                    data-capacity-level={densityTheme?.level}
                    role={onSelectArea ? "button" : undefined}
                    tabIndex={onSelectArea ? 0 : undefined}
                    aria-label={`Block ${area.code}${densityInfo?.count ? `, ${densityInfo.count} container đang lưu bãi` : ""}${densityInfo?.reservedCount ? `, ${densityInfo.reservedCount} container đang đặt chỗ` : ""}${movementFrom ? ', vị trí nguồn' : ''}${movementTo ? ', vị trí đích' : ''}`}
                    aria-pressed={onSelectArea ? active : undefined}
                    onClick={() => onSelectArea?.(area)}
                    onKeyDown={activate(() => onSelectArea?.(area))}
                  >
                    {densityInfo && (
                      <title>
                        {`Block ${area.code} · ${densityInfo.count} cont đang lưu bãi${densityInfo.reservedCount ? ` · ${densityInfo.reservedCount} đang đặt chỗ` : ""} · Sức chứa: ${formatDensityPercent(densityInfo.percent)} (${densityInfo.occupiedTeu}/${densityInfo.capacityTeu} TEU, ${area.planning.tiers} tầng)${densityInfo.groundPercent != null ? ` · Mặt bằng có cont: ${formatDensityPercent(densityInfo.groundPercent)}` : ''}${densityTheme ? ` · ${densityTheme.label}` : ''}`}
                      </title>
                    )}
                    <polygon
                      points={points(shape)}
                      fill={
                        movementFrom
                          ? "#93c5fd"
                          : movementTo
                          ? "#6ee7b7"
                          : isHighlighted
                          ? (active ? "#fde047" : "#fef08a")
                          : (proposed ? "#f1e5cc" : "#dcebe3")
                      }
                      stroke={
                        movementFrom
                          ? "#2563eb"
                          : movementTo
                          ? "#059669"
                          : active
                          ? "#0f172a"
                          : isHighlighted
                          ? "#d97706"
                          : proposed
                          ? "#b8995e"
                          : "#6e9e8a"
                      }
                      strokeWidth={movementFrom || movementTo ? 4 : active ? 3 : isHighlighted ? 2.5 : 1}
                    />
                    {activeCells.map((cell) => {
                      const t0 = cell.startMod / divisions;
                      const t1 = cell.endMod / divisions;
                      const r0 = cell.rowIdx / rows;
                      const r1 = (cell.rowIdx + 1) / rows;
                      const cellShape = [
                        pointInArea(area, t0, r0),
                        pointInArea(area, t0, r1),
                        pointInArea(area, t1, r1),
                        pointInArea(area, t1, r0),
                      ];
                      // Bên trong luôn hiển thị màu bình thường: xanh lá đậm cho cont đang lưu bãi, cam cho cont đang đặt chỗ
                      const cellFill = cell.hasReserved ? "#f97316" : "#15803d";
                      return (
                        <polygon
                          key={`occ-${cell.startMod}-${cell.endMod}-${cell.rowIdx}`}
                          data-density-cell={`${area.code}-${cell.startMod}-${cell.rowIdx}`}
                          data-cell-kind={cell.hasReserved ? "reserved" : "occupied"}
                          points={points(cellShape)}
                          fill={cellFill}
                          opacity="0.94"
                        />
                      );
                    })}
                    {Array.from({ length: rows - 1 }, (_, i) => (
                      <path
                        key={`row-${i}`}
                        d={`M${pointInArea(area, 0, (i + 1) / rows).join(" ")} L${pointInArea(area, 1, (i + 1) / rows).join(" ")}`}
                        stroke={isHighlighted ? "#ca8a04" : proposed ? "#ceb98c" : "#a2c1af"}
                        strokeWidth=".5"
                      />
                    ))}
                    {Array.from({ length: divisions - 1 }, (_, i) => (
                      <path
                        key={`bay-${i}`}
                        d={`M${pointInArea(area, (i + 1) / divisions, 0).join(" ")} L${pointInArea(area, (i + 1) / divisions, 1).join(" ")}`}
                        stroke={isHighlighted ? "#ca8a04" : proposed ? "#ceb98c" : "#a2c1af"}
                        strokeWidth=".5"
                      />
                    ))}
                    {!movementFrom && !movementTo && densityTheme && (densityTheme.level === "high" || densityTheme.level === "medium") && (
                      <polygon
                        data-capacity-warning={densityTheme.level}
                        points={points(shape)}
                        fill="none"
                        stroke={densityTheme.level === "high" ? "#dc2626" : "#eab308"}
                        strokeWidth={densityTheme.level === "high" ? 3.5 : 3}
                        strokeLinejoin="round"
                        pointerEvents="none"
                      />
                    )}
                    {areaTrucks.map((t) => {
                      const is40 = t.bay % 2 === 0;
                      const startMod = is40 ? t.bay / 2 - 1 : (t.bay - 1) / 2;
                      const [cx, cy] = pointInArea(area, (startMod + (is40 ? 1 : 0.5)) / divisions, (t.row - 0.5) / rows);
                      const color = truckColor(t.bookingType);
                      return (
                        <g key={`truck-${t.vehiclePlate}-${t.containerNo}`} data-truck-dot={t.vehiclePlate} pointerEvents="visiblePainted">
                          <title>{truckTitle(t)}</title>
                          <circle cx={cx} cy={cy} r="5" fill="none" stroke={color} strokeWidth="2">
                            <animate attributeName="r" values="5;11" dur="1.6s" repeatCount="indefinite" />
                            <animate attributeName="opacity" values="0.9;0" dur="1.6s" repeatCount="indefinite" />
                          </circle>
                          <circle cx={cx} cy={cy} r="5" fill={color} stroke="#ffffff" strokeWidth="1.5" />
                        </g>
                      );
                    })}
                    <g transform={upright(...center)}>
                      <rect
                        x={center[0] - 16}
                        y={center[1] - 12}
                        width="32"
                        height="24"
                        rx="3"
                        fill={
                          movementFrom
                            ? "#2563eb"
                            : movementTo
                            ? "#059669"
                            : active
                            ? "#173e48"
                            : isHighlighted
                            ? "#b45309"
                            : "#fffffff2"
                        }
                      />
                      <text
                        x={center[0]}
                        y={center[1] + 5}
                        textAnchor="middle"
                        fill={isHighlighted || active || movementFrom || movementTo ? "#ffffff" : undefined}
                        className={`yard-block-label ${active || movementFrom || movementTo ? "active" : ""}`}
                      >
                        {area.code}
                      </text>
                      {densityTheme && <g data-capacity-badge={area.code}>
                        <rect x={center[0] - 22} y={center[1] + 14} width="44" height="16" rx="4" fill={densityTheme.badgeBg} />
                        <text x={center[0]} y={center[1] + 25} textAnchor="middle" fill="#fff" fontSize="9" fontWeight="700">
                          {formatDensityPercent(densityInfo.percent)}
                        </text>
                      </g>}

                      {/* Đánh dấu ĐT (Chuẩn bị đặt) trên Block có container */}
                      {isHighlighted && (
                        <g>
                          <rect
                            x={center[0] - 25}
                            y={center[1] - 30}
                            width="50"
                            height="16"
                            rx="4"
                            fill="#d97706"
                            stroke="#ffffff"
                            strokeWidth="1.2"
                          />
                          <text
                            x={center[0]}
                            y={center[1] - 18}
                            textAnchor="middle"
                            fill="#ffffff"
                            fontSize="8.5"
                            fontWeight="900"
                            fontFamily="monospace"
                          >
                            {highlightInfo?.badgeText || `ĐT (${highlightInfo?.count || 1})`}
                          </text>
                        </g>
                      )}
                    </g>
                  </g>
                );
              })}
              {movement?.fromBlock && movement?.toBlock && movement.fromBlock !== movement.toBlock && (() => {
                const fromArea = visibleAreas.find(a => a.code === movement.fromBlock);
                const toArea = visibleAreas.find(a => a.code === movement.toBlock);
                if (!fromArea || !toArea) return null;
                return (
                  <g data-movement-connector="true">
                    <defs>
                      <marker id="map-movement-arrow" viewBox="0 0 10 10" refX="6" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
                        <path d="M 0 1 L 10 5 L 0 9 z" fill="#2563eb" />
                      </marker>
                    </defs>
                    <line
                      x1={fromArea.label[0]}
                      y1={fromArea.label[1]}
                      x2={toArea.label[0]}
                      y2={toArea.label[1]}
                      stroke="#2563eb"
                      strokeWidth="4"
                      strokeDasharray="8 6"
                      markerEnd="url(#map-movement-arrow)"
                      opacity="0.95"
                    />
                  </g>
                );
              })()}
              {assignedRoute.length > 0 && (
                <g data-assigned-route="true">
                  <polyline
                    points={assignedRoute.map((p) => `${p.x},${p.y}`).join(" ")}
                    fill="none"
                    stroke="#df762f"
                    strokeWidth="5"
                    strokeLinejoin="round"
                  />
                  {/* Vị trí hiện tại của xe (điểm đầu lộ trình) */}
                  <g data-route-vehicle={routeVehicle?.plate || "vehicle"}>
                    {routeVehicle && <title>{truckTitle({ vehiclePlate: routeVehicle.plate, bookingType: routeVehicle.bookingType, containerNo: routeVehicle.containerNo, driverName: routeVehicle.driverName })}</title>}
                    <circle cx={assignedRoute[0].x} cy={assignedRoute[0].y} r="8" fill="none" stroke={truckColor(routeVehicle?.bookingType)} strokeWidth="2.5">
                      <animate attributeName="r" values="8;18" dur="1.6s" repeatCount="indefinite" />
                      <animate attributeName="opacity" values="0.9;0" dur="1.6s" repeatCount="indefinite" />
                    </circle>
                    <circle cx={assignedRoute[0].x} cy={assignedRoute[0].y} r="8" fill={truckColor(routeVehicle?.bookingType)} stroke="#ffffff" strokeWidth="2" />
                    {routeVehicle?.plate && (
                      <text
                        transform={upright(assignedRoute[0].x, assignedRoute[0].y - 14)}
                        x={assignedRoute[0].x}
                        y={assignedRoute[0].y - 14}
                        textAnchor="middle"
                        fontSize="11"
                        fontWeight="800"
                        fill="#0f172a"
                        stroke="#ffffff"
                        strokeWidth="3"
                        paintOrder="stroke"
                      >
                        {routeVehicle.plate}
                      </text>
                    )}
                  </g>
                  <circle
                    cx={assignedRoute.at(-1).x}
                    cy={assignedRoute.at(-1).y}
                    r="7"
                    fill="#df762f"
                  />
                </g>
              )}
              {design.berthLabels.map((item) => (
                <text
                  key={item.label}
                  transform={upright(...item.point)}
                  x={item.point[0]}
                  y={item.point[1]}
                  textAnchor="middle"
                  className="yard-berth-label"
                >
                  {item.label}
                </text>
              ))}
              {drawing.accessPoints.map((gate) => (
                <g key={gate.code}>
                  <path
                    d={`M${gate.x} ${gate.y - gate.width / 2}V${gate.y + gate.width / 2}`}
                    stroke="#876c2c"
                    strokeWidth="4"
                  />
                  <text
                    transform={upright(gate.x - 8, gate.y - 24)}
                    x={gate.x - 8}
                    y={gate.y - 24}
                    textAnchor="end"
                    className="yard-facility-label"
                  >
                    Cổng vào / ra
                  </text>
                </g>
              ))}
              {/* Xe trong cảng chưa đứng ở ô nào (đã nhận/hạ cont xong chờ ra cổng, hoặc chưa xác định ô): chấm cạnh cổng */}
              {gateTrucks.length > 0 && drawing.accessPoints[0] && (() => {
                const gate = drawing.accessPoints[0];
                const shown = gateTrucks.slice(0, 8);
                return (
                  <g data-gate-trucks={gateTrucks.length}>
                    {shown.map((t, i) => {
                      const cx = gate.x - 14 - i * 13;
                      const cy = gate.y + (gate.width || 0) / 2 + 12;
                      const color = truckColor(t.bookingType);
                      return (
                        <g key={`gate-truck-${t.vehiclePlate}-${t.containerNo}`} data-truck-dot={t.vehiclePlate}>
                          <title>{truckTitle(t)}</title>
                          <circle cx={cx} cy={cy} r="5" fill="none" stroke={color} strokeWidth="2">
                            <animate attributeName="r" values="5;11" dur="1.6s" repeatCount="indefinite" />
                            <animate attributeName="opacity" values="0.9;0" dur="1.6s" repeatCount="indefinite" />
                          </circle>
                          <circle cx={cx} cy={cy} r="5" fill={color} stroke="#ffffff" strokeWidth="1.5" />
                        </g>
                      );
                    })}
                    {gateTrucks.length > shown.length && (
                      <text
                        transform={upright(gate.x - 14 - shown.length * 13, gate.y + (gate.width || 0) / 2 + 15)}
                        x={gate.x - 14 - shown.length * 13}
                        y={gate.y + (gate.width || 0) / 2 + 15}
                        textAnchor="end"
                        fontSize="9"
                        fontWeight="800"
                        fill="#334155"
                      >
                        +{gateTrucks.length - shown.length}
                      </text>
                    )}
                  </g>
                );
              })()}
            </g>
        </svg>
      </div>
    </section>
  );
}
