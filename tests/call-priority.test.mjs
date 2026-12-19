import test from 'node:test'
import assert from 'node:assert/strict'
import { callState, compareCalls } from '../src/features/terminal-operations/callPriority.js'
const base={key:'a',berth:'TS-01',arrived:false,departed:false,imports:[],counts:{imports:2,allocated:2,exports:2,loaded:0,excluded:0}}
test('ready arrival and departure precede waiting calls; departed vessels come last',()=>{
 const departed={...base,key:'departed',departed:true,arrived:true}
 const waiting={...base,key:'waiting',counts:{...base.counts,allocated:0}}
 assert.equal(callState({...base,berth:undefined},false).label,'Sẵn sàng cập cảng')
 assert.equal([departed,waiting,base].sort((a,b)=>compareCalls(a,b,false))[0],base)
 const ready={...base,key:'ready',arrived:true,counts:{...base.counts,loaded:2}}
 assert.equal(callState(ready,true).label,'Sẵn sàng rời cảng')
 const list=[departed,base,ready].sort((a,b)=>compareCalls(a,b,true))
 assert.deepEqual(list.map(c=>c.key),['ready','a','departed'])
 assert.notEqual(callState({...ready,imports:[{dischargeStatus:'PLANNED'}]},true).status,'DEPARTURE_READY')
 assert.notEqual(callState({...ready,counts:{...ready.counts,exports:0,loaded:0}},true).status,'DEPARTURE_READY')
})
