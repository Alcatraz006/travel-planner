import {configuredGenerationStore} from "../jobs/runtime";
import {BootstrapLimit,GuestIdentity,MemoryGuestStore} from "./identity";
// Local development only. Shared across independently bundled route handlers.
const runtime=globalThis as typeof globalThis & {tpGuestRuntime?:{origin:string;service:GuestIdentity;mode:string}};
export function configuredIdentity():GuestIdentity|null {
  if(process.env.NODE_ENV!=="development"||process.env.AUTH_MODE!=="local-mock")return null;
  const origin=process.env.APP_BASE_URL??"";
  try {
    const parsed=new URL(origin);
    if(!["http:","https:"].includes(parsed.protocol)||!["localhost","127.0.0.1","[::1]"].includes(parsed.hostname)||parsed.origin!==origin)return null;
    const mode=process.env.GENERATION_MODE==="local-fixture"?"fixture":"memory";
    if(mode==="fixture"){
      const store=configuredGenerationStore(),key=process.env.GENERATION_CSRF_KEY??"";
      if(!store||!/^[a-f0-9]{64}$/.test(key))return null;
      // Persisted guest session and stable local test CSRF secret survive API process restart.
      if(runtime.tpGuestRuntime?.origin!==origin||runtime.tpGuestRuntime.mode!==mode)
        runtime.tpGuestRuntime={origin,mode,service:new GuestIdentity(store,new BootstrapLimit(),origin,Buffer.from(key,"hex"))};
    }else if(runtime.tpGuestRuntime?.origin!==origin||runtime.tpGuestRuntime.mode!==mode)
      runtime.tpGuestRuntime={origin,mode,service:new GuestIdentity(new MemoryGuestStore(),new BootstrapLimit(),origin)};
    return runtime.tpGuestRuntime.service;
  }catch{return null;}
}
