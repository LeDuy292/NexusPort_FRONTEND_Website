import test from 'node:test'
import assert from 'node:assert/strict'
import { dischargePlansForCall, belongsToCall } from '../src/features/terminal-operations/scopedDischarge.js'
import { pageWindow } from '../src/features/terminal-operations/pageWindow.js'

test('export-only call never opens an unrelated discharge plan', () => {
  assert.deepEqual(dischargePlansForCall({ imports: [], manifestIds: ['export-manifest'] }), [])
  assert.deepEqual(dischargePlansForCall({ imports: [], importManifestIds: [], manifestIds: ['export-manifest'] }), [])
  assert.equal(belongsToCall({ vesselName: 'OTHER', voyageNumber: '001', direction: 'IMPORT' }, {vesselName:'SHIP',voyageNumber:'001'}), false)
  assert.equal(belongsToCall({ vesselName: 'SHIP', voyageNumber: '001', direction: 'EXPORT' }, {vesselName:'SHIP',voyageNumber:'001'}), false)
})
test('discharge keeps each source manifest and import container in the selected call', () => {
  const call = { vesselName:'SHIP',voyageNumber:'001E',berth:'TS-01',importManifestIds:['mi1','mi2'],
    imports:[{containerNumber:'IMPORT1',manifestId:'mi1',grossWeightKg:2500},{containerNumber:'IMPORT2',manifestId:'mi2',reservedSlot:'A01-01-01-1',dischargeStatus:'IN_YARD'}],
    exports:[{containerNumber:'EXPORT1',manifestId:'me'}] }
  const plans = dischargePlansForCall(call)
  assert.deepEqual(plans.map(p => p.containers.map(c => c.containerNumber)), [['IMPORT1'],['IMPORT2']])
  assert.equal(plans[1].inYardCount,1)
  assert.equal(belongsToCall(plans[0],call),true)
  assert.equal(belongsToCall({vesselName:' ship ',voyageNumber:'001e'},call),true)
})
test('pagination retains every row once and clamps after filtering', () => {
  const all=Array.from({length:23},(_,i)=>i)
  const pages=[1,2,3].flatMap(page=>{const {start,end}=pageWindow(all.length,10,page);return all.slice(start,end)})
  assert.deepEqual(pages,all)
  assert.deepEqual(pageWindow(3,10,3),{current:1,pages:1,start:0,end:3})
  assert.deepEqual(pageWindow(12,5,3),{current:3,pages:3,start:10,end:12})
  assert.deepEqual(pageWindow(0,10,4),{current:1,pages:1,start:0,end:0})
})
