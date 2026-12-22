import {mockAccountActor} from "../security/mock-account";
import {randomUUID} from "node:crypto";
import {canonicalRequest,fingerprint,generationRequestSchema,generationSchema,uuid} from "./contracts";
import {validateFixtureRequest} from "./solver";
import {disabledAccountVerifier,IdentityError,type AccountVerifier,type GuestIdentity} from "../security/identity";
import {errorResponse} from "../security/guest-handler";
import type {GenerationStore,Admission,Lookup} from "./store";
const MAX_BYTES=32768;
class RequestError extends Error{constructor(readonly status:number,readonly code:string){super(code);}}
const messages:Record<string,string>={
  MALFORMED_REQUEST:"Permintaan tidak valid.",PAYLOAD_TOO_LARGE:"Data terlalu besar.",VALIDATION_FAILED:"Pengaturan perjalanan tidak valid atau belum didukung dalam mode pengujian.",
  UNSUPPORTED_REGION:"Wilayah tidak tersedia.",INVALID_SELECTION:"Pilihan destinasi tidak valid.",LOCK_CONFLICT:"Jadwal terkunci tidak sesuai.",
  RESOURCE_NOT_FOUND:"Hasil perjalanan tidak tersedia.",GENERATION_EXPIRED:"Hasil itinerary telah kedaluwarsa. Buat ulang dari draft.",
  IDEMPOTENCY_MISMATCH:"Kunci permintaan telah dipakai untuk input berbeda.",RATE_LIMITED:"Antrean sementara penuh. Coba lagi nanti.",
  DATA_RIGHTS_BLOCKED:"Data tidak dapat digunakan.",SERVICE_UNAVAILABLE:"Pembuatan itinerary sementara tidak tersedia.",
};
async function readBody(request:Request){
  if(!/^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(request.headers.get("content-type")??""))throw new RequestError(400,"MALFORMED_REQUEST");
  const length=request.headers.get("content-length");
  if(length!==null&&(!/^\d+$/.test(length)||Number(length)>MAX_BYTES))throw new RequestError(413,"PAYLOAD_TOO_LARGE");
  if(!request.body)throw new RequestError(400,"MALFORMED_REQUEST");
  const reader=request.body.getReader();const chunks:Uint8Array[]=[];let total=0;
  for(;;){const {value,done}=await reader.read();if(done)break;total+=value.length;if(total>MAX_BYTES){void reader.cancel().catch(()=>{});throw new RequestError(413,"PAYLOAD_TOO_LARGE");}chunks.push(value);}
  try{return JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(Buffer.concat(chunks)));}catch{throw new RequestError(400,"MALFORMED_REQUEST");}
}
async function noBody(request:Request){
  if(request.headers.get("content-length")!==null&&request.headers.get("content-length")!=="0")throw new RequestError(400,"MALFORMED_REQUEST");
  if(request.body){const reader=request.body.getReader();if(!(await reader.read()).done){void reader.cancel().catch(()=>{});throw new RequestError(400,"MALFORMED_REQUEST");}}
}
function response(value:Admission|Lookup,id:string){
  switch(value.kind){
    case "expired":throw new RequestError(410,"GENERATION_EXPIRED");
    case "missing":throw new RequestError(404,"RESOURCE_NOT_FOUND");
    case "conflict":throw new RequestError(409,"IDEMPOTENCY_MISMATCH");
    case "limited":throw new RequestError(429,"RATE_LIMITED");
  }
  if(!("generation" in value))throw new Error("Invalid generation response");
  const body=generationSchema.parse(value.generation);
  const headers:Record<string,string>={"Cache-Control":"no-store","X-Request-ID":id};
  if(value.kind==="created"||value.kind==="replay")headers.Location="/api/v1/generations/"+body.id;
  if(value.kind==="replay")headers["X-Idempotent-Replay"]="true";
  return Response.json(body,{status:value.kind==="created"?202:200,headers});
}
export function generationHandler(store:GenerationStore|null,identity:GuestIdentity|null,verifier:AccountVerifier=disabledAccountVerifier){
  return async (request:Request,operation:"create"|"read"|"cancel",generationId?:string):Promise<Response>=>{
    const id=randomUUID();
    try{
      if(!store||!identity)throw new RequestError(503,"SERVICE_UNAVAILABLE");
      const actor=request.headers.get("x-mock-account")==="1"?mockAccountActor(request,operation!=="read"):await identity.resolve(request.headers,verifier,operation!=="read");
      if(operation==="create"){
        const key=request.headers.get("idempotency-key")??"";
        if(!/^[A-Za-z0-9._~-]{16,128}$/.test(key))throw new RequestError(400,"MALFORMED_REQUEST");
        const raw=await readBody(request),parsed=generationRequestSchema.safeParse(raw);
        if(!parsed.success)throw new RequestError(422,"VALIDATION_FAILED");
        const normalized=canonicalRequest(parsed.data),validation=validateFixtureRequest(normalized.cloudContext&&actor.scope==="account"&&normalized.intent==="generate"?{...normalized,cloudContext:null}:normalized);
        if(!validation.ok)throw new RequestError(validation.code==="DATA_RIGHTS_BLOCKED"?403:422,validation.code);
        const scope=actor.scope==="guest"?"guest:"+actor.guestId:"account:"+actor.ownerId;
        return response(store.admit(actor,key,fingerprint(scope,normalized),normalized),id);
      }
      if(!uuid.safeParse(generationId).success)throw new RequestError(400,"MALFORMED_REQUEST");
      if(operation==="cancel")await noBody(request);
      return response(operation==="read"?store.read(actor,generationId!):store.cancel(actor,generationId!),id);
    }catch(error){
      if(error instanceof IdentityError)return errorResponse(error.status,error.code,error.message,id);
      if(error instanceof RequestError)return errorResponse(error.status,error.code,messages[error.code]??messages.VALIDATION_FAILED,id);
      return errorResponse(503,"SERVICE_UNAVAILABLE",messages.SERVICE_UNAVAILABLE,id);
    }
  };
}
