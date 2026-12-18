import {createClient} from "https://esm.sh/@supabase/supabase-js@2.49.4";
import {SMTPClient} from "https://deno.land/x/denomailer@1.6.0/mod.ts";

const esc=(s:unknown)=>String(s??"").replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;");
const money=(n:unknown)=>new Intl.NumberFormat("en-PH",{style:"currency",currency:"PHP"}).format(Number(n||0));
const when=(d:string,t:string)=>new Intl.DateTimeFormat("en-PH",{dateStyle:"long",timeZone:"UTC"}).format(new Date(d+"T00:00:00Z"))+" · "+String(t).slice(0,5)+" (Philippine time)";
const deadline=(v:string)=>new Date(v).toLocaleString("en-PH",{timeZone:"Asia/Manila",dateStyle:"long",timeStyle:"short"})+" (Philippine time)";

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

  const {data:jobs,error:claimError}=await db.rpc("berry_claim_event_email_notifications");
  if(claimError)return new Response("Queue unavailable",{status:503});

  let accepted=0,uncertain=0,skipped=0,recordFailures=0;
  for(const job of jobs??[]){
    let client:SMTPClient|undefined;
    const finish=async(status:"accepted"|"uncertain"|"skipped")=>{
      const {data,error}=await db.from("berry_event_notifications")
        .update({status,finished_at:new Date().toISOString()})
        .eq("id",job.id).eq("status","sending").select("id").maybeSingle();
      if(error||!data){recordFailures++;return false;}
      return true;
    };

    try{
      if(!job.user_id||!job.registration_id){if(await finish("skipped"))skipped++;continue;}

      const [{data:event,error:eventError},{data:registration,error:regError},{data:account,error:userError}]=await Promise.all([
        db.from("berry_events").select("id,title,status,event_date,start_time,end_time,cancellation_reason").eq("id",job.event_id).maybeSingle(),
        db.from("berry_event_registrations").select("id,event_id,user_id,state,amount,payment_method").eq("id",job.registration_id).maybeSingle(),
        db.auth.admin.getUserById(job.user_id)
      ]);
      if(eventError||regError||userError)throw Error("Notification lookup failed");

      const email=account?.user?.email;
      if(!event||!registration||registration.event_id!==job.event_id||registration.user_id!==job.user_id||
         !email||!account.user.email_confirmed_at||!/^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(email)){
        if(await finish("skipped"))skipped++;continue;
      }

      let subject="",message="";
      if(job.kind==="facility_cancelled"){
        if(event.status!=="cancelled"||registration.state!=="cancelled"){if(await finish("skipped"))skipped++;continue;}
        const reason=String(job.payload?.reason||event.cancellation_reason||"Facility cancellation");
        subject="Event cancelled — "+event.title;
        message=event.title+" has been cancelled by The Berry Smash.\nOriginal schedule: "+when(event.event_date,event.start_time)+"\nReason: "+reason+
          (registration.payment_method==="gcash"?"\nIf a verified GCash refund is due, open My Account to choose account balance, GCash or bank refund.":"");
      }else if(job.kind==="rescheduled"){
        if(!job.reschedule_id||event.status!=="published"||!["confirmed","admin_unpaid"].includes(registration.state)){if(await finish("skipped"))skipped++;continue;}
        const [{data:change,error:changeError},{data:response,error:responseError}]=await Promise.all([
          db.from("berry_event_reschedules").select("id,event_id,old_date,old_start,old_end,new_date,new_start,new_end,response_deadline").eq("id",job.reschedule_id).maybeSingle(),
          db.from("berry_event_reschedule_responses").select("registration_id,response").eq("reschedule_id",job.reschedule_id).eq("registration_id",registration.id).maybeSingle()
        ]);
        if(changeError||responseError)throw Error("Reschedule lookup failed");
        if(!change||change.event_id!==event.id||!response||response.response!==null){if(await finish("skipped"))skipped++;continue;}
        subject="Event schedule changed — "+event.title;
        message="The schedule for "+event.title+" has changed.\nPrevious: "+when(change.old_date,change.old_start)+
          "\nNew: "+when(change.new_date,change.new_start)+"\nPlease accept or decline in My Account by "+deadline(change.response_deadline)+".";
      }else if(job.kind==="refund_required"){
        const {data:refund,error:refundError}=await db.from("berry_event_refund_requests")
          .select("id,registration_id,user_id,amount,status,preference_deadline").eq("registration_id",registration.id).maybeSingle();
        if(refundError)throw Error("Refund lookup failed");
        if(!refund||refund.user_id!==job.user_id||refund.status!=="awaiting_preference"||!refund.preference_deadline||
           Date.parse(refund.preference_deadline)<=Date.now()){if(await finish("skipped"))skipped++;continue;}
        subject="Choose your event refund — "+event.title;
        message="A "+money(refund.amount)+" refund is available for "+event.title+
          ".\nChoose account balance, GCash or bank refund in My Account by "+deadline(refund.preference_deadline)+
          ".\nIf you do not choose by the deadline, the amount will be credited automatically to your account balance.";
      }else if(job.kind==="refund_completed"){
        const {data:refund,error:refundError}=await db.from("berry_event_refund_requests")
          .select("registration_id,user_id,amount,status,preference,completed_at").eq("registration_id",registration.id).maybeSingle();
        if(refundError)throw Error("Refund lookup failed");
        if(!refund||refund.user_id!==job.user_id||!["credited","refunded"].includes(refund.status)||!refund.completed_at){if(await finish("skipped"))skipped++;continue;}
        const method=refund.status==="credited"?"account balance":refund.preference==="bank"?"bank":refund.preference==="gcash"?"GCash":"manual refund";
        subject="Event refund completed — "+event.title;
        message="Your "+money(refund.amount)+" refund for "+event.title+" has been completed via "+method+".";
      }else{
        if(await finish("skipped"))skipped++;continue;
      }

      client=new SMTPClient({connection:{hostname:"smtp.gmail.com",port:465,tls:true,auth:{username:sender,password}}});
      await client.send({
        from:"The Berry Smash <"+sender+">",
        to:email,
        subject:"The Berry Smash - "+subject,
        content:message+"\n\nView your event details at https://theberrysmash.com/account",
        html:'<div style="font-family:Arial,sans-serif;background:#FFF5F4;padding:24px;color:#343D38"><div style="max-width:600px;margin:auto;background:white;padding:24px"><h2 style="color:#B94B64">The Berry Smash</h2><h3 style="color:#52796F">'+esc(subject)+'</h3><p style="line-height:1.7">'+esc(message).replace(/\n/g,"<br>")+'</p><p><a href="https://theberrysmash.com/account">View My Account</a></p></div></div>'
      });
      if(await finish("accepted"))accepted++;
    }catch{
      if(await finish("uncertain"))uncertain++;
    }finally{
      try{await client?.close();}catch{}
    }
  }

  return Response.json({accepted,uncertain,skipped,recordFailures},{status:recordFailures?503:200});
});
