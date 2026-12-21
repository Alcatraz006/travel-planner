import {BootstrapLimit,GuestIdentity,MemoryGuestStore} from "./identity";
// Local development only. Shared across independently bundled route handlers.
const runtime=globalThis as typeof globalThis & {tpGuestRuntime?:{origin:string;service:GuestIdentity}};
export function configuredIdentity():GuestIdentity|null {
  if(process.env.NODE_ENV!=="development"||process.env.AUTH_MODE!=="local-mock")return null;
  const origin=process.env.APP_BASE_URL??"";
  try {
    const parsed=new URL(origin);
    if(!["http:","https:"].includes(parsed.protocol)||!["localhost","127.0.0.1","[::1]"].includes(parsed.hostname)||parsed.origin!==origin)return null;
    if(runtime.tpGuestRuntime?.origin!==origin)runtime.tpGuestRuntime={origin,service:new GuestIdentity(new MemoryGuestStore(),new BootstrapLimit(),origin)};
    return runtime.tpGuestRuntime.service;
  }catch{return null;}
}
