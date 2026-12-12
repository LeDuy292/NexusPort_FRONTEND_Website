const norm = value => String(value || '').trim().toUpperCase().replace(/\s+/g, ' ')
export const isImportPlan = plan => {
  const direction = norm(plan.direction)
  return direction ? !['EXPORT', 'XUẤT KHẨU'].includes(direction) : !norm(plan.voyageNumber).endsWith('E')
}
export const belongsToCall = (plan, call) => isImportPlan({ ...plan, direction: plan.direction || 'IMPORT' }) &&
  norm(plan.vesselName) === norm(call.vesselName) && norm(plan.voyageNumber) === norm(call.voyageNumber)

// Reuse the call already fetched by the wrapper; never ask for all port manifests
// to render one vessel. The original discharge API still handles every action.
export function dischargePlansForCall(call) {
  const ids = call.importManifestIds || [...new Set(call.imports.map(c => c.manifestId).filter(Boolean))]
  return ids.map(manifestId => {
    const containers = call.imports.filter(c => c.manifestId === manifestId).map(c => ({
      ...c, reservedSlot: c.reservedSlot || c.yardSlot || c.allocatedSlot || null,
      isReefer: Boolean(c.isReefer) || /RF|RH|R[01]/.test(c.isoType || ''),
      dischargeStatus: c.dischargeStatus || 'PLANNED',
    }))
    const allocatedCount = containers.filter(c => c.reservedSlot).length
    return { manifestId, vesselName: call.vesselName, voyageNumber: call.voyageNumber,
      direction: 'IMPORT', berthCode: call.berth || 'B-01', containers,
      totalContainers: containers.length, reeferCount: containers.filter(c => c.isReefer).length,
      totalWeightKg: containers.reduce((sum, c) => sum + Number(c.grossWeightKg || 0), 0),
      allocatedCount, isPreAllocated: allocatedCount > 0,
      inYardCount: containers.filter(c => c.dischargeStatus === 'IN_YARD').length,
      dischargedCount: containers.filter(c => ['DISCHARGED', 'IN_YARD'].includes(c.dischargeStatus)).length,
    }
  })
}
