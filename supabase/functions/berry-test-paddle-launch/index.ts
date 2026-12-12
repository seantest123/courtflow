import { SMTPClient } from "https://deno.land/x/denomailer@1.6.0/mod.ts";
Deno.serve(async(req)=>{
 if(req.method!=="POST")return new Response("Method not allowed",{status:405});
 const secret=Deno.env.get("PADDLE_LAUNCH_TEST_SECRET");
 if(!secret||secret.length<32||req.headers.get("x-test-secret")!==secret)return new Response("Unauthorized",{status:401});
 const recipient=Deno.env.get("PADDLE_LAUNCH_TEST_RECIPIENT");
 if(!recipient)return new Response("Test recipient not configured",{status:503});
 const username=Deno.env.get("GMAIL_USER"),password=Deno.env.get("GMAIL_APP_PASSWORD");
 if(!username||!password)return new Response("SMTP unavailable",{status:503});
 const client=new SMTPClient({connection:{hostname:"smtp.gmail.com",port:465,tls:true,auth:{username,password}}});
 try{await client.send({from:username,to:recipient,subject:"[TEST] Paddle Rentals Are Officially Here! — The Berry Smash",content:"TEST ONLY — rentals are not live. The wait is over! Paddle rentals are now available at The Berry Smash. Visit https://theberrysmash.com/ to explore rentals. You received this one-time email because you subscribed to paddle rental updates.",html:'<div style="font-family:Arial,sans-serif;max-width:520px;margin:auto;color:#343d38"><p>TEST ONLY — rentals are not live.</p><h2>Paddle Rentals Are Officially Here!</h2><p>The wait is over! Paddle rentals are now available at The Berry Smash.</p><p>No paddle? No problem. Gear up for your next pickleball session.</p><p><a href="https://theberrysmash.com/" style="display:inline-block;background:#50664d;color:white;padding:12px 18px;border-radius:8px;text-decoration:none">Explore The Berry Smash</a></p><p>See you on the court!<br>The Berry Smash Team</p><small>You received this one-time announcement because you subscribed to paddle rental updates.</small></div>'}); return Response.json({sent:true,test:true});}
 catch{return new Response("Test delivery failed or uncertain; check inbox before retrying",{status:502});}
 finally{try{await client.close();}catch{}}
});