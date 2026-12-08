export async function requireBookingAccess(db:any,userId:string,courtId:string,adminViewRequested:boolean){
  const {data:court,error:courtError}=await db.from("courts").select("status").eq("id",courtId).single();
  if(courtError||!court) throw Object.assign(new Error("Court unavailable"),{status:409});
  if(court.status==="active") return;
  if(court.status==="maintenance_booking"&&adminViewRequested===true){
    const {data:user,error:userError}=await db.from("users").select("is_admin").eq("id",userId).single();
    if(!userError&&user?.is_admin===true) return;
  }
  throw Object.assign(new Error("Bookings are unavailable during maintenance"),{status:403});
}
