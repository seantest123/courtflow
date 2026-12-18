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

export function validPricingDate(date){
 if(typeof date!=="string"||!/^\d{4}-\d{2}-\d{2}$/.test(date))return false;
 const d=new Date(date+"T00:00:00Z");
 return Number.isFinite(d.getTime())&&d.toISOString().slice(0,10)===date&&date.slice(0,4)!=="0000";
}
export function validAdvancedRates(rules,open=0,close=23){
 if(!Array.isArray(rules)||rules.length>100||!Number.isInteger(open)||!Number.isInteger(close)||open<0||close>23||open>=close)return false;
 if(rules.some(r=>!r||!Number.isInteger(r.start)||!Number.isInteger(r.end)||r.start<open||r.end>close||r.start>=r.end||!validConfiguredRate(r.rate)||!(r.kind==="weekly"?Array.isArray(r.days)&&r.days.length>0&&r.days.every(d=>Number.isInteger(d)&&d>=1&&d<=7):["date","future"].includes(r.kind)&&validPricingDate(r.date))))return false;
 return !rules.some((r,i)=>rules.slice(0,i).some(s=>r.kind===s.kind&&r.start<s.end&&s.start<r.end&&(r.kind==="future"||r.kind==="date"&&r.date===s.date||r.kind==="weekly"&&r.days.some(d=>s.days.includes(d)))));
}
export function configuredDateSlotRate(rate,periods,rules,date,hour){
 const base=configuredSlotRate(rate,periods,hour);
 if(!Number.isFinite(base)||!validPricingDate(date)||!validAdvancedRates(rules))return NaN;
 const day=new Date(date+"T00:00:00Z").getUTCDay()||7;
 const priority={date:3,weekly:2,future:1};
 const matches=rules.filter(r=>hour>=r.start&&hour<r.end&&(r.kind==="date"?date===r.date:r.kind==="weekly"?r.days.includes(day):date>=r.date)).sort((a,b)=>priority[b.kind]-priority[a.kind]);
 return matches.length?Number(matches[0].rate):base;
}
export function configuredDateSlotsPrice(rate,periods,rules,date,hours){
 if(!Array.isArray(hours)||hours.length>3||new Set(hours).size!==hours.length)return NaN;
 const cents=hours.map(h=>priceCents(configuredDateSlotRate(rate,periods,rules,date,h)));
 return cents.every(Number.isSafeInteger)?cents.reduce((a,b)=>a+b,0)/100:NaN;
}
