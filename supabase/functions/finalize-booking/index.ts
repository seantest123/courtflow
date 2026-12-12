// The legacy automatic checkout is retired. Do not query the payment provider
// or create reservations from historic intents. Preserve records for manual review.
const headers={"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"authorization, x-client-info, apikey, content-type","Access-Control-Allow-Methods":"POST, OPTIONS","Cache-Control":"no-store"};
Deno.serve((req)=>{
 if(req.method==="OPTIONS")return new Response(null,{status:204,headers});
 return Response.json({status:"error",code:"legacy_payment_review_required",message:"Automatic payments are paused. If you previously paid, contact The Berry Smash for manual payment verification."},{status:410,headers});
});
