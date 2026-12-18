const headers={"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"authorization, x-client-info, apikey, content-type","Access-Control-Allow-Methods":"POST, OPTIONS","Cache-Control":"no-store"};
Deno.serve((req)=>{
 if(req.method==="OPTIONS")return new Response(null,{status:204,headers});
 return Response.json({error:"This checkout version has been retired. Please open the current Berry Smash website.",code:"legacy_checkout_retired"},{status:410,headers});
});