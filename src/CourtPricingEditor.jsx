import React,{useState} from "react";
import {validAdvancedRates,validDailySchedule} from "./pricing.mjs";
const hours=Array.from({length:24},(_,h)=>h);
const label=h=>`${h%12||12}:00 ${h<12?"AM":"PM"}`;
function Hour({value,onChange,disabled}){return <select className="cf-input" value={value} disabled={disabled} onChange={e=>onChange(Number(e.target.value))}>{hours.map(h=><option key={h} value={h}>{label(h)}</option>)}</select>}
export default function CourtPricingEditor({open,close,setOpen,setClose,periods,setPeriods,rules,setRules,disabled,onSave,saving}){
 const [advanced,setAdvanced]=useState(false);
 const [kind,setKind]=useState("weekend");
 const [draft,setDraft]=useState({start:5,end:23,rate:300,days:[6,7],date:""});
 const patch=(key,value)=>setDraft(d=>({...d,[key]:value}));
 const candidate={kind:["weekday","weekend"].includes(kind)?"weekly":kind,start:draft.start,end:draft.end,rate:Number(draft.rate),...(["weekday","weekend"].includes(kind)?{days:draft.days}:{date:draft.date})};
 const lo=Number(open.slice(0,2)),hi=Number(close.slice(0,2));
 const normalized=periods.map(p=>({start:Number(p.start),end:Number(p.end),rate:Number(p.rate)}));
 const valid=validDailySchedule(normalized,lo,hi)&&validAdvancedRates(rules,lo,hi);
 const edit=(i,key,value)=>setPeriods(rows=>rows.map((p,j)=>i===j?{...p,[key]:value}:p));
 return <><div className="berry-court-pricing-columns"><div>
 <h3>Operating hours</h3><div className="berry-court-fields"><label>Opening<Hour value={lo} disabled={disabled} onChange={h=>setOpen(String(h).padStart(2,"0")+":00")}/></label><label>Closing<Hour value={hi} disabled={disabled} onChange={h=>setClose(String(h).padStart(2,"0")+":00")}/></label></div>
 <h3>Hourly pricing</h3>{periods.map((p,i)=><div className="berry-court-period" key={i}><div className="berry-court-fields"><label>From<Hour value={p.start} disabled={disabled} onChange={v=>edit(i,"start",v)}/></label><label>To<Hour value={p.end} disabled={disabled} onChange={v=>edit(i,"end",v)}/></label></div><label>Hourly rate (₱)<input className="cf-input" type="number" min=".01" step=".01" value={p.rate} disabled={disabled} onChange={e=>edit(i,"rate",e.target.value)}/></label><button className="cf-btn" disabled={disabled||periods.length<=1} onClick={()=>setPeriods(rows=>rows.filter((_,j)=>i!==j))}>Remove</button></div>)}
 <button className="cf-btn" disabled={disabled||periods.length>=23} onClick={()=>setPeriods(rows=>[...rows,{start:lo,end:hi,rate:rows[0]?.rate??200}])}>+ Add pricing period</button></div>
 <div><button className="cf-btn" aria-expanded={advanced} onClick={()=>setAdvanced(v=>!v)}>Advanced pricing {advanced?"▴":"▾"}</button><p>Optional special rates</p>
 {advanced&&<><label>Pricing type<select className="cf-input" value={kind} disabled={disabled} onChange={e=>{setKind(e.target.value);patch("days",e.target.value==="weekend"?[6,7]:[1,2,3,4,5]);}}>{[["weekday","Weekday pricing"],["weekend","Weekend pricing"],["date","Specific-date pricing"],["future","Future rate changes"]].map(([v,t])=><option key={v} value={v}>{t}</option>)}</select></label>
 {candidate.kind==="weekly"?<div className="berry-court-fields">{["Mon","Tue","Wed","Thu","Fri","Sat","Sun"].map((d,i)=><label key={d}><input type="checkbox" disabled={disabled} checked={draft.days.includes(i+1)} onChange={()=>patch("days",draft.days.includes(i+1)?draft.days.filter(x=>x!==i+1):[...draft.days,i+1])}/>{d}</label>)}</div>:<label>{kind==="date"?"Applicable date":"Effective starting"}<input className="cf-input" type="date" disabled={disabled} value={draft.date} onChange={e=>patch("date",e.target.value)}/></label>}
 <div className="berry-court-fields"><label>From<Hour value={draft.start} disabled={disabled} onChange={v=>patch("start",v)}/></label><label>To<Hour value={draft.end} disabled={disabled} onChange={v=>patch("end",v)}/></label></div><label>Special rate (₱/hour)<input className="cf-input" type="number" min=".01" step=".01" value={draft.rate} disabled={disabled} onChange={e=>patch("rate",e.target.value)}/></label>
 <button className="cf-btn" disabled={disabled||!validAdvancedRates([...rules,candidate],lo,hi)} onClick={()=>setRules(rows=>[...rows,candidate])}>+ Add special rate</button>
 {rules.map((r,i)=><div className="berry-court-period" key={i}><strong>{r.kind==="weekly"?r.days.map(d=>["Mon","Tue","Wed","Thu","Fri","Sat","Sun"][d-1]).join(", "):r.date}</strong><p>{label(r.start)} – {label(r.end)} · ₱{r.rate}/hr</p><button className="cf-btn" disabled={disabled} onClick={()=>setRules(rows=>rows.filter((_,j)=>j!==i))}>Remove</button></div>)}</>}</div></div>
 {!valid&&<p role="status">Check operating hours and pricing coverage or conflicting special rates.</p>}<button className="cf-btn" disabled={disabled||!valid||saving} onClick={onSave}>{saving?"Saving…":"Save configuration"}</button></>;
}
