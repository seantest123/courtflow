// Enable only after transactional outbox and worker are ready.
// Legacy callers must not be permitted to send user-controlled mail.
Deno.serve(req=>new Response(null,{status:req.method==="OPTIONS"?204:410,headers:{"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"authorization, x-client-info, apikey, content-type","Access-Control-Allow-Methods":"POST, OPTIONS"}}));
