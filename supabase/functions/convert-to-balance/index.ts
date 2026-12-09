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
 const {slotId}=await req.json();
 if(typeof slotId!=="string"||!(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(slotId))) return reply({error:"Invalid reservation"},400);
 const admin=createClient(url,Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
 const {data:slot}=await admin.from("booking_slots").select("court_id").eq("id",slotId).maybeSingle();
 if(!slot?.court_id)return reply({error:"Invalid reservation"},400);
 try{await requireBookingAccess(admin,slot.court_id,req.headers.get("x-admin-authorization")?.replace(/^Bearer /i,"")||null,user.id);}catch(e:any){return reply({error:e.message},e.status||403);}
 const {data,error}=await admin.rpc("berry_convert_balance",{p_user:user.id,p_slot:slotId});
 if(error){console.error("Conversion failed",error.code);return reply({error:error.code==="P0001"?error.message:"Could not convert booking"},400);}
 return reply(data);
 }catch(e){console.error("Conversion request failed");return reply({error:"Could not convert booking"},400);}
});