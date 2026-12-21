import {randomUUID} from "node:crypto";
import type {Region,PointMatch,Warning} from "../../shared/contracts/generated";
import {pointResolutionSchema,pointResultSchema} from "../../shared/contracts/setup";
import {normalizeQuery} from "../catalog/discovery";
import {BootstrapLimit,disabledAccountVerifier,GuestIdentity,IdentityError} from "../security/identity";
import {errorResponse} from "../security/guest-handler";

export interface PointCatalog {
  regions():Region[];
  venues(regionId:string):{id:string;name:string}[];
}
class RequestError extends Error{
  constructor(readonly status:number,readonly code:string,message:string){super(message);}
}
const invalid=()=>new RequestError(400,"MALFORMED_REQUEST","Permintaan titik tidak valid.");
async function readBody(request:Request):Promise<unknown>{
  if(request.headers.get("content-type")?.split(";")[0].trim().toLowerCase()!=="application/json")throw invalid();
  const max=4096;
  const length=request.headers.get("content-length");
  if(length!==null&&(!/^\d+$/.test(length)||Number(length)>max))throw new RequestError(413,"PAYLOAD_TOO_LARGE","Permintaan terlalu besar.");
  const reader=request.body?.getReader();
  if(!reader)throw invalid();
  const decoder=new TextDecoder("utf-8",{fatal:true});let bytes=0,body="";
  try{
    for(;;){const part=await reader.read();if(part.done)break;bytes+=part.value.byteLength;
      if(bytes>max){void reader.cancel().catch(()=>{});throw new RequestError(413,"PAYLOAD_TOO_LARGE","Permintaan terlalu besar.");}
      body+=decoder.decode(part.value,{stream:true});
    }
    return JSON.parse(body+decoder.decode());
  }catch(e){if(e instanceof RequestError)throw e;throw invalid();}
}
const warning=(code:string,message:string):Warning=>({code,severity:"warning",affectedIds:[],message,suggestedAction:"Pilih referensi katalog atau simpan label yang belum terverifikasi."});
export function resolveIndependent(repo:PointCatalog,region:Region,query:string):{matches:PointMatch[];warnings:Warning[]} {
  const q=normalizeQuery(query);
  const candidates=repo.venues(region.id).filter(v=>normalizeQuery(v.name).includes(q))
    .sort((a,b)=>a.name.localeCompare(b.name,"id-ID")||a.id.localeCompare(b.id));
  const matches:PointMatch[]=candidates.slice(0,10).map(v=>({
    point:{kind:"venue",venueId:v.id,label:v.name},status:"resolved",displayLabel:v.name,
    source:{label:"Referensi venue katalog lokal; koordinat/rute belum diverifikasi",verifiedAt:null,status:"unknown"}
  }));
  if(normalizeQuery(region.name)===q&&matches.length<10)matches.push({
    point:{kind:"area",label:region.name},status:"unresolved",displayLabel:region.name,
    source:{label:"Wilayah katalog; bukan titik rute",verifiedAt:null,status:"unknown"}
  });
  const warnings:Warning[]=[];
  if(!matches.length)warnings.push(warning("POINT_NOT_FOUND","Tidak ditemukan referensi lokal."));
  if(matches.length>1)warnings.push(warning("POINT_AMBIGUOUS","Ada beberapa referensi. Pilih sendiri lokasi yang dimaksud."));
  if(candidates.length>10)warnings.push(warning("POINT_REFINE_QUERY","Persempit pencarian untuk hasil lainnya."));
  return {matches,warnings};
}
export function pointHandler(repo:PointCatalog|null,identity:GuestIdentity|null,limiter=new BootstrapLimit(120,60_000)){
  return async(request:Request):Promise<Response>=>{
    const requestId=randomUUID();
    if(!repo||!identity)return errorResponse(503,"SERVICE_UNAVAILABLE","Pencarian titik lokal belum tersedia.",requestId);
    try{
      await identity.resolve(request.headers,disabledAccountVerifier,true);
      if(!limiter.allow(Date.now()))throw new RequestError(429,"RATE_LIMITED","Terlalu banyak permintaan. Coba lagi.");
      if(new URL(request.url).search||!/^[-A-Za-z0-9._~]{16,128}$/.test(request.headers.get("idempotency-key")??""))throw invalid();
      const parsed=pointResolutionSchema.safeParse(await readBody(request));
      if(!parsed.success||!normalizeQuery(parsed.data.query)||normalizeQuery(parsed.data.query).length>160)throw invalid();
      const region=repo.regions().find(r=>r.id===parsed.data.regionId.toLowerCase()&&r.supported);
      if(!region)throw new RequestError(404,"RESOURCE_NOT_FOUND","Wilayah tidak tersedia.");
      const result=resolveIndependent(repo,region,parsed.data.query);
      // Explicit live flag does not enable a provider, reserve cost, or consume a paid request.
      if(parsed.data.allowLiveLookup)result.warnings.push(warning("LIVE_LOOKUP_DISABLED","Pencarian langsung tidak diaktifkan; hanya katalog lokal diperiksa."));
      if(!pointResultSchema.safeParse(result).success)throw Error("Invalid result");
      return Response.json(result,{headers:{"Cache-Control":"no-store","X-Request-ID":requestId}});
    }catch(e){
      if(e instanceof RequestError||e instanceof IdentityError)return errorResponse(e.status,e.code,e.message,requestId);
      return errorResponse(500,"INTERNAL_ERROR","Pencarian titik sementara gagal.",requestId);
    }
  };
}
