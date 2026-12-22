import {createHash,randomBytes,randomUUID} from "node:crypto";
import {z} from "zod";
import {configuredGenerationStore} from "../jobs/runtime";
import {mockAccountActor} from "../security/mock-account";
import {IdentityError} from "../security/identity";
import {errorResponse} from "../security/guest-handler";
import {publicShareSchema,shareCreateSchema,shareCreatedSchema,sharePageSchema,shareSummarySchema} from "../../shared/contracts/share-fixture";
const hash=(v:string)=>createHash("sha256").update(v).digest("hex");
export const shareHeaders={"Cache-Control":"no-store","X-Robots-Tag":"noindex, nofollow","Referrer-Policy":"no-referrer"};
const uuid=z.uuid();
const outcome=z.strictObject({kind:z.enum(["missing","invalid","invalid_cursor","conflict","limited","created","ok","replay"]),data:z.unknown().optional()});
class Fault extends Error{constructor(readonly status:number,readonly code:string){super(code);}}
async function payload(r:Request){
  if(!/^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(r.headers.get("content-type")??"")||!r.body)throw new Fault(400,"MALFORMED_REQUEST");
  const reader=r.body.getReader(),chunks:Uint8Array[]=[];let bytes=0;
  for(;;){const {value,done}=await reader.read();if(done)break;bytes+=value.length;if(bytes>2048){void reader.cancel().catch(()=>{});throw new Fault(413,"PAYLOAD_TOO_LARGE");}chunks.push(value);}
  try{return JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(Buffer.concat(chunks)));}catch{throw new Fault(400,"MALFORMED_REQUEST");}
}
export async function ownerShares(r:Request,op:"list"|"create"|"revoke",trip:string,share:string|null=null){
  const requestId=randomUUID();
  try{
    const store=configuredGenerationStore();if(!store)throw new Fault(503,"SERVICE_UNAVAILABLE");
    if(r.headers.has("authorization"))throw new Fault(401,"AUTH_REQUIRED");
    const owner=mockAccountActor(r,op!=="list").ownerId;
    if(!uuid.safeParse(trip).success||share!==null&&!uuid.safeParse(share).success)throw new Fault(400,"MALFORMED_REQUEST");
    const q=new URL(r.url).searchParams,cursor=q.get("cursor"),limit=q.has("limit")?Number(q.get("limit")):20;
    if(op!=="list"&&q.size||Array.from(q.keys()).some(k=>!["cursor","limit"].includes(k))||q.getAll("limit").length>1||q.getAll("cursor").length>1||cursor&&!uuid.safeParse(cursor).success||cursor===""||!Number.isInteger(limit)||limit<1||limit>50)throw new Fault(400,"MALFORMED_REQUEST");
    let body:unknown=null,key:string|null=null,fingerprint:string|null=null,token:string|null=null;
    if(op!=="list"){
      key=r.headers.get("idempotency-key");if(!key||!/^[A-Za-z0-9._~-]{16,128}$/.test(key))throw new Fault(400,"MALFORMED_REQUEST");
      if(op==="create"){
        const parsed=shareCreateSchema.safeParse(await payload(r));if(!parsed.success)throw new Fault(422,"VALIDATION_FAILED");
        body=parsed.data;token=randomBytes(32).toString("base64url");
      }else if(r.body){const reader=r.body.getReader();if(!(await reader.read()).done){void reader.cancel().catch(()=>{});throw new Fault(400,"MALFORMED_REQUEST");}}
      fingerprint=hash(JSON.stringify({owner,op,trip,share,body}));
    }
    const result=outcome.parse(store.shareCommand(owner,op,trip,share,key,fingerprint,token?hash(token):null,body,cursor,limit));
    const errors={missing:[404,"RESOURCE_NOT_FOUND"],invalid:[422,"VALIDATION_FAILED"],invalid_cursor:[400,"MALFORMED_REQUEST"],conflict:[409,"CONFLICT_REQUIRES_REVIEW"],limited:[429,"RATE_LIMITED"]} as const;
    if(result.kind in errors){const [status,code]=errors[result.kind as keyof typeof errors];throw new Fault(status,code);}
    const headers=new Headers({...shareHeaders,"X-Request-ID":requestId});
    if(result.kind==="replay")headers.set("X-Idempotent-Replay","true");
    if(op==="revoke")return new Response(null,{status:204,headers});
    if(op==="list")return Response.json(sharePageSchema.parse(result.data),{headers});
    const summary=shareSummarySchema.parse(result.data);
    const created=shareCreatedSchema.parse({share:summary,url:result.kind==="created"&&token?new URL("/share/"+token,process.env.APP_BASE_URL).href:null,replayed:result.kind==="replay"});
    return Response.json(created,{status:result.kind==="created"?201:200,headers});
  }catch(e){
    if(e instanceof IdentityError)return errorResponse(e.status,e.code,e.message,requestId);
    if(e instanceof Fault)return errorResponse(e.status,e.code,e.status===404?"Perjalanan atau tautan tidak tersedia.":e.status===409?"Permintaan berbeda dari operasi sebelumnya.":"Permintaan berbagi tidak valid atau belum tersedia.",requestId);
    return errorResponse(503,"SERVICE_UNAVAILABLE","Berbagi fixture sementara tidak tersedia.",requestId);
  }
}
// A bounded local process-wide public read limit; no identity or token retained.
const state=globalThis as typeof globalThis & {tpShareReads?:{minute:number;count:number}};
function admitRead(){const minute=Math.floor(Date.now()/60000);if(state.tpShareReads?.minute!==minute)state.tpShareReads={minute,count:0};return ++state.tpShareReads.count<=240;}
export function readPublicShare(token:string){
  if(!admitRead())return {status:429 as const,data:null};
  const store=configuredGenerationStore();
  if(!store||!/^[A-Za-z0-9_-]{43}$/.test(token))return {status:404 as const,data:null};
  try{const result=publicShareSchema.safeParse(store.readShare(hash(token)));return result.success?{status:200 as const,data:result.data}:{status:404 as const,data:null};}
  catch{return {status:503 as const,data:null};}
}
export function publicShare(token:string){
  const result=readPublicShare(token),requestId=randomUUID();
  if(result.status===200)return Response.json(result.data,{headers:{...shareHeaders,"X-Request-ID":requestId}});
  const response=errorResponse(result.status,result.status===404?"RESOURCE_NOT_FOUND":result.status===429?"RATE_LIMITED":"SERVICE_UNAVAILABLE","Tautan tidak tersedia.",requestId);
  for(const [k,v] of Object.entries(shareHeaders))response.headers.set(k,v);
  return response;
}
