import { formatYardPosition } from '../../utils/yardPosition.js'

export const padPosition = value => String(value).padStart(2,'0')
export function slotHasContent(slot){
 return Boolean(slot&&slot.status!=='empty'&&(['reserved','occupied','in_yard'].includes(slot.status)||slot.containerNumber||slot.reservedContainerNumber||slot.tag))
}
// Overview and detail must use the same physical bounds and left-to-right packing.
// Never move an out-of-bounds historical position onto an edge cell.
export function renderableYardSlots(area, slots = []) {
 const {bayModules, rows, tiers} = area.planning
 const valid = slots.filter(slot => {
  const bay = Number(slot.bay), row = Number(slot.row), tier = Number(slot.tier)
  const start = Math.floor((bay - 1) / 2), span = bay % 2 === 0 ? 2 : 1
  return slotHasContent(slot) && (slot.blockCode || slot.block) === area.code &&
   [bay, row, tier].every(Number.isInteger) && bay > 0 && start >= 0 && start + span <= bayModules &&
   row >= 1 && row <= rows && tier >= 1 && tier <= tiers
 })
 const rendered = new Set()
 for (let row = 1; row <= rows; row++) {
  for (let tier = 1; tier <= tiers; tier++) {
   for (let index = 0; index < bayModules;) {
    const slot = valid.find(s => Number(s.row) === row && Number(s.tier) === tier && Math.floor((Number(s.bay) - 1) / 2) === index)
    if (slot) rendered.add(slot)
    index += slot && Number(slot.bay) % 2 === 0 ? 2 : 1
   }
  }
 }
 return valid.filter(slot => rendered.has(slot))
}
// Match the grid's left-to-right packing. Hidden overlapping records must not
// supply details for a cell that is rendered empty.
export function renderedSlotCoveringModule(slots,moduleIndex,row,tier){
 for(let index=0;index<=moduleIndex;){
  const slot=slots?.find(s=>slotHasContent(s)&&Number(s.row)===Number(row)&&Number(s.tier)===Number(tier)&&
   (Number(s.bay)%2===0?Number(s.bay)/2-1:(Number(s.bay)-1)/2)===index)
  const span=slot&&Number(slot.bay)%2===0?2:1
  if(index+span>moduleIndex)return slot||null
  index+=span
 }
 return null
}
export function isSelectedYardSlot(slot,activeSlot,row,tier){
 return Boolean(slot&&activeSlot&&Number(slot.row)===Number(row)&&Number(slot.tier)===Number(tier)&&
  Number(slot.bay)===Number(activeSlot.bay)&&Number(slot.row)===Number(activeSlot.row)&&Number(slot.tier)===Number(activeSlot.tier))
}
export function slotCoveringModule(slots,moduleIndex,row,tier){
 return slots?.find(slot=>slot.row===row&&slot.tier===tier&&Number.isInteger(slot.moduleStart)&&Number.isInteger(slot.moduleSpan)&&moduleIndex>=slot.moduleStart-1&&moduleIndex<slot.moduleStart-1+slot.moduleSpan)||null
}
export function slotAddress(area,moduleIndex,row,tier,size=20){
 const {bayModules,rows,tiers}=area.planning
 if(![20,40].includes(size)||![moduleIndex,row,tier].every(Number.isInteger)||moduleIndex<0||moduleIndex+(size===40?2:1)>bayModules||row<1||row>rows||tier<1||tier>tiers)return null
 const bay=moduleIndex*2+(size===40?2:1)
 return {bay,row,tier,code:formatYardPosition(area.code,bay,row,tier),modules:size===40?[moduleIndex*2+1,moduleIndex*2+3]:[moduleIndex*2+1]}
}
