import {createHash,randomUUID} from "node:crypto";
import {z} from "zod";
import {configuredGenerationStore} from "../jobs/runtime";
import {configuredIdentity} from "../security/runtime";
import {mockAccountActor} from "../security/mock-account";
import {IdentityError} from "../security/identity";
import {errorResponse} from "../security/guest-handler";
import {canonicalRequest} from "../jobs/contracts";
import {validateFixtureRequest} from "../jobs/solver";
import {createSchema,patchSchema,acceptSchema,tripSchema,tripPageSchema,revisionSchema,revisionPageSchema} from "../../shared/contracts/trip-fixture";
import type {PlanInput} from "../../shared/contracts/generated";
type Op="list"|"create"|"read"|"patch"|"delete"|"revisions"|"revision"|"accept";
class Fault extends Error{constructor(readonly status:number,readonly code:string){super(code);}}
const id=z.uuid(),mutation=(op:Op)=>["create","patch","delete","accept"].includes(op);
async function payload(request:Request){
  if(!/^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(request.headers.get("content-type")??"")||!request.body)throw new Fault(400,"MALFORMED_REQUEST");
  const reader=request.body.getReader(),chunks:Uint8Array[]=[];let size=0;
  for(;;){const {value,done}=await reader.read();if(done)break;size+=value.length;if(size>32768){void reader.cancel().catch(()=>{});throw new Fault(413,"PAYLOAD_TOO_LARGE");}chunks.push(value);}
  try{return JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(Buffer.concat(chunks)));}catch{throw new Fault(400,"MALFORMED_REQUEST");}
}
function normalized(input:PlanInput){
  const q=canonicalRequest({intent:"generate",input,cloudContext:null,edit:null});
  if(!validateFixtureRequest(q).ok)throw new Fault(422,"VALIDATION_FAILED");
  return q.input;
}
const outcome=z.strictObject({kind:z.enum(["missing","expired","conflict","invalid","limited","ok","created","replay"]),data:z.unknown().optional()});
export async function trips(request:Request,op:Op,tripId:string|null=null,revisionId:string|null=null){
  const reqId=randomUUID();
  try{
    const store=configuredGenerationStore(),identity=configuredIdentity();
    if(!store||!identity)throw new Fault(503,"SERVICE_UNAVAILABLE");
    const owner=mockAccountActor(request,mutation(op)).ownerId;
    if((tripId!==null&&!id.safeParse(tripId).success)||(revisionId!==null&&!id.safeParse(revisionId).success))throw new Fault(400,"MALFORMED_REQUEST");
    const url=new URL(request.url),cursor=url.searchParams.get("cursor"),limitParam=url.searchParams.get("limit"),limit=limitParam===null?20:Number(limitParam);
    if((cursor!==null&&!id.safeParse(cursor).success)||!Number.isInteger(limit)||limit<1||limit>50||Array.from(url.searchParams.keys()).some(k=>!["cursor","limit"].includes(k))||url.searchParams.getAll("cursor").length>1||url.searchParams.getAll("limit").length>1)throw new Fault(400,"MALFORMED_REQUEST");
    let body:unknown=null,key:string|null=null,hash:string|null=null,guest:string|null=null;
    if(mutation(op)){
      key=request.headers.get("idempotency-key");if(!key||!/^[A-Za-z0-9._~-]{16,128}$/.test(key))throw new Fault(400,"MALFORMED_REQUEST");
      if(op==="create"){
        const parsed=createSchema.safeParse(await payload(request));if(!parsed.success)throw new Fault(422,"VALIDATION_FAILED");
        const b=parsed.data;body={...b,draft:{...b.draft,input:normalized(b.draft.input)}};
        if(!b.generationId&&b.partialAcknowledged)throw new Fault(422,"VALIDATION_FAILED");
        if(b.generationId&&request.headers.has("x-csrf-token")){
          const a=identity.guest(request.headers,true);if(a.scope==="guest")guest=a.guestId;
        }
      }else if(op==="patch"){
        const parsed=patchSchema.safeParse(await payload(request));if(!parsed.success)throw new Fault(422,"VALIDATION_FAILED");
        body={...parsed.data,...(parsed.data.input?{input:normalized(parsed.data.input)}:{})};
      }else if(op==="accept"){
        const parsed=acceptSchema.safeParse(await payload(request));if(!parsed.success)throw new Fault(422,"VALIDATION_FAILED");body=parsed.data;
      }else if(request.body!==null){const reader=request.body.getReader();if(!(await reader.read()).done){void reader.cancel().catch(()=>{});throw new Fault(400,"MALFORMED_REQUEST");}}
      // Canonical semantic hash, bound to actor, operation and target. Reuse stable generation fingerprint helper.
      hash=createHash("sha256").update(JSON.stringify({owner,op,tripId,body})).digest("hex");
    }
    const result=outcome.parse(store.tripCommand(owner,guest,op,tripId,revisionId,key,hash,body,cursor,limit));
    const errors={missing:[404,"RESOURCE_NOT_FOUND"],expired:[410,"GENERATION_EXPIRED"],conflict:[409,"CONFLICT_REQUIRES_REVIEW"],invalid:[422,"VALIDATION_FAILED"],limited:[429,"RATE_LIMITED"]} as const;
    if(result.kind in errors){const [status,code]=errors[result.kind as keyof typeof errors];throw new Fault(status,code);}
    const headers=new Headers({"Cache-Control":"no-store","X-Request-ID":reqId});
    if(result.kind==="replay")headers.set("X-Idempotent-Replay","true");
    if(op==="delete")return new Response(null,{status:204,headers});
    const schema=op==="list"?tripPageSchema:op==="revisions"?revisionPageSchema:op==="revision"||op==="accept"?revisionSchema:tripSchema;
    const data=schema.parse(result.data);
    if(result.kind==="created")headers.set("Location",op==="create"?"/api/v1/trips/"+("id" in data?data.id:""):"/api/v1/trips/"+tripId+"/revisions/"+("id" in data?data.id:""));
    return Response.json(data,{status:result.kind==="created"?201:200,headers});
  }catch(e){
    if(e instanceof IdentityError)return errorResponse(e.status,e.code,e.message,reqId);
    if(e instanceof Fault)return errorResponse(e.status,e.code,e.status===409?"Versi atau permintaan bertentangan. Tinjau ulang perjalanan.":e.status===410?"Proposal telah kedaluwarsa.":e.status===404?"Perjalanan atau proposal tidak tersedia.":"Permintaan perjalanan tidak valid atau belum tersedia.",reqId);
    return errorResponse(503,"SERVICE_UNAVAILABLE","Penyimpanan fixture sementara tidak tersedia.",reqId);
  }
}
