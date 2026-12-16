import {createClient} from "https://esm.sh/@supabase/supabase-js@2.49.4";
import {requireBookingAccess} from "../_shared/admin-view.ts";
const headers={"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"authorization, x-admin-authorization, apikey, x-client-info, content-type","Access-Control-Allow-Methods":"POST, OPTIONS","Content-Type":"application/json","Cache-Control":"no-store"};
const reply=(status:number,data:unknown)=>new Response(JSON.stringify(data),{status,headers});
function validManualQuote(value:unknown){return typeof value==="number"&&Number.isFinite(value)&&value>0&&value<=9999999999.99&&Number.isSafeInteger(Math.round(value*100))&&Math.round(value*100)/100===value;}
const uuid=(v:unknown)=>typeof v==="string"&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
Deno.serve(async req=>{
 if(req.method==="OPTIONS")return new Response(null,{status:204,headers});
 if(req.method!=="POST")return reply(405,{error:"Method not allowed"});
 try{
 const token=req.headers.get("Authorization")?.match(/^Bearer (\S+)$/i)?.[1];
 if(!token)return reply(401,{error:"Sign in required"});
 const url=Deno.env.get("SUPABASE_URL")!;
 const auth=createClient(url,Deno.env.get("SUPABASE_ANON_KEY")!,{auth:{persistSession:false}});
 const {data:{user},error}=await auth.auth.getUser(token);
 if(error||!user||user.is_anonymous)return reply(401,{error:"Sign in required"});
 const db=createClient(url,Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,{auth:{persistSession:false}});
 const reader=req.body?.getReader();if(!reader)return reply(400,{error:"Request required"});
 const chunks:Uint8Array[]=[];let size=0;
 while(true){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>4096){await reader.cancel();return reply(413,{error:"Request too large"});}chunks.push(value);}
 const bytes=new Uint8Array(size);let offset=0;for(const c of chunks){bytes.set(c,offset);offset+=c.length;}
 let b;try{b=JSON.parse(new TextDecoder().decode(bytes));}catch{return reply(400,{error:"Invalid JSON"});}
 if(!b||typeof b!=="object"||Array.isArray(b))return reply(400,{error:"Invalid request"});
 if(b.action==="methods"){
 const settings=await db.from("berry_booking_settings").select("mode").eq("id",1).single();
 if(settings.error)return reply(503,{error:"Booking settings unavailable"});
 if(settings.data.mode!=="manual_approval")return reply(409,{error:"Manual payment unavailable"});
 const methods=await db.from("berry_payment_channels").select("id,label,kind,fee_type,fee_value").eq("enabled",true).order("label");
 if(methods.error)return reply(503,{error:"Payment methods unavailable"});
 return reply(200,{success:true,methods:methods.data});
 }
 let id=b.paymentId;
 if(b.action==="start"){
 if(!uuid(b.courtId)||!uuid(b.channelId)||typeof b.slotDate!=="string"||!/^\d{4}-\d{2}-\d{2}$/.test(b.slotDate)||!Array.isArray(b.hours)||b.hours.length<1||b.hours.length>3||new Set(b.hours).size!==b.hours.length||!b.hours.every((h:unknown)=>typeof h==="number"&&Number.isInteger(h)&&h>=0&&h<=22))return reply(400,{error:"Invalid schedule or payment method"});
 const expected=b.expectedAmount;
 if(!validManualQuote(expected))return reply(400,{error:"Invalid quoted amount"});
 let adminView=false; try{adminView=await requireBookingAccess(db,b.courtId,req.headers.get("x-admin-authorization")?.replace(/^Bearer /i,"")||null,user.id);}catch(e:any){return reply(e.status||403,{error:e.message});}
 const result=await db.rpc("berry_start_manual_payment_quoted",{p_user:user.id,p_court:b.courtId,p_date:b.slotDate,p_hours:b.hours,p_channel:b.channelId,p_expected:expected,p_admin_view:adminView});
 if(result.error){if(result.error.code==="P0001"&&result.error.message==="Payment price changed")return reply(409,{code:"PRICE_CHANGED",error:"Review the updated price before retrying"});if(["23505","P0001","22007","22008"].includes(result.error.code))return reply(409,{error:"Schedule or payment method unavailable, or you already have an active reservation. Check your reservations before retrying."});return reply(500,{error:"Reservation could not be confirmed. Check your reservations before retrying."});}
 id=result.data;
 }else if(b.action==="list"){
 const rows=await db.from("berry_manual_payments").select("id,court_id,slot_date,hours,amount,rental_amount,processing_fee,status,payment_deadline,booking_id").eq("user_id",user.id).order("created_at",{ascending:false}).limit(50);
 if(rows.error)return reply(503,{error:"Unable to load reservations"});
 return reply(200,{success:true,reservations:rows.data.map(r=>({...r,status:r.status==="awaiting_payment"&&Date.parse(r.payment_deadline)<=Date.now()?"expired":r.status}))});
 }else if(b.action!=="details")return reply(400,{error:"Unknown action"});
 if(!uuid(id))return reply(400,{error:"Invalid reservation"});
 const result=await db.from("berry_manual_payments").select("id,court_id,slot_date,hours,amount,rental_amount,processing_fee,status,payment_deadline,payment_details,booking_id").eq("id",id).eq("user_id",user.id).maybeSingle();
 if(result.error)return reply(503,{error:"Unable to load reservation. Check your reservations before retrying."});
 if(!result.data)return reply(404,{error:"Reservation not found"});
 const {payment_details,...reservation}=result.data;
 const remaining=Math.floor((Date.parse(reservation.payment_deadline)-Date.now())/1000);
 if(reservation.status!=="awaiting_payment"||remaining<=0)return reply(200,{success:true,reservation:{...reservation,status:reservation.status==="awaiting_payment"?"expired":reservation.status}});
 const {qrPath,...instructions}=payment_details;
 let qrUrl=null;
 if(qrPath){const signed=await db.storage.from("berry-payment-qr").createSignedUrl(qrPath,Math.max(1,Math.min(300,remaining)));if(signed.error)return reply(503,{error:"Payment QR unavailable. Reopen your reservation before paying."});qrUrl=signed.data.signedUrl;}
 return reply(200,{success:true,reservation:{...reservation,paymentDetails:{...instructions,qrUrl}}});
 }catch{return reply(500,{error:"Unable to complete request. Check your reservations before retrying."});}
});