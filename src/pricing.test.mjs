import test from 'node:test';
import assert from 'node:assert/strict';
import {validDailySchedule,configuredDateSlotsPrice,configuredDateSlotRate,validAdvancedRates,computeManualTotal,computeTotal} from './pricing.mjs';
const periods=[{start:5,end:15,rate:200},{start:15,end:23,rate:250}];
const date='2026-12-19';
test('approved schedule and boundary rates',()=>{
 assert.equal(validDailySchedule(periods,5,23),true);
 assert.equal(configuredDateSlotRate(300,periods,[],date,14),200);
 assert.equal(configuredDateSlotRate(300,periods,[],date,15),250);
 assert.equal(configuredDateSlotsPrice(300,periods,[],date,[5,14,15]),650);
 assert.equal(configuredDateSlotsPrice(300,periods,[],date,[15,16,22]),750);
});
test('reject gaps, overlaps, duplicates and excess slots',()=>{
 assert.equal(validDailySchedule([{start:5,end:14,rate:200},periods[1]],5,23),false);
 assert.equal(validDailySchedule([{start:5,end:16,rate:200},periods[1]],5,23),false);
 for(const hours of [[5,5],[5,6,7,8],[4],[23]]) assert.ok(Number.isNaN(configuredDateSlotsPrice(300,periods,[],date,hours)));
});
test('date overrides weekly and future; conflicting rules rejected',()=>{
 const rules=[{kind:'future',date:'2026-12-01',start:5,end:23,rate:300},{kind:'weekly',days:[6],start:5,end:23,rate:350},{kind:'date',date,start:5,end:23,rate:400}];
 assert.equal(validAdvancedRates(rules,5,23),true);
 assert.equal(configuredDateSlotRate(200,periods,rules,date,5),400);
 assert.equal(configuredDateSlotRate(200,periods,rules,'2026-12-26',5),350);
 assert.equal(configuredDateSlotRate(200,periods,rules,'2026-12-20',5),300);
 assert.equal(validAdvancedRates([...rules,rules[2]],5,23),false);
});
test('legacy flat rate and exact payment fee',()=>{
 assert.equal(configuredDateSlotsPrice(300,null,[],date,[5,6]),600);
 assert.equal(computeManualTotal(650,{fee_type:'percentage',fee_value:3}),669.5);
});

test('configured fees are applied once to the mixed-rate subtotal',()=>{
 const base=configuredDateSlotsPrice(300,periods,[],date,[14,15,16]);
 for(const [fee_type,fee_value,total] of [['none',0,700],['fixed',15,715],['percentage',2,714],['percentage',3,721],['percentage',5,735]]) {
  assert.equal(computeTotal(base,{fee_type,fee_value}),total);
 }
 assert.equal(computeTotal(base,{isBalance:true}),700);
 for(const method of [{feePct:0.03},{fee_type:'percentage',fee_value:101},{fee_type:'fixed',fee_value:-1},{fee_type:'none',fee_value:1}]) assert.ok(Number.isNaN(computeTotal(base,method)));
});
