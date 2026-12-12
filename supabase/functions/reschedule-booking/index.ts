import {createClient} from "https://esm.sh/@supabase/supabase-js@2.49.4";
import {requireBookingAccess} from "../_shared/admin-view.ts";
const headers={"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"authorization, x-admin-authorization, x-client-info, apikey, content-type","Access-Control-Allow-Methods":"POST, OPTIONS","Content-Type":"application/json"};
const reply=(b:unknown,s=200)=>new Response(JSON.stringify(b),{status:s,headers});
Deno.serve(async(req)=>{
 if(req.method==="OPTIONS")return new Response(null,{headers}); if(req.method!=="POST")return reply({error:"Method not allowed"},405);
 const token=req.headers.get("Authorization")?.replace(/^Bearer /i,""); if(!token)return reply({error:"Not authenticated"},401);
 const url=Deno.env.get("SUPABASE_URL")!, auth=createClient(url,Deno.env.get("SUPABASE_ANON_KEY")!);
 const {data:{user},error}=await auth.auth.getUser(token); if(error||!user)return reply({error:"Not authenticated"},401);
 const b=await req.json(); if(typeof b.slotId!=="string"||typeof b.slotDate!=="string"||typeof b.startTime!=="string"||typeof b.endTime!=="string")return reply({error:"Invalid reservation"},400);
 const db=createClient(url,Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
 const {data:slot}=await db.from("booking_slots").select("court_id,bookings!inner(user_id)").eq("id",b.slotId).eq("status","booked").maybeSingle();
 if(!slot||slot.bookings?.user_id!==user.id)return reply({error:"Reservation unavailable"},403);
 const adminToken=req.headers.get("x-admin-authorization")?.replace(/^Bearer /i,"")||null;
 let maintenanceOverride=false;
 try{maintenanceOverride=await requireBookingAccess(db,slot.court_id,adminToken,user.id); }catch(e:any){return reply({error:e.message},e.status||403);}
 if(maintenanceOverride){
  if(!user.email_confirmed_at||!user.email||user.is_anonymous)return reply({error:"Verified customer required"},403);
  if(!adminToken)return reply({error:"Administrator authorization required"},403);
  const {data:{user:admin},error:adminError}=await auth.auth.getUser(adminToken);
  if(adminError||!admin||admin.is_anonymous)return reply({error:"Administrator authorization required"},403);
  const {data:moved,error:moveError}=await db.rpc("berry_admin_view_reschedule",{p_actor:user.id,p_admin:admin.id,p_email:user.email.trim().toLowerCase(),p_slot:b.slotId,p_date:b.slotDate,p_start:b.startTime,p_end:b.endTime});
  if(moveError||!moved)return reply({error:moveError?.message||"Reservation could not be moved"},409);
  return reply({success:true,id:moved});
 }
 const customer=createClient(url,Deno.env.get("SUPABASE_ANON_KEY")!,{global:{headers:{Authorization:"Bearer "+token}}});
 const {data,error:updateError}=await customer.from("booking_slots").update({slot_date:b.slotDate,start_time:b.startTime,end_time:b.endTime}).eq("id",b.slotId).eq("status","booked").select("id").maybeSingle();
 if(updateError||!data)return reply({error:updateError?.message||"Reservation could not be moved"},409);
 return reply({success:true,id:data.id});
});