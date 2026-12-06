import { formatYardPosition } from '../../utils/yardPosition.js'

export const padPosition = value => String(value).padStart(2,'0')
export function slotHasContent(slot){
 return Boolean(slot&&slot.status!=='empty'&&(['reserved','occupied','in_yard'].includes(slot.status)||slot.containerNumber||slot.reservedContainerNumber||slot.tag))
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
