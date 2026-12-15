import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.4";
import { SMTPClient } from "https://deno.land/x/denomailer@1.6.0/mod.ts";

function matchesCurrentReservation(p:any,b:any,slots:any[]){
 if(!b||b.id!==p.booking_id||b.user_id!==p.user_id||b.payment_status!=="paid"||!Array.isArray(p.hours)||p.hours.length<1||p.hours.length>3||new Set(p.hours).size!==p.hours.length||p.hours.some((h:any)=>!Number.isInteger(h)||h<0||h>22)||!Array.isArray(slots)||slots.length!==p.hours.length)return false;
 if(p.amount===null||p.amount===undefined||String(p.amount).trim()===""||!Number.isFinite(Number(p.amount))||Number(p.amount)<=0||!/^\d{4}-\d{2}-\d{2}$/.test(p.slot_date)||!Number.isFinite(Date.parse(p.slot_date+"T00:00:00Z")))return false;
 const expected=new Set(p.hours.map((h:number)=>String(h).padStart(2,"0")+":00:00"));
 return slots.every(s=>s.status==="booked"&&s.slot_date===p.slot_date&&expected.delete(s.start_time)&&s.end_time===String(Number(s.start_time.slice(0,2))+1).padStart(2,"0")+":00:00")&&expected.size===0;
}

Deno.serve(async req => {
 const key=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
 if(!key) return new Response("Unavailable",{status:503});
 if(req.method!=="POST") return new Response("Method not allowed",{status:405});
 const candidate=req.headers.get("x-berry-worker-secret");
 if(!candidate || !/^[a-f0-9]{64}$/.test(candidate)) return new Response("Unauthorized",{status:401});
 const db=createClient(Deno.env.get("SUPABASE_URL")!,key,{auth:{persistSession:false}});
 const {data:authorized,error:authError}=await db.rpc("berry_verify_confirmation_worker",{candidate});
 if(authError || authorized!==true) return new Response("Unauthorized",{status:401});
 if(req.method!=="POST") return new Response("Method not allowed",{status:405});
 const sender=Deno.env.get("GMAIL_USER"), password=Deno.env.get("GMAIL_APP_PASSWORD");
 if(sender!=="theberrysmash@gmail.com" || !password || password.length!==16 || /\s/.test(password)) return new Response("SMTP unavailable",{status:503});

 const {data:jobs,error}=await db.from("berry_manual_confirmation_queue").select("payment_id,booking_id").eq("status","pending").order("created_at").limit(5);
 if(error) return new Response("Queue unavailable",{status:503});
 let accepted=0, uncertain=0;
 for(const job of jobs??[]){
 const {data:p,error:pe}=await db.from("berry_manual_payments").select("user_id,slot_date,hours,amount,status,booking_id").eq("id",job.payment_id).single();
 if(pe||!p||p.status!=="confirmed"||p.booking_id!==job.booking_id) continue;
 const {data:u,error:ue}=await db.auth.admin.getUserById(p.user_id);
 const email=u?.user?.email;
 if(ue||!email||!u.user.email_confirmed_at||!/^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(email)) continue;
 const {data:claim,error:ce}=await db.from("berry_manual_confirmation_queue").update({status:"sending",claimed_at:new Date().toISOString()}).eq("payment_id",job.payment_id).eq("status","pending").select("payment_id").maybeSingle();
 if(ce||!claim) continue;
 let client:SMTPClient|undefined;
 try{
 // A delayed confirmation must not describe an earlier reservation state.
 const [booking,slots]=await Promise.all([
  db.from("bookings").select("id,user_id,payment_status").eq("id",job.booking_id).maybeSingle(),
  db.from("booking_slots").select("slot_date,start_time,end_time,status").eq("booking_id",job.booking_id)
 ]);
 if(booking.error||slots.error||!matchesCurrentReservation(p,booking.data,slots.data))throw Error("Reservation changed or could not be confirmed");
 const times=[...p.hours].sort((a,b)=>a-b).map(h=>String(h).padStart(2,"0")+":00 - "+String(h+1).padStart(2,"0")+":00").join(", ");
 const date=new Intl.DateTimeFormat("en-PH",{dateStyle:"long",timeZone:"UTC"}).format(new Date(p.slot_date+"T00:00:00Z"));
 const amount=new Intl.NumberFormat("en-PH",{style:"currency",currency:"PHP"}).format(Number(p.amount));
 const details="Reservation: "+job.booking_id+"\nDate: "+date+"\nTime (Philippine time): "+times+"\nTotal paid: "+amount;
 const esc=(s:string)=>s.replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;");
 client=new SMTPClient({connection:{hostname:"smtp.gmail.com",port:465,tls:true,auth:{username:sender,password}}});
 await client.send({from:"The Berry Smash <"+sender+">",to:email,subject:"The Berry Smash - Booking confirmed",content:"Your payment has been verified and your reservation is confirmed.\n\n"+details+"\n\nView your booking at https://theberrysmash.com",html:'<div style="font-family:Arial,sans-serif;background:#FFF5F4;padding:24px;color:#343D38"><div style="max-width:600px;margin:auto;background:white;padding:24px"><h2 style="color:#B94B64">The Berry Smash</h2><h1 style="color:#52796F">Booking confirmed</h1><p>Your payment has been verified and your reservation is confirmed.</p><p style="background:#D8E5D5;padding:16px;line-height:1.8">'+esc(details).replace(/\n/g,"<br>")+'</p><p><a href="https://theberrysmash.com">View your booking</a></p></div></div>'});
 const {data:saved,error:save}=await db.from("berry_manual_confirmation_queue").update({status:"accepted",accepted_at:new Date().toISOString()}).eq("payment_id",job.payment_id).eq("status","sending").select("payment_id").maybeSingle();
 if(save||saved?.payment_id!==job.payment_id) throw Error("Acceptance record failed");
 accepted++;
 }catch{
 uncertain++;
 await db.from("berry_manual_confirmation_queue").update({status:"uncertain"}).eq("payment_id",job.payment_id).eq("status","sending");
 }finally{try{await client?.close();}catch{}}
 }
 return Response.json({accepted,uncertain});
});
