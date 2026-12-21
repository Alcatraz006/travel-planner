import { createHash,randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { readCatalog } from "./governance.mts";
import { LocalCatalogRepository } from "./read-repository";
import { discoveryHandler } from "./discovery";
import { BootstrapLimit } from "../security/identity";
export function configuredRepository(){
  if(process.env.NODE_ENV!=="development"||process.env.CATALOG_MODE!=="local-review")return null;
  try{
    const origin=new URL(process.env.APP_BASE_URL??"");
    if(!["http:","https:"].includes(origin.protocol)||!["localhost","127.0.0.1","[::1]"].includes(origin.hostname)||origin.origin!==process.env.APP_BASE_URL)return null;
    const folder=join(process.cwd(),"catalog","bali");
    const raw=readFileSync(join(folder,"manifest.json"));
    const review=JSON.parse(readFileSync(join(folder,"local-review.json"),"utf8"));
    if(review.schema_version!==1||review.scope!=="disposable-local-review-only"||
      review.manifest_sha256!==createHash("sha256").update(raw).digest("hex")||!Array.isArray(review.published_ids))return null;
    const {manifest,register}=readCatalog(JSON.parse(raw.toString("utf8")),JSON.parse(readFileSync(join(folder,"source-rights.json"),"utf8")));
    const known=new Set([...manifest.regions,...manifest.venues,...manifest.destinations].map(x=>x.id));
    if(review.published_ids.some((x:unknown)=>typeof x!=="string"||!known.has(x)))return null;
    return new LocalCatalogRepository(manifest,register,new Set<string>(review.published_ids));
  }catch{return null;}
}
// Share key/rate limiter across separately bundled dev route modules; no production data.
const globalCatalog=globalThis as typeof globalThis & {tpCatalogRuntime?:{secret:Buffer;limiter:BootstrapLimit}};
const shared=globalCatalog.tpCatalogRuntime??={secret:randomBytes(32),limiter:new BootstrapLimit(300,60_000)};
globalCatalog.tpCatalogRuntime=shared;
export function readDiscovery(...args:Parameters<ReturnType<typeof discoveryHandler>>) {
  return discoveryHandler(configuredRepository(),shared.secret,shared.limiter)(...args);
}
