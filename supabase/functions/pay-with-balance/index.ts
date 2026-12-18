import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { requireBookingAccess } from "../_shared/admin-view.ts";
const headers={"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"authorization, x-admin-authorization, x-client-info, apikey, content-type","Access-Control-Allow-Methods":"POST, OPTIONS","Content-Type":"application/json"};
const reply=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers});
Deno.serve(async(req)=>{
 if(req.method==="OPTIONS") return new Response(null,{headers});
 if(req.method!=="POST") return reply({error:"Method not allowed"},405);
 try {
 const token=req.headers.get("Authorization")?.match(/^Bearer (.+)$/i)?.[1];
 if(!token) return reply({error:"Not authenticated"},401);
 const url=Deno.env.get("SUPABASE_URL")!;
 const client=createClient(url,Deno.env.get("SUPABASE_ANON_KEY")!);
 const {data:{user},error:authError}=await client.auth.getUser(token);
 if(authError||!user) return reply({error:"Not authenticated"},401);
 const {courtId,slotDate,slots,amount}=await req.json();
 if(typeof amount!=="number"||!Number.isFinite(amount)||amount<=0||amount>9999999999.99||Math.round(amount*100)/100!==amount)return reply({error:"Invalid expected booking amount"},400);
 if(typeof courtId!=="string"||typeof slotDate!=="string"||!Array.isArray(slots)||slots.length<1||slots.length>3||!slots.every(s=>Number.isInteger(s?.hour))) return reply({error:"Invalid booking request"},400);
 const admin=createClient(url,Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
 let adminView=false;
 try{adminView=await requireBookingAccess(admin,courtId,req.headers.get("x-admin-authorization")?.replace(/^Bearer /i,"")||null,user.id);}catch(e:any){return reply({error:e.message},e.status||403);}
 const {data,error}=await admin.rpc("berry_pay_balance_quoted",{p_user:user.id,p_court:courtId,p_date:slotDate,p_hours:slots.map(s=>s.hour),p_admin_view:adminView,p_expected:amount});
 if(error){console.error("Balance booking failed",error.code);return reply({error:error.code==="23505"?"Slot already booked":error.code==="P0001"?error.message:"Could not complete booking"},400);}
 return reply(data);
 }catch(e){console.error("Balance payment request failed");return reply({error:"Could not complete booking"},400);}
});