import {createClient} from "https://esm.sh/@supabase/supabase-js@2.49.4";
import {requireBookingAccess} from "../_shared/admin-view.ts";
const cors={"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"authorization, x-admin-authorization, x-client-info, apikey, content-type","Access-Control-Allow-Methods":"POST, OPTIONS"};
const reply=(b:unknown,status=200)=>Response.json(b,{status,headers:cors});
Deno.serve(async(req)=>{
 if(req.method==="OPTIONS")return new Response(null,{headers:cors}); if(req.method!=="POST")return reply({error:"Method not allowed"},405);
 const token=req.headers.get("Authorization")?.match(/^Bearer (.+)$/i)?.[1]; if(!token)return reply({error:"Authentication required"},401);
 try{
  const url=Deno.env.get("SUPABASE_URL")!, client=createClient(url,Deno.env.get("SUPABASE_ANON_KEY")!);
  const {data:{user},error:authError}=await client.auth.getUser(token); if(authError||!user)return reply({error:"Invalid session"},401);
  if(true)return reply({error:"Online payments are temporarily unavailable.",code:"checkout_paused"},503);
  const b=await req.json(), method=b.paymentMethod;
  if(!["qrph","gcash"].includes(method)||typeof b.courtId!=="string"||!/^\d{4}-\d{2}-\d{2}$/.test(b.slotDate)||!Array.isArray(b.slots)||b.slots.length<1||b.slots.length>3||!b.slots.every((s:any)=>Number.isInteger(s?.hour)))return reply({error:"Invalid booking selection"},400);
  const admin=createClient(url,Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  let adminView=false; try{adminView=await requireBookingAccess(admin,b.courtId,req.headers.get("x-admin-authorization")?.replace(/^Bearer /i, "") || null,user.id);}catch(e:any){return reply({error:e.message},e.status||403);}
  const key=Deno.env.get("PAYMONGO_TEST_SECRET_KEY"); if(!key?.startsWith("sk_test_"))return reply({error:"Test configuration unavailable"},503);
  const returnOrigin=Deno.env.get("BERRY_TEST_RETURN_ORIGIN"); if(!returnOrigin)return reply({error:"Test preview origin not configured"},503);
  const returnUrl=new URL("/payment-return",returnOrigin); if(returnUrl.protocol!=="https:")return reply({error:"Invalid preview configuration"},503);
  const {data:hold,error:he}=await admin.rpc("berry_create_hold",{p_user:user.id,p_court:b.courtId,p_date:b.slotDate,p_hours:b.slots.map((s:any)=>s.hour),p_method:method,p_admin_view:adminView});
  if(he)return reply({error:he.code==="P0001"?he.message:"Reservation unavailable"},409);
  const cents=Math.round(Number(hold.amount)*100); if(!Number.isSafeInteger(cents)||cents<=0)throw Error("Invalid server price");
  const post=async(path:string,attributes:unknown)=>{const r=await fetch("https://api.paymongo.com/v1/"+path,{method:"POST",headers:{Authorization:"Basic "+btoa(key+":"),"Content-Type":"application/json"},body:JSON.stringify({data:{attributes}}),signal:AbortSignal.timeout(10000)});if(!r.ok)throw Error("Payment provider rejected request");return(await r.json()).data;};
  const intent=await post("payment_intents",{amount:cents,currency:"PHP",payment_method_allowed:[method],capture_type:"automatic"}),id=intent?.id;
  if(typeof id!=="string"||intent.attributes?.livemode!==false||intent.attributes?.amount!==cents)throw Error("Unexpected test intent response");
  const phone=typeof b.guestPhone==="string"?b.guestPhone.trim().slice(0,40):null;
  const {error:reg}=await admin.rpc("berry_register_test_intent",{p_user:user.id,p_group:hold.groupId,p_intent:id,p_method:method,p_centavos:cents,p_phone:phone}); if(reg)return reply({error:"Payment registration failed; no payment method attached"},409);
  const pm=await post("payment_methods",{type:method}); const attached=await post("payment_intents/"+id+"/attach",{payment_method:pm.id,return_url:returnUrl.href});
  return reply({intentId:id,nextAction:attached.attributes.next_action??null,expiresAt:hold.expiresAt,amount:hold.amount});
 }catch(e){console.error("create-payment-v2 failed");return reply({error:"Test checkout unavailable; any registered payment will be reconciled automatically"},502);}
});