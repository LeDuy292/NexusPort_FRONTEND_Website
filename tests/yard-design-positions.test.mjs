import {test} from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import {cleanDesign,MODULE_PITCH} from '../src/features/yard-design/geometry.js'
import {slotAddress,slotCoveringModule,renderedSlotCoveringModule,isSelectedYardSlot} from '../src/features/yard-design/positions.js'
const layout=cleanDesign(JSON.parse(fs.readFileSync(new URL('../src/features/yard-design/tienSaLayout.json',import.meta.url))))

test('selecting one container never highlights another row or tier with the same module start',()=>{
 const selected={bay:1,row:2,tier:1,moduleStart:1,status:'reserved',containerNumber:'NXPU6100048'}
 assert.equal(isSelectedYardSlot(selected,selected,2,1),true)
 for(const other of [{...selected,row:1},{...selected,row:3},{...selected,tier:2},{...selected,bay:2}]){
  assert.equal(isSelectedYardSlot(other,selected,2,1),false)
 }
})

test('a rendered empty cell cannot borrow details from a hidden overlapping reservation',()=>{
 const twenty={bay:1,row:2,tier:1,status:'reserved',containerNumber:'NXPU6100048'}
 const forty={bay:2,row:2,tier:1,status:'reserved',containerNumber:'EGSU5303027'}
 const slots=[twenty,forty]
 assert.equal(renderedSlotCoveringModule(slots,0,2,1),twenty)
 assert.equal(renderedSlotCoveringModule(slots,1,2,1),null)
 assert.equal(renderedSlotCoveringModule(slots,0,1,1),null)
 assert.equal(renderedSlotCoveringModule(slots,0,2,2),null)
 // After removing the overlapping 20ft reservation, both halves resolve to the 40ft container.
 for(const module of [0,1])assert.equal(renderedSlotCoveringModule([forty],module,2,1),forty)
 assert.equal(renderedSlotCoveringModule([{...forty,status:'empty'}],0,2,1),null)
})

test('live footprints select every covered module, including the 45ft clearance envelope',()=>{
 const slot={id:'45ft',moduleStart:5,moduleSpan:4,row:1,tier:1,bay:12,containerLengthFt:45}
 for(const index of [4,5,6,7])assert.equal(slotCoveringModule([slot],index,1,1),slot)
 for(const index of [3,8])assert.equal(slotCoveringModule([slot],index,1,1),null)
 assert.equal(slotCoveringModule([slot],4,2,1),null)
 assert.equal(slotCoveringModule([slot],4,1,2),null)
})
test('user length counts drive proportional block geometry and distinguish estimates',()=>{
 for(const area of layout.areas){
  const count=area.sector==='A'?[29,27,24,20][Number(area.code.slice(1))-1]:area.sector==='B'?28:area.sector==='C'?29:area.sector==='D'?16:null
  if(count!==null){assert.equal(area.planning.bayModules,count);assert.equal(area.planning.lengthBasis,'user-count')}
  else{assert.equal(area.planning.lengthBasis,'estimated');assert.ok(area.planning.bayModules>0)}
  assert.equal(area.height,area.planning.bayModules*MODULE_PITCH)
 }
})
test('20ft addresses and 40ft paired modules respect block, row and tier limits',()=>{
 const area=layout.areas.find(a=>a.code==='A01')
 assert.equal(slotAddress(area,28,4,3,20).code,'A01.57.04.3')
 assert.deepEqual(slotAddress(area,27,4,3,40),{bay:56,row:4,tier:3,code:'A01.56.04.3',modules:[55,57]})
 for(const args of [[28,1,1,40],[29,1,1,20],[-1,1,1,20],[0,7,1,20],[0,1,5,20],[0,0,1,20],[0,1,0,20],[0,1,1,45]])assert.equal(slotAddress(area,...args),null)
})
