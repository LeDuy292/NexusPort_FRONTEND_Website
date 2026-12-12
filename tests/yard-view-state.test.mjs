import test from 'node:test'
import assert from 'node:assert/strict'
import { readYardView, writeYardView } from '../src/features/yard-design/yardViewState.js'
const areas=[{code:'C10',planning:{bayModules:29,rows:6,tiers:4}}]
test('yard block, cell, tier and size survive a URL round trip',()=>{
  const params=writeYardView(new URLSearchParams('from=A01.02.01.1&container=BOX1'), 'C10', {module:4,row:3,tier:2,size:20})
  assert.deepEqual(readYardView(new URLSearchParams(params.toString()),areas),{block:'C10',selection:{module:4,row:3,tier:2,size:20}})
  assert.equal(params.get('from'),'A01.02.01.1')
  const back=writeYardView(params,null)
  assert.equal(back.get('container'),'BOX1');assert.equal(back.has('block'),false);assert.equal(back.has('tier'),false)
  assert.equal(readYardView(back,areas),null)
})
test('invalid links safely fall back within the actual block layout',()=>{
  assert.equal(readYardView(new URLSearchParams('block=UNKNOWN'),areas),null)
  assert.deepEqual(readYardView(new URLSearchParams('block=c10'),areas),{block:'C10',selection:null})
  assert.deepEqual(readYardView(new URLSearchParams('block=C10&module=999&row=-1&tier=NaN&size=unknown'),areas),{block:'C10',selection:{module:0,row:1,tier:1,size:40}})
})
