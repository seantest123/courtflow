import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const source=readFileSync(new URL("../../src/App.jsx",import.meta.url),"utf8");
const component=source.slice(source.indexOf("function ManualPaymentResume"),source.indexOf("function validateReservationList"));
const block=component.slice(component.indexOf("  const cancelBlocked="),component.indexOf("  if(submitted)return"));
assert.ok(block.includes("async function cancelUnpaid"));
assert.ok(component.includes("disabled={cancelBlocked} onClick={cancelUnpaid}"));
assert.ok(source.includes("setRows(prev=>prev.filter(r=>r.groupId!==row.groupId));onAvailabilityChanged?.();"));
async function check(opts,expectedCalls,expectedDone,expectedUncertain=false){
  const state={busy:false,submitted:false,uncertain:false,file:null,reference:"",reservationStatus:null,details:null,expiresAt:NaN,remaining:0,lock:{current:false},paymentId:"fixture",...opts};
  let calls=0,done=0,uncertain=false;
  const window={confirm:()=>opts.confirm!==false};
  const supabase={functions:{invoke:async(name,payload)=>{
    calls++;assert.equal(name,"berry-cancel-unpaid");assert.deepEqual(payload.body,{paymentId:"fixture",noFundsTransferred:true});
    return opts.response??{data:{success:true,status:"cancelled"}};
  }}};
  const build=new Function(...Object.keys(state),"window","supabase","setBusy","setError","setUncertain","setDetails","onCancelled",block+"\nreturn {cancelBlocked,cancelUnpaid};");
  const handler=build(...Object.values(state),window,supabase,()=>{},()=>{},v=>{uncertain=v;},()=>{},()=>{done++;});
  await handler.cancelUnpaid();
  assert.equal(calls,expectedCalls);
  assert.equal(done,expectedDone);
  assert.equal(uncertain,expectedUncertain);
}
const cases=[
 ["unopened",{},1,1],["decline",{confirm:false},0,0],["busy",{busy:true},0,0],
 ["locked",{lock:{current:true}},0,0],["submitted",{submitted:true},0,0],
 ["uncertain",{uncertain:true},0,0],["receipt",{file:{}},0,0],["reference",{reference:"123"},0,0],
 ["awaiting verification",{reservationStatus:"awaiting_verification"},0,0],["confirmed",{reservationStatus:"confirmed"},0,0],
 ["expired",{reservationStatus:"expired"},0,0],
 ["known valid",{reservationStatus:"awaiting_payment",details:{},expiresAt:Date.now()+60000,remaining:60},1,1],
 ["known expired",{reservationStatus:"awaiting_payment",details:{},expiresAt:Date.now()-1,remaining:0},0,0],
 ["invalid deadline",{details:{},remaining:60},0,0],
 ["server rejection",{response:{error:"conflict"}},1,0,true],
 ["ambiguous result",{response:{data:{success:true,status:"awaiting_verification"}}},1,0,true]
];
for(const [name,...args] of cases){await check(...args);console.log("PASS",name);}
console.log(cases.length+" cancellation handler cases passed");
