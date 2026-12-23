import TienSaMap from "../../features/yard-design/TienSaMap";
import { useMemo } from "react";
import { resolveYardRoute } from "../../features/yard-design/resolveYardRoute";
import "../../features/yard-design/YardDesignPreview.css";
export default function SmartYardMap({
  navigation,
  target,
  label = "Sơ đồ đường nội bộ bãi",
  vehicle = null,
}) {
  const current = useMemo(() => resolveYardRoute(navigation, target), [navigation, target]);
  return (
    <div className="yard-design-preview" aria-label={label}>
      {navigation?.status === "available" && current?.status !== "available" && (
          <p role="status">
            {current?.message}
          </p>
        )}
      <TienSaMap navigation={current} operational routeVehicle={vehicle} />
    </div>
  );
}
