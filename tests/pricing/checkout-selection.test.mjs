import assert from "node:assert/strict";
import {selectionLocked,toggleDraftSlot} from "../../src/booking-selection.mjs";
import {configuredBasePrice,computeManualTotal} from "../../src/pricing.mjs";
const basic={panelOpen:true,step:"details",processing:false,reservationUncertain:false,balanceUncertain:false,checkoutManualPaymentId:null,holdDeadline:null};
assert.equal(selectionLocked(basic),false);
assert.equal(selectionLocked({...basic,panelOpen:false}),false);
assert.equal(selectionLocked({...basic,panelOpen:false,processing:true}),true);
for(const step of ["manual","qr","confirm"])assert.equal(selectionLocked({...basic,step}),true);
for(const key of ["processing","reservationUncertain","balanceUncertain","checkoutManualPaymentId","holdDeadline"])assert.equal(selectionLocked({...basic,[key]:true}),true);
const slots=[10,12,14,16].map(hour=>({id:String(hour),hour}));
const one=toggleDraftSlot([],slots[0]),two=toggleDraftSlot(one,slots[1]),three=toggleDraftSlot(two,slots[2]);
assert.equal(three.length,3);
assert.equal(toggleDraftSlot(three,slots[3]),three);
assert.deepEqual(toggleDraftSlot(three,slots[1]).map(s=>s.hour),[10,14]);
assert.deepEqual(toggleDraftSlot(one,slots[0]),[]);
for(const [draft,expected] of [[one,300],[two,600],[three,900]]){const base=configuredBasePrice(300,draft.length);assert.equal(base,expected);assert.equal(computeManualTotal(base,{fee_type:"none",fee_value:0}),expected);}
console.log("Draft selection and pricing regression assertions passed");
