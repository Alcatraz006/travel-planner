import {createHmac,randomBytes,timingSafeEqual} from "node:crypto";
import {fixtureConfiguration} from "../jobs/runtime";
import {IdentityError,requireOrigin,type Actor} from "./identity";
import {DEMO_CODE} from "../../shared/auth-preview";
import {errorResponse} from "./guest-handler";
const ids={a:"60000000-0000-4000-8000-000000000001",b:"60000000-0000-4000-8000-000000000002"} as const;
const ttl=3600;
function settings(){
  const key=process.env.GENERATION_CSRF_KEY??"";
  return fixtureConfiguration()&&/^[a-f0-9]{64}$/.test(key)?{key:Buffer.from(key,"hex"),origin:process.env.APP_BASE_URL!}:null;
}
const sign=(value:string,key:Buffer)=>createHmac("sha256",key).update("tp-local-account-v1\0"+value).digest("base64url");
export function mockAccountActor(request:Request,mutation:boolean):Extract<Actor,{scope:"account"}>{
  const config=settings();if(!config)throw new IdentityError(503,"SERVICE_UNAVAILABLE","Akun fixture belum tersedia.");
  if(mutation){requireOrigin(request.headers,config.origin);if(request.headers.get("x-mock-account")!=="1")throw new IdentityError(403,"CSRF_INVALID","Permintaan akun tidak dapat diverifikasi.");}
  const matches=(request.headers.get("cookie")??"").split(";").map(v=>v.trim()).filter(v=>v.startsWith("tp_mock_account="));
  const token=matches.length===1?matches[0].slice("tp_mock_account=".length):"";
  const m=/^([ab])\.(\d{10})\.([A-Za-z0-9_-]{22})\.([A-Za-z0-9_-]{43})$/.exec(token);
  if(!m||Number(m[2])<=Math.floor(Date.now()/1000)||Number(m[2])>Math.floor(Date.now()/1000)+ttl||!timingSafeEqual(Buffer.from(m[4]),Buffer.from(sign(token.slice(0,token.lastIndexOf(".")),config.key))))throw new IdentityError(401,"AUTH_REQUIRED","Masuk akun fixture terlebih dahulu.");
  return {scope:"account",ownerId:ids[m[1] as keyof typeof ids]};
}
const cookie=(v:string,max:number)=>"tp_mock_account="+v+"; Path=/api/v1; Max-Age="+max+"; HttpOnly; Secure; SameSite=Strict";
export async function mockAccount(request:Request){
  const config=settings();if(!config)return errorResponse(503,"SERVICE_UNAVAILABLE","Akun fixture belum tersedia.");
  try{
    if(request.method==="GET"){const a=mockAccountActor(request,false);return Response.json({account:a.ownerId===ids.a?"a":"b"},{headers:{"Cache-Control":"no-store"}});}
    requireOrigin(request.headers,config.origin);
    if(request.headers.get("x-mock-account")!=="1")throw new IdentityError(403,"CSRF_INVALID","Permintaan akun tidak dapat diverifikasi.");
    if(request.method==="DELETE")return new Response(null,{status:204,headers:{"Cache-Control":"no-store","Set-Cookie":cookie("",0)}});
    // Local-only fixed demo identities; no personal email or real OTP.
    if(request.headers.get("content-type")!=="application/json")throw new IdentityError(400,"MALFORMED_REQUEST","Permintaan tidak valid.");
    const reader=request.body?.getReader(),buf:Uint8Array[]=[];let total=0;
    if(!reader)throw new IdentityError(400,"MALFORMED_REQUEST","Permintaan tidak valid.");
    for(;;){const {value,done}=await reader.read();if(done)break;total+=value.length;if(total>256){void reader.cancel();throw new IdentityError(400,"MALFORMED_REQUEST","Permintaan tidak valid.");}buf.push(value);}
    let data;try{data=JSON.parse(Buffer.concat(buf).toString("utf8"));}catch{throw new IdentityError(400,"MALFORMED_REQUEST","Permintaan tidak valid.");}
    if(!data||!["a","b"].includes(data.account)||data.code!==DEMO_CODE||Object.keys(data).length!==2)throw new IdentityError(401,"AUTH_REQUIRED","Kode atau akun fixture tidak cocok.");
    const value=data.account+"."+(Math.floor(Date.now()/1000)+ttl)+"."+randomBytes(16).toString("base64url");
    return Response.json({account:data.account},{headers:{"Cache-Control":"no-store","Set-Cookie":cookie(value+"."+sign(value,config.key),ttl)}});
  }catch(e){return e instanceof IdentityError?errorResponse(e.status,e.code,e.message):errorResponse(503,"SERVICE_UNAVAILABLE","Akun fixture belum tersedia.");}
}
