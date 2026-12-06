// Visual preview only. No network client or production credentials.
const unavailable={message:"Design preview only — transactions are disabled."};
const court={id:"preview-court",hours_start:"06:00:00",hours_end:"23:00:00",status:"active",price_per_hour:300};
function query(table){
 let single=false;
 const result=()=>({data:single?(table==="courts"?court:table==="berry_booking_settings"?{mode:"automatic"}:null):table==="courts"?[court]:[],error:null,count:0});
 const proxy=new Proxy({}, {get(_,key){if(key==="then")return (resolve,reject)=>Promise.resolve(result()).then(resolve,reject);if(key==="single"||key==="maybeSingle")return ()=>{single=true;return proxy};if(["insert","update","delete","upsert"].includes(key))return ()=>blocked;return ()=>proxy;}});
 return proxy;
}
const blocked=new Proxy({}, {get(_,key){if(key==="then")return (resolve,reject)=>Promise.resolve({data:null,error:unavailable}).then(resolve,reject);return ()=>blocked;}});
const client={from:query,rpc:async()=>({data:[],error:null}),functions:{invoke:async(name,options)=>name==="berry-review-manual-payment"&&options?.body?.action==="list"?({data:{success:true,payments:[]},error:null}):({data:null,error:unavailable})},auth:{getSession:async()=>({data:{session:null}}),onAuthStateChange:()=>({data:{subscription:{unsubscribe(){}}}}),signOut:async()=>({error:null}),signInWithPassword:async()=>({error:unavailable}),signUp:async()=>({error:unavailable}),resetPasswordForEmail:async()=>({error:unavailable}),updateUser:async()=>({error:unavailable})},storage:{from:()=>blocked}};
export const supabase=client;
export const supabaseAdmin=client;
