import { createHmac,randomBytes,randomUUID,timingSafeEqual } from "node:crypto";
import type { CatalogReadRepository } from "./read-repository";
import { errorResponse } from "../security/guest-handler";
import { BootstrapLimit } from "../security/identity";
type Operation="regions"|"region"|"categories"|"destinations"|"destination";
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
class CatalogError extends Error {
  constructor(readonly status:number,readonly code:string,message:string){super(message);}
}
const invalid=()=>new CatalogError(400,"MALFORMED_REQUEST","Parameter pencarian tidak valid.");
const cursorError=()=>new CatalogError(400,"INVALID_CURSOR","Cursor tidak valid. Mulai pencarian kembali.");
const missing=()=>new CatalogError(404,"RESOURCE_NOT_FOUND","Data tidak ditemukan.");
export const normalizeQuery=(q:string)=>q.normalize("NFKC").trim().replace(/\s+/gu," ").toLocaleLowerCase("id-ID");
const compare=(a:string,b:string)=>a===b?0:a<b?-1:1;
export function parseFilters(params:URLSearchParams,operation:Operation) {
  const allowed=operation==="regions"?["q","limit","cursor"]:operation==="destinations"?["q","limit","cursor","categoryId"]:[];
  for(const key of params.keys())if(!allowed.includes(key)||params.getAll(key).length!==1)throw invalid();
  const q=params.get("q"),limit=params.get("limit"),category=params.get("categoryId"),cursor=params.get("cursor");
  if(q!==null&&(q.length>100||!normalizeQuery(q)||normalizeQuery(q).length>100||/[\u0000-\u001f\u007f]/u.test(q)))throw invalid();
  if(limit!==null&&(!/^[1-9][0-9]?$/.test(limit)||Number(limit)>50))throw invalid();
  if(category!==null&&!UUID.test(category))throw invalid();
  if(cursor!==null&&(!cursor||cursor.length>512))throw cursorError();
  return {q:q===null?"":normalizeQuery(q),limit:limit===null?20:Number(limit),categoryId:category?.toLowerCase()??null,cursor};
}
class Cursors {
  constructor(private readonly secret:Buffer){}
  private mac(body:string){return createHmac("sha256",this.secret).update(body).digest("base64url");}
  make(scope:string,id:string) {
    const body=Buffer.from(JSON.stringify({v:1,scope,id})).toString("base64url");
    return body+"."+this.mac(body);
  }
  read(cursor:string,scope:string):string {
    try{
      if(cursor.length>512||!/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]{43}$/.test(cursor))throw cursorError();
      const [body,signature]=cursor.split(".");
      if(!timingSafeEqual(Buffer.from(signature),Buffer.from(this.mac(body))))throw cursorError();
      const value=JSON.parse(Buffer.from(body,"base64url").toString("utf8"));
      if(value.v!==1||value.scope!==scope||typeof value.id!=="string"||!UUID.test(value.id))throw cursorError();
      return value.id;
    }catch{throw cursorError();}
  }
}
export function discoveryHandler(repo:CatalogReadRepository|null,secret:Buffer=randomBytes(32),limiter=new BootstrapLimit(300,60_000)) {
  const cursors=new Cursors(secret);
  function page<T extends {id:string;name:string}>(data:T[],scope:string,limit:number,cursor:string|null) {
    const ordered=[...data].sort((a,b)=>compare(normalizeQuery(a.name),normalizeQuery(b.name))||compare(a.id,b.id));
    let start=0;
    if(cursor!==null){
      const anchor=cursors.read(cursor,scope);
      const index=ordered.findIndex(x=>x.id===anchor);
      if(index<0)throw cursorError(); // Rights/catalog changes invalidate a missing anchor; restart.
      start=index+1;
    }
    const items=ordered.slice(start,start+limit);
    return {items,nextCursor:start+items.length<ordered.length?cursors.make(scope,items.at(-1)!.id):null};
  }
  // Hash scope so cursors never contain raw user query, and remain bounded.
  const scope=(op:Operation,id:string|null,f:ReturnType<typeof parseFilters>)=>createHmac("sha256",secret).update(JSON.stringify([op,id,f.q,f.categoryId,f.limit])).digest("base64url");
  return (operation:Operation,request:Request,rawId?:string):Response=>{
    const requestId=randomUUID();
    if(!repo)return errorResponse(503,"SERVICE_UNAVAILABLE","Katalog belum tersedia.",requestId);
    try{
      if(!limiter.allow(Date.now()))throw new CatalogError(429,"RATE_LIMITED","Terlalu banyak permintaan. Coba lagi.");
      const f=parseFilters(new URL(request.url).searchParams,operation);
      const needsId=operation==="region"||operation==="destinations"||operation==="destination";
      if(needsId&&(!rawId||!UUID.test(rawId)))throw invalid();
      const id=rawId?.toLowerCase()??null;
      let result:unknown;
      if(operation==="regions")result=page(repo.regions().filter(r=>normalizeQuery(r.name+" "+r.slug+" "+r.disambiguation).includes(f.q)),scope(operation,null,f),f.limit,f.cursor);
      else if(operation==="categories")result={items:repo.categories()};
      else if(operation==="destination"){
        result=repo.destination(id!);
        if(!result)throw missing();
      }else{
        const region=repo.regions().find(r=>r.id===id);
        if(!region)throw missing();
        if(operation==="region")result=region;
        else result=page(repo.destinations(id!).filter(d=>normalizeQuery(d.name+" "+d.slug).includes(f.q)&&(!f.categoryId||d.categories.some(c=>c.id===f.categoryId))),scope(operation,id,f),f.limit,f.cursor);
      }
      return Response.json(result,{headers:{"Cache-Control":"no-store","X-Request-ID":requestId}});
    }catch(error){
      if(error instanceof CatalogError)return errorResponse(error.status,error.code,error.message,requestId);
      return errorResponse(500,"INTERNAL_ERROR","Terjadi kesalahan saat membaca katalog.",requestId);
    }
  };
}
