import { SMTPClient } from "https://deno.land/x/denomailer@1.6.0/mod.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

Deno.serve(async (req) => {
  if (req.method !== "POST") return new Response("Method not allowed", {status:405});
  const secret = Deno.env.get("PADDLE_LAUNCH_WORKER_SECRET");
  if (!secret || req.headers.get("x-worker-secret") !== secret) return new Response("Unauthorized",{status:401});
  // Explicit opt-in: never send from an unconfigured preview or test environment.
  if (Deno.env.get("PADDLE_LAUNCH_EMAIL_ENABLED") !== "true") return Response.json({disabled:true});
  const username = Deno.env.get("GMAIL_USER"), password = Deno.env.get("GMAIL_APP_PASSWORD");
  if (!username || !password) return new Response("SMTP unavailable",{status:503});
  const db = createClient(Deno.env.get("SUPABASE_URL")!,Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  const ready = async () => {
    const {data,error} = await db.from("berry_paddle_rental_settings").select("public_enabled,booking_addon_enabled").eq("id",1).single();
    if(error) throw error;
    return data.public_enabled && data.booking_addon_enabled;
  };
  try {
    if (!(await ready())) return Response.json({paused:true});
    const {data:campaign,error:ce}=await db.from("berry_paddle_launch_campaign").select("id").eq("id",1).maybeSingle();
    if(ce) throw ce;
    if(!campaign) return Response.json({paused:true});
    const {data:jobs,error:je}=await db.from("berry_paddle_launch_delivery").select("user_id,attempt_count").eq("status","queued").lt("attempt_count",3).limit(5);
    if(je) throw je;
    let sent=0, skipped=0, review=0;
    for(const job of jobs||[]){
      if(!(await ready())) break;
      const {data:claim,error:cl}=await db.from("berry_paddle_launch_delivery").update({status:"sending",claimed_at:new Date().toISOString(),attempt_count:job.attempt_count+1}).eq("user_id",job.user_id).eq("status","queued").eq("attempt_count",job.attempt_count).select("user_id").maybeSingle();
      if(cl) throw cl;
      if(!claim) continue;
      const finish=async(status:string)=>{
        const {error}=await db.from("berry_paddle_launch_delivery").update({status,...(status==="sent"?{sent_at:new Date().toISOString()}: {})}).eq("user_id",job.user_id).eq("status","sending");
        if(error) throw error;
      };
      let client:SMTPClient|undefined;
      let attempted=false;
      try{
        const [sub,verification,account]=await Promise.all([
          db.from("berry_paddle_launch_subscriptions").select("user_id").eq("user_id",job.user_id).maybeSingle(),
          db.from("berry_email_verifications").select("email,verified_at").eq("user_id",job.user_id).maybeSingle(),
          db.auth.admin.getUserById(job.user_id)
        ]);
        if(sub.error||verification.error||account.error) throw Error("Eligibility check failed");
        const user=account.data.user;
        if(!sub.data||!verification.data?.verified_at||!user?.email||user.is_anonymous||verification.data.email.toLowerCase()!==user.email.toLowerCase()){
          await finish("skipped"); skipped++; continue;
        }
        const {data:testAccounts,error:te}=await db.from("berry_admin_view_test_accounts").select("email");
        if(te) throw te;
        if(testAccounts.some(t=>t.email.toLowerCase()===user.email!.toLowerCase())){await finish("skipped");skipped++;continue;}
        if(!(await ready())){await finish(job.attempt_count+1>=3?"review":"queued");break;}
        client=new SMTPClient({connection:{hostname:"smtp.gmail.com",port:465,tls:true,auth:{username,password}}});
        attempted=true;
        await client.send({from:username,to:user.email,subject:"Paddle Rentals Are Officially Here! — The Berry Smash",content:"The wait is over! Paddle rentals are now available at The Berry Smash. Visit https://theberrysmash.com/ to explore rentals. You received this one-time email because you subscribed to paddle rental updates.",html:'<div style="font-family:Arial,sans-serif;max-width:520px;margin:auto;color:#343d38"><h2>Paddle Rentals Are Officially Here!</h2><p>The wait is over! Paddle rentals are now available at The Berry Smash.</p><p>No paddle? No problem. Gear up for your next pickleball session.</p><p><a href="https://theberrysmash.com/" style="display:inline-block;background:#50664d;color:white;padding:12px 18px;border-radius:8px;text-decoration:none">Explore The Berry Smash</a></p><p>See you on the court!<br>The Berry Smash Team</p><small>You received this one-time announcement because you subscribed to paddle rental updates.</small></div>'});
        await finish("sent");sent++;
      }catch{
        // SMTP acceptance can be ambiguous. Never automatically resend after an attempted send.
        await finish(attempted||job.attempt_count+1>=3?"review":"queued");review++;
      }finally{if(client)try{await client.close();}catch{/* delivery result already recorded */}}
    }
    return Response.json({sent,skipped,review});
  }catch{return new Response("Worker failed; inspect delivery records",{status:500});}
});
