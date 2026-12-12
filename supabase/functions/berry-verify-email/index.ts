import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { SMTPClient } from "https://deno.land/x/denomailer@1.6.0/mod.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const cors={"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"authorization, x-client-info, apikey, content-type"};
const db=createClient(Deno.env.get("SUPABASE_URL")!,Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
const enc=new TextEncoder();
async function hash(s:string){const b=await crypto.subtle.digest("SHA-256",enc.encode(s));return [...new Uint8Array(b)].map(x=>x.toString(16).padStart(2,"0")).join("");}
function token(){const a=crypto.getRandomValues(new Uint8Array(32));return btoa(String.fromCharCode(...a)).replaceAll("+","-").replaceAll("/","_").replaceAll("=","");}
function redirect(location:string){return new Response(null,{status:302,headers:{Location:location}});}

serve(async(req)=>{
 if(req.method==="OPTIONS")return new Response("ok",{headers:cors});
 const url=new URL(req.url);
 if(req.method==="GET"){
   const raw=url.searchParams.get("token")||"";
   if(!/^[A-Za-z0-9_-]{43}$/.test(raw))return redirect("https://theberrysmash.com/?email_verify=invalid");
   const h=await hash(raw);
   const {data:v}=await db.from("berry_email_verifications").select("user_id,email,token_expires_at,verified_at").eq("token_hash",h).maybeSingle();
   if(!v||v.verified_at||!v.token_expires_at||new Date(v.token_expires_at)<=new Date())return redirect("https://theberrysmash.com/?email_verify=expired");
   const {data:u}=await db.auth.admin.getUserById(v.user_id);
   if(!u?.user?.email||u.user.is_anonymous||u.user.email.toLowerCase()!==v.email.toLowerCase())return redirect("https://theberrysmash.com/?email_verify=invalid");
   const {data:consumed,error}=await db.from("berry_email_verifications").update({verified_at:new Date().toISOString(),token_hash:null,token_expires_at:null}).eq("user_id",v.user_id).eq("token_hash",h).is("verified_at",null).gt("token_expires_at",new Date().toISOString()).select("user_id").maybeSingle();
   return redirect(error?"https://theberrysmash.com/?email_verify=error":consumed?"https://theberrysmash.com/?email_verify=success":"https://theberrysmash.com/?email_verify=expired");
 }
 if(req.method!=="POST")return new Response(JSON.stringify({error:"Method not allowed"}),{status:405,headers:{...cors,"Content-Type":"application/json"}});
 const auth=req.headers.get("authorization")||"";
 const jwt=auth.startsWith("Bearer ")?auth.slice(7):"";
 const {data:{user},error:authErr}=await db.auth.getUser(jwt);
 if(authErr||!user?.id||user.is_anonymous||!user.email||user.email.length>254||!/^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(user.email))return new Response(JSON.stringify({error:"Unauthorized"}),{status:401,headers:{...cors,"Content-Type":"application/json"}});
 const raw=token(),h=await hash(raw);
 const {data:claim,error:saveErr}=await db.rpc("berry_claim_verification_email",{p_user:user.id,p_email:user.email,p_hash:h});
 if(saveErr)return new Response(JSON.stringify({error:"Unable to create verification request."}),{status:500,headers:{...cors,"Content-Type":"application/json"}});
 if(claim==="verified")return new Response(JSON.stringify({verified:true}),{headers:{...cors,"Content-Type":"application/json"}});
 if(claim==="cooldown")return new Response(JSON.stringify({error:"Please wait a minute before requesting another email."}),{status:429,headers:{...cors,"Content-Type":"application/json"}});
 if(claim!=="claimed")return new Response(JSON.stringify({error:"Unable to create verification request."}),{status:503,headers:{...cors,"Content-Type":"application/json"}});
 const escapedEmail=user.email.replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;");
 const verifyUrl="https://uxmhsigqahdsgianqlof.supabase.co/functions/v1/berry-verify-email?token="+encodeURIComponent(raw);
 const client=new SMTPClient({connection:{hostname:"smtp.gmail.com",port:465,tls:true,auth:{username:Deno.env.get("GMAIL_USER"),password:Deno.env.get("GMAIL_APP_PASSWORD")}}});
 try{await client.send({from:Deno.env.get("GMAIL_USER"),to:user.email,subject:"Verify your email — The Berry Smash",content:"Verify your email to unlock account features: "+verifyUrl,html:`<div style="font-family:Arial,sans-serif;max-width:520px;margin:auto"><h2 style="color:#343d38">Verify your email</h2><p>Confirm <strong>${escapedEmail}</strong> to unlock booking reminders, profile picture changes, and display-name changes.</p><p><a href="${verifyUrl}" style="display:inline-block;background:#343d38;color:white;padding:12px 18px;border-radius:8px;text-decoration:none">Verify email</a></p><p style="color:#6e7772;font-size:12px">This link expires in 30 minutes.</p></div>`});await client.close();}catch{try{await client.close();}catch{}return new Response(JSON.stringify({error:"Verification email could not be sent."}),{status:500,headers:{...cors,"Content-Type":"application/json"}});}
 return new Response(JSON.stringify({sent:true}),{headers:{...cors,"Content-Type":"application/json"}});
});