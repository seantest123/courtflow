import {createClient} from "https://esm.sh/@supabase/supabase-js@2.49.4";
import {requireBookingAccess} from "../_shared/admin-view.ts";
const headers={"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"authorization, x-admin-authorization, x-client-info, apikey, content-type","Access-Control-Allow-Methods":"POST, OPTIONS","Cache-Control":"no-store","Content-Type":"application/json"};
const reply=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers});
Deno.serve(async(req)=>{
 if(req.method==="OPTIONS")return new Response(null,{status:204,headers});
 if(req.method!=="POST")return reply({error:"Method not allowed"},405);
 try{
  const token=req.headers.get("Authorization")?.match(/^Bearer (.+)$/i)?.[1]; if(!token)return reply({error:"Sign in required"},401);
  const url=Deno.env.get("SUPABASE_URL")!, auth=createClient(url,Deno.env.get("SUPABASE_ANON_KEY")!);
  const {data:{user},error:authError}=await auth.auth.getUser(token); if(authError||!user||user.is_anonymous)return reply({error:"Sign in required"},401);
  const raw=await req.text(); if(raw.length>4096)return reply({error:"Request too large"},413);
  let body:any;try{body=JSON.parse(raw);}catch{return reply({error:"Invalid request"},400);}
  const {courtId,slotDate,hours,adminView=false}=body??{};
  if(typeof courtId!=="string"||!/^[0-9a-f-]{36}$/i.test(courtId)||typeof slotDate!=="string"||!/^\d{4}-\d{2}-\d{2}$/.test(slotDate)||!Array.isArray(hours)||hours.length<1||hours.length>3||new Set(hours).size!==hours.length||!hours.every((h:any)=>Number.isInteger(h)&&h>=0&&h<=22))return reply({error:"Invalid booking request"},400);
  const db=createClient(url,Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,{auth:{persistSession:false}});
  let adminView=false; try{adminView=await requireBookingAccess(db,courtId,req.headers.get("x-admin-authorization")?.replace(/^Bearer /i, "") || null,user.id);}catch(e:any){return reply({error:e.message},e.status||403);}
  const {data,error}=await db.rpc("berry_submit_request",{p_user:user.id,p_court:courtId,p_date:slotDate,p_hours:hours,p_admin_view:adminView});
  if(error){console.error("Request submission failed",error.code);return reply({error:error.code==="P0001"?error.message:"Could not submit request"},error.code==="P0001"?409:500);}
  return typeof data==="string"?reply({success:true,requestId:data,status:"pending"},201):reply({error:"Could not confirm request submission"},500);
 }catch{return reply({error:"Could not submit request"},500);}
});