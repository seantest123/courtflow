// Retired legacy checkout. Automatic payments are deferred.
const cors={"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"authorization, x-client-info, apikey, content-type","Access-Control-Allow-Methods":"POST, OPTIONS"};
Deno.serve((req)=>{
 if(req.method==="OPTIONS")return new Response(null,{headers:cors});
 return Response.json({error:"Online payments are temporarily unavailable.",code:"checkout_paused"},{status:503,headers:cors});
});
