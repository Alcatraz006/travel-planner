import {isSession} from "../../shared/contracts/guards";
import {pointResultSchema} from "../../shared/contracts/setup";
export async function lookupPoint(regionId:string,query:string,signal:AbortSignal){
  const session=await fetch("/api/v1/guest-sessions",{method:"POST",credentials:"same-origin",cache:"no-store",signal});
  if(!session.ok)throw Error("SESSION_UNAVAILABLE");
  const dto:unknown=await session.json();
  if(!isSession(dto))throw Error("SESSION_UNAVAILABLE");
  const res=await fetch("/api/v1/points/resolve",{method:"POST",credentials:"same-origin",cache:"no-store",signal,
    headers:{"Content-Type":"application/json","X-CSRF-Token":dto.csrfToken,"Idempotency-Key":crypto.randomUUID()},
    body:JSON.stringify({regionId,query,allowLiveLookup:false})});
  if(!res.ok)throw Error("LOOKUP_UNAVAILABLE");
  const result=pointResultSchema.safeParse(await res.json());
  if(!result.success)throw Error("INVALID_RESPONSE");
  return result.data;
}
