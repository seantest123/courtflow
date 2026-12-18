// Integer-centavo arithmetic; technical rate ceiling reserves room for three hours and 100% fee in NUMERIC(12,2).
export const MAX_MANUAL_CENTS=999999999999;
export const MAX_RATE_CENTS=Math.floor(MAX_MANUAL_CENTS/6);
export function priceCents(value){if(typeof value!=="number"&&!(typeof value==="string"&&value.trim()!==""))return NaN;const n=Number(value),c=Math.round(n*100);return Number.isFinite(n)&&n>=0&&Number.isSafeInteger(c)&&c/100===n?c:NaN;}
export function validConfiguredRate(value){const c=priceCents(value);return Number.isSafeInteger(c)&&c>0&&c<=MAX_RATE_CENTS;}
export function configuredBasePrice(rate,hours){if(!validConfiguredRate(rate)||!Number.isInteger(hours)||hours<0||hours>3)return NaN;return priceCents(rate)*hours/100;}
export function validConfiguredFee(type,value){const c=priceCents(value);return Number.isSafeInteger(c)&&((type==="none"&&c===0)||(type==="fixed"&&c<=90000)||(type==="percentage"&&c<=10000));}
export function computeManualTotal(basePrice,method){const base=priceCents(basePrice);if(!Number.isSafeInteger(base)||!method||!validConfiguredFee(method.fee_type,method.fee_value))return NaN;const v=priceCents(method.fee_value);const fee=method.fee_type==="fixed"?v:method.fee_type==="percentage"?Number((BigInt(base)*BigInt(v)+5000n)/10000n):0;const total=base+fee;return Number.isSafeInteger(total)&&total<=MAX_MANUAL_CENTS?total/100:NaN;}
export function quoteLabel(value){return Number.isFinite(value)?"₱"+value.toFixed(2):"Unavailable";}
export function computeTotal(basePrice,method){if(!Number.isFinite(basePrice))return NaN;if(!method||method.isBalance)return basePrice;if(method.fee_type!==undefined)return computeManualTotal(basePrice,method);return Math.round(basePrice*(1+method.feePct)+(method.flatFee||0));}

// Shared daily-period quote calculation; null periods preserve legacy flat pricing.
export function configuredSlotRate(rate,periods,hour){
 if(!Number.isInteger(hour)||hour<0||hour>22)return NaN;
 if(periods==null)return validConfiguredRate(rate)?Number(rate):NaN;
 if(!Array.isArray(periods)||periods.some(p=>!p||!Number.isInteger(p.start)||!Number.isInteger(p.end)||p.start<0||p.end>23||p.start>=p.end||!validConfiguredRate(p.rate)))return NaN;
 const matches=periods.filter(p=>hour>=p.start&&hour<p.end);
 return matches.length===1?Number(matches[0].rate):NaN;
}
export function configuredSlotsPrice(rate,periods,hours){
 if(!Array.isArray(hours)||hours.length>3||new Set(hours).size!==hours.length)return NaN;
 const cents=hours.map(h=>priceCents(configuredSlotRate(rate,periods,h)));
 return cents.every(Number.isSafeInteger)?cents.reduce((a,b)=>a+b,0)/100:NaN;
}

// Validate the entire schedule before submitting an atomic hours/rates update.
export function validDailySchedule(periods,open,close){
 if(!Number.isInteger(open)||!Number.isInteger(close)||open<0||close>23||open>=close||!Array.isArray(periods)||!periods.length)return false;
 if(periods.some(p=>!p||!Number.isInteger(p.start)||!Number.isInteger(p.end)||p.start<open||p.end>close||p.start>=p.end||!validConfiguredRate(p.rate)))return false;
 for(let h=open;h<close;h++)if(!Number.isFinite(configuredSlotRate(null,periods,h)))return false;
 return true;
}
