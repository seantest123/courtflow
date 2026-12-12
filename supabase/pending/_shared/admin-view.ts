import {createClient} from "https://esm.sh/@supabase/supabase-js@2.49.4";

export async function requireBookingAccess(db:any,courtId:string,adminToken:string|null,customerId:string){
  const {data:court,error:courtError}=await db.from("courts").select("status").eq("id",courtId).single();
  if(courtError||!court) throw Object.assign(new Error("Court unavailable"),{status:409});
  if(court.status==="active") return false;
  if(court.status==="maintenance_booking"&&adminToken){
    const url=Deno.env.get("SUPABASE_URL")!;
    const auth=createClient(url,Deno.env.get("SUPABASE_ANON_KEY")!,{auth:{persistSession:false}});
    const {data:{user},error:authError}=await auth.auth.getUser(adminToken);
    if(!authError&&user&&!user.is_anonymous){
      const {data:admin,error:adminError}=await db.from("users").select("is_admin").eq("id",user.id).single();
      if(!adminError&&admin?.is_admin===true){
        const {data:customer,error:customerError}=await db.auth.admin.getUserById(customerId);
        const email=customer?.user?.email?.trim().toLowerCase();
        if(!customerError&&email&&customer.user.email_confirmed_at){
          const {data:approved,error:allowError}=await db.from("berry_admin_view_test_accounts").select("email").eq("email",email).maybeSingle();
          if(!allowError&&approved)return true;
        }
        throw Object.assign(new Error("Customer account is not approved for Admin View"),{status:403});
      }
    }
  }
  throw Object.assign(new Error("Bookings are unavailable during maintenance"),{status:403});
}
