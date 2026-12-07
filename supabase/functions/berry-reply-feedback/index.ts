import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.4";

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
 const diagnostic=body?.diagnostic===true;
 const id=body?.feedback_id,message=typeof body?.message==="string"?body.message.trim():"";
 if(!diagnostic&&(typeof id!=="string"||! /^[0-9a-f-]{36}$/i.test(id)||!message||message.length>4000))return reply(400,{error:"Invalid feedback or response"});
 const sender=Deno.env.get("GMAIL_USER")||"",password=Deno.env.get("GMAIL_APP_PASSWORD")||"";
 const config={expected_sender:sender==="theberrysmash@gmail.com",password_length_valid:password.length===16,contains_whitespace:/\s/.test(password)};
 if(!config.expected_sender||!config.password_length_valid||config.contains_whitespace)return reply(diagnostic?200:503,{stage:"configuration",...config});
 let recipient="",category="",record:{id:string}|null=null;
 if(!diagnostic){
 const {data:feedback,error:lookupError}=await db.from("berry_feedback").select("id,email,category").eq("id",id).single();
 if(lookupError||!feedback)return reply(404,{error:"Feedback not found"});
 category=String(feedback.category||"").toLowerCase();
 recipient=feedback.email?.trim()||"";
 if(!recipient||recipient.length>254||! /^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(recipient))return reply(400,{error:"No valid recipient"});
 const {data,error:insertError}=await db.from("berry_feedback_replies").insert({feedback_id:id,admin_id:actor.id,recipient,message}).select("id").single();
 if(insertError||!data)return reply(insertError?.code==="23505"?409:503,{error:"Response already recorded or unavailable. Refresh before retrying."});
 record=data;
 }
 let conn:Deno.TlsConn|undefined;
 let stage="tls",timer:number|undefined;
 try{
 conn=await Deno.connectTls({hostname:"smtp.gmail.com",port:465});
 timer=setTimeout(()=>{try{conn?.close();}catch{}},15000);
 const enc=new TextEncoder(),dec=new TextDecoder();let pending="";
 async function read(expected:number){
 while(true){
 const n=pending.indexOf("\n");
 if(n>=0){const line=pending.slice(0,n).trimEnd();pending=pending.slice(n+1);if(/^\d{3} /.test(line)){const code=Number(line.slice(0,3));if(code!==expected)throw Error("SMTP "+code);return;}continue;}
 const buf=new Uint8Array(4096);const count=await conn!.read(buf);if(count===null)throw Error("Connection closed");pending+=dec.decode(buf.subarray(0,count),{stream:true});if(pending.length>65536)throw Error("Response too large");
 }}
 async function write(value:string){const bytes=enc.encode(value);let offset=0;while(offset<bytes.length){const n=await conn!.write(bytes.subarray(offset));if(n<=0)throw Error("Connection closed");offset+=n;}}
 async function command(value:string,expected:number){await write(value+"\r\n");await read(expected);}
 stage="greeting";await read(220);
 stage="ehlo";await command("EHLO theberrysmash.com",250);
 stage="authentication";await command("AUTH PLAIN "+btoa("\0"+sender+"\0"+password),235);
 if(diagnostic)return reply(200,{stage:"authenticated",code:235,success:true});
 if(!record)throw Error("Missing record");
 if(!/^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Za-z0-9.-]+$/.test(recipient)||sender!=="theberrysmash@gmail.com")throw Error("Invalid envelope");
 stage="mail_from";await command("MAIL FROM:<"+sender+">",250);
 stage="recipient";await command("RCPT TO:<"+recipient+">",250);
 stage="data";await command("DATA",354);
 const escapeHtml=(v:string)=>v.replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;").replace(/'/g,"&#39;");
 const heading=category==="suggestion"?"Thank you for your suggestion.":category==="problem"||category==="report"?"An update regarding your reported concern.":category==="dispute"?"An update regarding your account.":"Thank you for your feedback.";
 const plain="The Berry Smash | Customer support\n\n"+heading+"\n\nOur response:\n"+message+"\n\nIf you have further questions, simply reply to this email.\n\nKind regards,\nThe Berry Smash Team\nhttps://theberrysmash.com\n\nYou received this email in response to feedback submitted through our website.";
 const html='<html lang="en"><body style="margin:0;background:#f4f6f5;font-family:Arial,sans-serif;color:#233b3d"><table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#f4f6f5"><tr><td align="center" style="padding:24px 12px"><table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:600px;background:#ffffff;border:1px solid #dce5e2"><tr><td style="background:#142e32;color:#ffffff;padding:26px 28px"><div style="font-size:25px;font-weight:bold">The Berry Smash</div><div style="font-size:12px;letter-spacing:2px;margin-top:7px">PICKLEBALL CLUB</div></td></tr><tr><td style="padding:28px;font-size:15px;line-height:1.7"><div style="font-size:12px;color:#52706e">CUSTOMER SUPPORT</div><h1 style="font-size:23px;line-height:1.3;margin:12px 0">'+escapeHtml(heading)+'</h1><p>We have reviewed your message and would like to share our response.</p><div style="background:#f4f7f6;border-left:3px solid #315457;padding:18px;margin:22px 0"><div style="font-size:12px;font-weight:bold;color:#315457;margin-bottom:10px">OUR RESPONSE</div><div>'+escapeHtml(message).replace(/\r\n|\r|\n/g,"<br>")+'</div></div><p>If you have any further questions, simply reply to this email.</p><p>Kind regards,<br><strong>The Berry Smash Team</strong></p></td></tr><tr><td style="border-top:1px solid #dce5e2;padding:20px 28px;font-size:12px;line-height:1.6;color:#526966"><a href="https://theberrysmash.com" style="color:#315457">theberrysmash.com</a><p>You received this email in response to feedback submitted through our website.</p></td></tr></table></td></tr></table></body></html>';
 const encode=(v:string)=>btoa(Array.from(enc.encode(v),b=>String.fromCharCode(b)).join("")).match(/.{1,76}/g)?.join("\r\n")||"";
 const boundary="berry_"+record.id;
 const mime=["From: The Berry Smash <"+sender+">","Reply-To: "+sender,"To: <"+recipient+">","Subject: The Berry Smash - Response to your feedback","Date: "+new Date().toUTCString(),"Message-ID: <"+record.id+"@gmail.com>","MIME-Version: 1.0",'Content-Type: multipart/alternative; boundary="'+boundary+'"',"","--"+boundary,"Content-Type: text/plain; charset=UTF-8","Content-Transfer-Encoding: base64","",encode(plain),"--"+boundary,"Content-Type: text/html; charset=UTF-8","Content-Transfer-Encoding: base64","",encode(html),"--"+boundary+"--"].join("\r\n");
 stage="message_acceptance";await command(mime+"\r\n.",250);
 stage="record_acceptance";
 const {error}=await db.from("berry_feedback_replies").update({status:"accepted",accepted_at:new Date().toISOString()}).eq("id",record.id);
 if(error)throw error;
 return reply(200,{success:true,status:"accepted"});
 }catch(err){
 const detail=err instanceof Error?err.message:String(err);
 const code=detail.match(/^SMTP ([0-9]{3})$/)?.[1]||null;
 const category=/auth|credentials|password/i.test(detail)?"authentication":/timeout|timed out/i.test(detail)?"timeout":/connect|socket|tls|network/i.test(detail)?"connection":"other";
 console.error(JSON.stringify({event:"feedback_reply_failure",stage,category,smtp_code:code}));
 if(diagnostic)return reply(200,{stage,success:false,smtp_code:code,error_type:err instanceof Error?err.name:"Unknown",connection_closed:/closed/i.test(detail)});
 if(record)await db.from("berry_feedback_replies").update({status:"uncertain"}).eq("id",record.id).eq("status","sending");
 return reply(502,{error:"Sending outcome uncertain. Do not resend until checked."});
 }finally{if(timer!==undefined)clearTimeout(timer);try{conn?.close();}catch{}}
});
