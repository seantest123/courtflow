import {createClient} from "https://esm.sh/@supabase/supabase-js@2.49.4";
const headers={"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"authorization, x-client-info, apikey, content-type","Access-Control-Allow-Methods":"POST, OPTIONS","Content-Type":"application/json"};
const out=(status:number,body:unknown)=>new Response(JSON.stringify(body),{status,headers});
Deno.serve(async req=>{
 if(req.method==="OPTIONS")return new Response(null,{headers});
 if(req.method!=="POST")return out(405,{error:"Method not allowed"});
 const token=req.headers.get("Authorization");
 if(!token?.startsWith("Bearer "))return out(401,{error:"Authentication required"});
 const url=Deno.env.get("SUPABASE_URL")!;
 const user=createClient(url,Deno.env.get("SUPABASE_ANON_KEY")!,{global:{headers:{Authorization:token}},auth:{persistSession:false}});
 const {data:{user:actor},error}=await user.auth.getUser();
 if(error||!actor)return out(401,{error:"Authentication required"});
 const db=createClient(url,Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,{auth:{persistSession:false}});
 const admin=await db.rpc("is_admin",{uid:actor.id});
 if(admin.error||admin.data!==true)return out(403,{error:"Administrator required"});
 const sender=Deno.env.get("GMAIL_USER")||"",password=Deno.env.get("GMAIL_APP_PASSWORD")||"";
 const config={expected_sender:sender.trim()==="theberrysmash@gmail.com",password_length_valid:password.replace(/\s/g,"").length===16,contains_whitespace:/\s/.test(password)};
 if(!config.expected_sender||!config.password_length_valid||config.contains_whitespace)return out(200,{stage:"configuration",...config});
 let conn:Deno.TlsConn|undefined,stage="tls";
 let timer:number|undefined;
 try{
 timer=setTimeout(()=>{try{conn?.close();}catch{}},12000);
 conn=await Deno.connectTls({hostname:"smtp.gmail.com",port:465});
 const enc=new TextEncoder(),dec=new TextDecoder();let pending="";
 async function read(){
 while(true){
 const n=pending.indexOf("\n");
 if(n>=0){const line=pending.slice(0,n).trimEnd();pending=pending.slice(n+1);if(/^\d{3} /.test(line))return Number(line.slice(0,3));continue;}
 const buf=new Uint8Array(4096);const count=await conn!.read(buf);if(count===null)throw Error("closed");pending+=dec.decode(buf.subarray(0,count),{stream:true});if(pending.length>65536)throw Error("oversized");
 }}
 async function command(line:string){const bytes=enc.encode(line+"\r\n");let offset=0;while(offset<bytes.length)offset+=await conn!.write(bytes.subarray(offset));return await read();}
 stage="greeting";let code=await read();if(code!==220)return out(200,{stage,code});
 stage="ehlo";code=await command("EHLO theberrysmash.com");if(code!==250)return out(200,{stage,code});
 stage="authentication";code=await command("AUTH PLAIN "+btoa("\0"+sender+"\0"+password));
 if(code===235){stage="authenticated";return out(200,{stage,code,success:true});}
 return out(200,{stage,code,success:false});
 }catch(e){return out(200,{stage,success:false,error_type:e instanceof Error?e.name:"Unknown"});}
 finally{if(timer!==undefined)clearTimeout(timer);try{conn?.close();}catch{}}
});