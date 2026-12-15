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
