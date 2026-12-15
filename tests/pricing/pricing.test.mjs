import assert from "node:assert/strict";
import {priceCents,configuredBasePrice,computeManualTotal,validConfiguredRate,MAX_RATE_CENTS} from "../../src/pricing.mjs";
let count=0;
for(const r of [100.01,123.45,250.50,300,350.50,400,650,999.99])for(let h=1;h<=3;h++)for(let bp=1;bp<=10000;bp++){const c=priceCents(r)*h;assert.equal(computeManualTotal(configuredBasePrice(r,h),{fee_type:"percentage",fee_value:bp/100}),(c+Math.floor((c*bp+5000)/10000))/100);count++;}
assert.equal(computeManualTotal(100.50,{fee_type:"percentage",fee_value:1}),101.51);
assert.equal(computeManualTotal(1950,{fee_type:"fixed",fee_value:30.25}),1980.25);
assert.equal(computeManualTotal(configuredBasePrice(MAX_RATE_CENTS/100,3),{fee_type:"percentage",fee_value:100}),9999999999.96);
assert.equal(validConfiguredRate((MAX_RATE_CENTS+1)/100),false);
assert.ok(Number.isNaN(computeManualTotal(300,{fee_type:"fixed",fee_value:900.01})));
console.log(count+" exact percentage comparisons passed; boundary assertions passed");
