// Legacy automatic settlement is paused. Acknowledge only a durable signed receipt, not settlement.
import {createClient} from "https://esm.sh/@supabase/supabase-js@2.49.4";
const reply=(message:string,status:number)=>new Response(message,{status,headers:{"Cache-Control":"no-store"}});
Deno.serve(async(req)=>{
 if(req.method!=="POST")return reply("Method not allowed",405);
 const secret=Deno.env.get("PAYMONGO_WEBHOOK_SECRET");
 if(!secret)return reply("Webhook configuration unavailable",503);
 const raw=await req.text();
 const parts=Object.fromEntries((req.headers.get("Paymongo-Signature")||"").split(",").map(p=>{const i=p.indexOf("=");return [p.slice(0,i).trim(),p.slice(i+1).trim()];}));
 const t=parts.t;
 if(!/^\d+$/.test(t||"")||Math.abs(Date.now()/1000-Number(t))>300)return reply("Invalid signature",401);
 const signatures=[parts.te,parts.li].filter(s=>/^[a-f0-9]{64}$/i.test(s||""));
 if(!signatures.length)return reply("Invalid signature",401);
 const enc=new TextEncoder();
 const key=await crypto.subtle.importKey("raw",enc.encode(secret),{name:"HMAC",hash:"SHA-256"},false,["verify"]);
 let verified=false;
 for(const signature of signatures){
  const bytes=Uint8Array.from(signature.match(/../g)!,s=>parseInt(s,16));
  if(await crypto.subtle.verify("HMAC",key,bytes,enc.encode(t+"."+raw))){verified=true;break;}
 }
 if(!verified)return reply("Invalid signature",401);
 let event;try{event=JSON.parse(raw);}catch{return reply("Malformed event",400);}
 if(typeof event?.data?.attributes?.type!=="string")return reply("Malformed event",400);
 const eventId=event?.data?.id;
 const eventType=event.data.attributes.type;
 const candidate=event.data.attributes.data?.id;
 if(typeof eventId!=="string"||!/^evt_[A-Za-z0-9_-]{1,120}$/.test(eventId)||eventType.length<1||eventType.length>100)return reply("Malformed event",400);
 const objectId=typeof candidate==="string"&&/^[A-Za-z0-9_-]{1,128}$/.test(candidate)?candidate:null;
 const url=Deno.env.get("SUPABASE_URL"),serviceKey=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
 if(!url||!serviceKey)return reply("Review queue unavailable",503);
 try{
  const db=createClient(url,serviceKey,{auth:{persistSession:false}});
  const {error}=await db.from("berry_legacy_payment_event_review").insert({event_id:eventId,event_type:eventType,object_id:objectId});
  if(error&&error.code!=="23505")return reply("Review queue unavailable",503);
  return Response.json({received:true,settlement:"manual_review"},{headers:{"Cache-Control":"no-store"}});
 }catch{return reply("Review queue unavailable",503);}
});
