import {createHmac,randomBytes,randomUUID,timingSafeEqual} from "node:crypto";
import {z} from "zod";
import {configuredGenerationStore} from "../jobs/runtime";
import {IdentityError,requireOrigin,digestToken,type Actor} from "./identity";
import {DEMO_CODE} from "../../shared/auth-preview";
import {errorResponse} from "./guest-handler";
const ids={a:"60000000-0000-4000-8000-000000000001",b:"60000000-0000-4000-8000-000000000002"} as const;
const ttl=3600;
function settings(){
  const key=process.env.GENERATION_CSRF_KEY??"",store=configuredGenerationStore();
  if(!store||!/^[a-f0-9]{64}$/.test(key))throw new IdentityError(503,"SERVICE_UNAVAILABLE","Akun fixture belum tersedia.");
  return {key:Buffer.from(key,"hex"),origin:process.env.APP_BASE_URL!,store};
}
type Config=ReturnType<typeof settings>;
const sign=(value:string,key:Buffer)=>createHmac("sha256",key).update("tp-local-account-v1\0"+value).digest("base64url");
const unauthorized=()=>new IdentityError(401,"AUTH_REQUIRED","Masuk akun fixture terlebih dahulu.");
function mutation(request:Request,c:Config){
  requireOrigin(request.headers,c.origin);
  if(request.headers.get("x-mock-account")!=="1")throw new IdentityError(403,"CSRF_INVALID","Permintaan akun tidak dapat diverifikasi.");
}
function rejectBearer(request:Request){if(request.headers.has("authorization"))throw unauthorized();}
function credential(request:Request,c:Config){
  rejectBearer(request);
  const matches=(request.headers.get("cookie")??"").split(";").map(v=>v.trim()).filter(v=>v.startsWith("tp_mock_account="));
  const token=matches.length===1?matches[0].slice("tp_mock_account=".length):"";
  const m=/^([ab])\.(\d{10})\.([A-Za-z0-9_-]{22})\.([A-Za-z0-9_-]{43})$/.exec(token);
  if(!m||Number(m[2])<=Math.floor(Date.now()/1000)||Number(m[2])>Math.floor(Date.now()/1000)+ttl||!timingSafeEqual(Buffer.from(m[4]),Buffer.from(sign(token.slice(0,token.lastIndexOf(".")),c.key))))throw unauthorized();
  const account=m[1] as keyof typeof ids;
  return {account,ownerId:ids[account],hash:digestToken(token)};
}
export function mockAccountActor(request:Request,write:boolean):Extract<Actor,{scope:"account"}>{
  const c=settings();if(write)mutation(request,c);
  const a=credential(request,c);
  if(!c.store.accountSession(a.ownerId,a.hash,"verify"))throw unauthorized();
  return {scope:"account",ownerId:a.ownerId};
}
const cookie=(v:string,max:number)=>"tp_mock_account="+v+"; Path=/api/v1; Max-Age="+max+"; HttpOnly; Secure; SameSite=Strict";
const headers=(value?:string)=>{const h=new Headers({"Cache-Control":"no-store","X-Request-ID":randomUUID()});if(value)h.set("Set-Cookie",value);return h;};
const empty=(clear=false)=>new Response(null,{status:204,headers:headers(clear?cookie("",0):undefined)});
async function body(request:Request):Promise<unknown>{
  const invalid=()=>new IdentityError(400,"MALFORMED_REQUEST","Permintaan tidak valid.");
  if(request.headers.get("content-type")!=="application/json")throw invalid();
  const reader=request.body?.getReader(),buf:Uint8Array[]=[];let total=0;
  if(!reader)throw invalid();
  for(;;){const {value,done}=await reader.read();if(done)break;total+=value.length;if(total>256){void reader.cancel().catch(()=>{});throw invalid();}buf.push(value);}
  try{return JSON.parse(Buffer.concat(buf).toString("utf8"));}catch{throw invalid();}
}
const fail=(e:unknown)=>e instanceof IdentityError?errorResponse(e.status,e.code,e.message):errorResponse(503,"SERVICE_UNAVAILABLE","Akun fixture sementara tidak tersedia. Silakan coba lagi.");
export async function mockAccount(request:Request){
  try{
    const c=settings();rejectBearer(request);
    if(request.method==="GET"){const a=credential(request,c);if(!c.store.accountSession(a.ownerId,a.hash,"verify"))throw unauthorized();return Response.json({account:a.account},{headers:headers()});}
    mutation(request,c);
    let prior:ReturnType<typeof credential>|undefined;
    try{prior=credential(request,c);}catch(e){if(!(e instanceof IdentityError&&e.status===401))throw e;}
    // Preserve the initiating cookie while an erasure is pending; only resume is allowed.
    if(prior&&c.store.eraseAccount(prior.ownerId,prior.hash,"status")==="pending")return errorResponse(409,"CONFLICT","Selesaikan penghapusan akun fixture terlebih dahulu.");
    if(request.method==="DELETE"){if(prior)c.store.accountSession(prior.ownerId,prior.hash,"logout");return empty(true);}
    const data=z.strictObject({account:z.enum(["a","b"]),code:z.literal(DEMO_CODE)}).safeParse(await body(request));
    if(!data.success)throw unauthorized();
    const account=data.data.account,expiry=Math.floor(Date.now()/1000)+ttl;
    const value=account+"."+expiry+"."+randomBytes(16).toString("base64url"),token=value+"."+sign(value,c.key);
    if(prior)c.store.accountSession(prior.ownerId,prior.hash,"logout");
    if(!c.store.accountSession(ids[account],digestToken(token),"create",new Date(expiry*1000).toISOString()))throw unauthorized();
    return Response.json({account},{headers:headers(cookie(token,ttl))});
  }catch(e){return fail(e);}
}
export async function reauthAccount(request:Request){
  try{
    const c=settings();mutation(request,c);
    const a=credential(request,c);
    if(!c.store.accountSession(a.ownerId,a.hash,"verify"))throw unauthorized();
    if(!z.strictObject({code:z.literal(DEMO_CODE)}).safeParse(await body(request)).success)return errorResponse(403,"REAUTH_REQUIRED","Kode fixture tidak cocok.");
    if(!c.store.accountSession(a.ownerId,a.hash,"reauth"))throw unauthorized();
    return empty();
  }catch(e){return fail(e);}
}
export async function eraseStatus(request:Request){
  try{
    const c=settings(),a=credential(request,c),state=c.store.eraseAccount(a.ownerId,a.hash,"status");
    return state==="pending"||state==="done"?Response.json({state},{headers:headers()}):errorResponse(404,"NOT_FOUND","Penghapusan tidak ditemukan.");
  }catch(e){return fail(e);}
}
export async function eraseAccount(request:Request){
  try{
    const c=settings();mutation(request,c);const a=credential(request,c);
    if(!z.strictObject({confirm:z.literal(true)}).safeParse(await body(request)).success)return errorResponse(422,"VALIDATION_ERROR","Konfirmasi penghapusan diperlukan.");
    const state=c.store.eraseAccount(a.ownerId,a.hash,"begin");
    if(state==="missing")throw unauthorized();
    if(state==="reauth")return errorResponse(403,"REAUTH_REQUIRED","Verifikasi ulang diperlukan.");
    if(state==="done"||state==="pending"&&c.store.eraseAccount(a.ownerId,a.hash,"finish")==="done")return empty(true);
    return errorResponse(503,"SERVICE_UNAVAILABLE","Penghapusan belum selesai. Coba lanjutkan kembali.");
  }catch(e){return fail(e);}
}
