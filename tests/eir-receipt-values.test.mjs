import test from 'node:test'
import assert from 'node:assert/strict'
import {receiptWeight,formatReceiptWeight,receiptTime} from '../src/components/Yard/eirReceiptValues.js'
test('unknown and invalid weights stay missing on printed EIR',()=>{
  for(const value of [null,undefined,'','bad',-1])assert.equal(formatReceiptWeight(receiptWeight(value)),'—')
})
test('real database weights are formatted without substituting sample tons',()=>{
  assert.equal(formatReceiptWeight(receiptWeight('18000.00')),'18.000 kg')
  assert.equal(formatReceiptWeight(receiptWeight(0)),'0 kg')
})
test('missing passage timestamps do not become the current Gate Out time',()=>{
  for(const value of [null,undefined,'','invalid'])assert.equal(receiptTime(value),'—')
})
