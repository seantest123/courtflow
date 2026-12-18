import {createClient} from "https://esm.sh/@supabase/supabase-js@2.49.4";
const headers={"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"authorization, apikey, x-client-info, content-type","Access-Control-Allow-Methods":"POST, OPTIONS","Content-Type":"application/json"};
const reply=(status:number,data:unknown)=>new Response(JSON.stringify(data),{status,headers});
Deno.serve(async req=>{
 if(req.method==="OPTIONS")return new Response(null,{status:204,headers});
 if(req.method!=="POST")return reply(405,{error:"Method not allowed"});
 try{
 const token=req.headers.get("Authorization")?.match(/^Bearer (.+)$/i)?.[1];
 if(!token)return reply(401,{error:"Login required"});
 const db=createClient(Deno.env.get("SUPABASE_URL")!,Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,{auth:{persistSession:false}});
 const {data:{user},error}=await db.auth.getUser(token);
 if(error||!user||user.is_anonymous)return reply(401,{error:"Login required"});
 const raw=await req.text();if(raw.length>1024)return reply(413,{error:"Request too large"});
 const b=JSON.parse(raw);
 if(b?.noFundsTransferred!==true||typeof b.paymentId!=="string"||!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(b.paymentId))return reply(400,{error:"Invalid cancellation request"});
 const result=await db.rpc("berry_cancel_unpaid_manual",{p_user:user.id,p_id:b.paymentId});
 if(result.error||result.data?.success!==true)return reply(409,{error:"Reservation cannot be cancelled. Refresh your status."});
 return reply(200,result.data);
 }catch{return reply(400,{error:"Unable to process request"});}
});