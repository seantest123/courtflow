import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.4";
import { SMTPClient } from "https://deno.land/x/denomailer@1.6.0/mod.ts";
const headers={"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"authorization, x-client-info, apikey, content-type","Access-Control-Allow-Methods":"POST, OPTIONS","Content-Type":"application/json"};
const reply=(status:number,body:unknown)=>new Response(JSON.stringify(body),{status,headers});
Deno.serve(async req=>{
 if(req.method==="OPTIONS")return new Response(null,{headers});
 if(req.method!=="POST")return reply(405,{error:"Method not allowed"});
 const token=req.headers.get("Authorization");
 if(!token?.startsWith("Bearer "))return reply(401,{error:"Authentication required"});
 const url=Deno.env.get("SUPABASE_URL")!;
 const user=createClient(url,Deno.env.get("SUPABASE_ANON_KEY")!,{global:{headers:{Authorization:token}},auth:{persistSession:false}});
 const {data:{user:actor},error:authError}=await user.auth.getUser();
 if(authError||!actor)return reply(401,{error:"Authentication required"});
 const db=createClient(url,Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,{auth:{persistSession:false}});
 const {data:admin,error:adminError}=await db.rpc("is_admin",{uid:actor.id});
 if(adminError||admin!==true)return reply(403,{error:"Administrator required"});
 let body;try{body=await req.json();}catch{return reply(400,{error:"Invalid request"});}
 const id=body?.feedback_id,message=typeof body?.message==="string"?body.message.trim():"";
 if(typeof id!=="string"||! /^[0-9a-f-]{36}$/i.test(id)||!message||message.length>4000)return reply(400,{error:"Invalid feedback or response"});
 const {data:feedback,error:lookupError}=await db.from("berry_feedback").select("id,email").eq("id",id).single();
 if(lookupError||!feedback)return reply(404,{error:"Feedback not found"});
 const recipient=feedback.email?.trim();
 if(!recipient||recipient.length>254||! /^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(recipient))return reply(400,{error:"No valid recipient"});
 const sender=Deno.env.get("GMAIL_USER"),password=Deno.env.get("GMAIL_APP_PASSWORD");
 if(!sender||!password)return reply(503,{error:"Email unavailable"});
 const {data:record,error:insertError}=await db.from("berry_feedback_replies").insert({feedback_id:id,admin_id:actor.id,recipient,message}).select("id").single();
 if(insertError||!record)return reply(insertError?.code==="23505"?409:503,{error:"Response already recorded or unavailable. Refresh before retrying."});
 let smtp:SMTPClient|undefined;
 let stage="smtp_connect_or_send";
 try{
 smtp=new SMTPClient({connection:{hostname:"smtp.gmail.com",port:465,tls:true,auth:{username:sender,password}}});
 await smtp.send({from:sender,to:recipient,subject:"The Berry Smash — Response to your feedback",content:"auto",html:"<p>"+message.replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/\r?\n/g,"<br>")+"</p>"});
 stage="record_acceptance";
 const {error}=await db.from("berry_feedback_replies").update({status:"accepted",accepted_at:new Date().toISOString()}).eq("id",record.id);
 if(error)throw error;
 return reply(200,{success:true,status:"accepted"});
 }catch(err){
 const detail=err instanceof Error?err.message:String(err);
 const code=detail.match(/\b(?:421|450|451|452|454|530|534|535|550|553|554)\b/)?.[0]||null;
 const category=/auth|credentials|password/i.test(detail)?"authentication":/timeout|timed out/i.test(detail)?"timeout":/connect|socket|tls|network/i.test(detail)?"connection":"other";
 console.error(JSON.stringify({event:"feedback_reply_failure",stage,category,smtp_code:code}));
 await db.from("berry_feedback_replies").update({status:"uncertain"}).eq("id",record.id).eq("status","sending");
 return reply(502,{error:"Sending outcome uncertain. Do not resend until checked."});
 }finally{try{await smtp?.close();}catch{}}
});
