import {createClient} from "https://esm.sh/@supabase/supabase-js@2.49.4";
import {SMTPClient} from "https://deno.land/x/denomailer@1.6.0/mod.ts";

const esc=(s:unknown)=>String(s??"").replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;");
const period=(d:string,s:string,e:string)=>d+" · "+s.slice(0,5)+"–"+e.slice(0,5)+" (Philippine time)";
Deno.serve(async req=>{
 if(req.method!=="POST")return new Response("Method not allowed",{status:405});
 const secret=req.headers.get("x-berry-worker-secret");
 if(!secret||!/^[a-f0-9]{64}$/.test(secret))return new Response("Unauthorized",{status:401});
 const key=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY"),url=Deno.env.get("SUPABASE_URL");
 if(!key||!url)return new Response("Unavailable",{status:503});
 const db=createClient(url,key,{auth:{persistSession:false}});
 const {data:allowed,error:authError}=await db.rpc("berry_verify_confirmation_worker",{candidate:secret});
 if(authError||allowed!==true)return new Response("Unauthorized",{status:401});
 const sender=Deno.env.get("GMAIL_USER"),password=Deno.env.get("GMAIL_APP_PASSWORD");
 if(sender!=="theberrysmash@gmail.com"||!password||password.length!==16||/\s/.test(password))return new Response("SMTP unavailable",{status:503});
 const {error:collectError}=await db.rpc("berry_collect_booking_reminders");
 if(collectError)return new Response("Reminder collection unavailable",{status:503});
 const {data:events,error:claimError}=await db.rpc("berry_claim_booking_email_events");
 if(claimError)return new Response("Queue unavailable",{status:503});
 let accepted=0,uncertain=0,skipped=0,recordFailures=0;
 for(const event of events??[]){
  let client:SMTPClient|undefined;
  const finish=async(status:string)=>{
   const {data,error}=await db.from("berry_booking_email_events").update({status,finished_at:new Date().toISOString()}).eq("id",event.id).eq("status","sending").select("id").maybeSingle();
   if(error||!data){recordFailures++;return false;}return true;
  };
  try{
   const {data:b,error:be}=await db.from("bookings").select("id,user_id,payment_status,total_amount").eq("id",event.booking_id).maybeSingle();
   if(be)throw Error("Booking lookup failed");
   if(!b?.user_id){if(await finish("skipped"))skipped++;continue;}
   const {data:u,error:ue}=await db.auth.admin.getUserById(b.user_id);
   if(ue)throw Error("Customer lookup failed");
   const email=u?.user?.email;
   if(!email||!u.user.email_confirmed_at||!/^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(email)){if(await finish("skipped"))skipped++;continue;}
   let subject="",message="";
   if(event.kind==="reminder"){
    const {data:s,error:se}=await db.from("booking_slots").select("id,status,slot_date,start_time,end_time").eq("id",event.slot_id).maybeSingle();
    const {data:p,error:pe}=await db.from("berry_notification_preferences").select("booking_reminders").eq("user_id",b.user_id).maybeSingle();
    if(se||pe)throw Error("Reminder lookup failed");
    const start=s?Date.parse(s.slot_date+"T"+s.start_time+"+08:00"):0;
    if(b.payment_status!=="paid"||!p?.booking_reminders||s?.status!=="booked"||s.slot_date!==event.new_date||s.start_time!==event.new_start||s.end_time!==event.new_end||!Number.isFinite(start)||start<=Date.now()){if(await finish("skipped"))skipped++;continue;}
    subject="Your booking starts soon";
    message="Your reservation is coming up: "+period(event.new_date,event.new_start,event.new_end);
   }else if(event.kind==="confirmation"){
    const {data:slots,error:se}=await db.from("booking_slots").select("slot_date,start_time,end_time").eq("booking_id",b.id).eq("status","booked").order("slot_date").order("start_time");
    if(se)throw Error("Confirmation lookup failed");
    if(b.payment_status!=="paid"||!slots?.length){if(await finish("skipped"))skipped++;continue;}
    subject="Booking confirmed";
    message="Your reservation is confirmed. "+slots.map(s=>period(s.slot_date,s.start_time,s.end_time)).join("; ")+" · Total: "+new Intl.NumberFormat("en-PH",{style:"currency",currency:"PHP"}).format(Number(b.total_amount));
   }else if(event.kind==="rescheduled"){
    subject="Booking rescheduled";message="Previous: "+period(event.old_date,event.old_start,event.old_end)+"\nNew: "+period(event.new_date,event.new_start,event.new_end);
   }else if(event.kind==="cancelled"||event.kind==="converted"){
    subject=event.kind==="converted"?"Booking converted to balance":"Booking cancelled";
    message="Reservation: "+period(event.old_date,event.old_start,event.old_end)+(event.kind==="converted"?"\nYour booking was converted to account balance.":"\nYour reservation was cancelled.");
   }else{if(await finish("skipped"))skipped++;continue;}
   client=new SMTPClient({connection:{hostname:"smtp.gmail.com",port:465,tls:true,auth:{username:sender,password}}});
   await client.send({from:"The Berry Smash <"+sender+">",to:email,subject:"The Berry Smash - "+subject,content:message,html:'<div style="font-family:Arial,sans-serif;color:#343D38"><h2 style="color:#B94B64">The Berry Smash</h2><h3 style="color:#52796F">'+esc(subject)+'</h3><p>'+esc(message).replace(/\n/g,"<br>")+'</p><p>Reservation: '+esc(b.id)+'</p></div>'});
   if(await finish("accepted"))accepted++;
  }catch{if(await finish("uncertain"))uncertain++;}
  finally{try{await client?.close();}catch{}}
 }
 return Response.json({accepted,uncertain,skipped,recordFailures},{status:recordFailures?503:200});
});
