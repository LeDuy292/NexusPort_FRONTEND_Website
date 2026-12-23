// Relocation selects an existing, configured physical envelope. Empty drawing
// cells and alternative 20ft/40ft addresses are not interchangeable DB slots.
export function relocationSlotAtModule(slots, block, module, row, tier, size) {
  return slots.find(slot => {
    if (!slot.id || String(slot.block || slot.blockCode).toUpperCase() !== String(block).toUpperCase()) return false
    if (Number(slot.row) !== Number(row) || Number(slot.tier) !== Number(tier)) return false
    const length = Number(slot.containerLengthFt) || (Number(slot.bay) % 2 === 0 ? 40 : 20)
    const start = Math.floor((Number(slot.bay) - 1) / 2)
    return length === size && module >= start && module < start + (size === 40 ? 2 : 1)
  }) || null
}
