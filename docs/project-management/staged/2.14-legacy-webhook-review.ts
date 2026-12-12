// Legacy automatic settlement is paused. Validate webhook authenticity but
// never acknowledge an unprocessed settlement as successful or create bookings.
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
 // Fail closed for every signed legacy event. Provider retry/review is preferable
 // to discarding a payment signal while manual reconciliation is outstanding.
 console.warn("Authenticated legacy PayMongo event requires manual review");
 return reply("Legacy settlement paused; manual review required",503);
});
