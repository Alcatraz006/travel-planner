// Contract validation against actual local HTTP endpoints. No external network/provider.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
const require=createRequire(import.meta.url);
const locked=createRequire(require.resolve("eslint/package.json"));
assert.equal(locked("js-yaml/package.json").version,"4.3.3");
assert.equal(locked("ajv/package.json").version,"6.15.0");
const {load}=locked("js-yaml"),Ajv=locked("ajv");
const doc=load(readFileSync(new URL("../docs/technical/Travel-Planner-OpenAPI-v0.1.yaml",import.meta.url),"utf8"));
const defs=JSON.parse(JSON.stringify(doc.components.schemas).replaceAll("#/components/schemas/","#/definitions/"));
const ajv=new Ajv({allErrors:true,format:"full"});
const validate=(name,value)=>{
  const check=ajv.compile({definitions:defs,$ref:"#/definitions/"+name});
  assert(check(value),name+": "+JSON.stringify(check.errors));
};
const origin=process.env.APP_BASE_URL;
assert(origin&&/^http:\/\/127\.0\.0\.1:\d+$/.test(origin));
async function request(path,status,schema){
  const response=await fetch(origin+"/api/v1"+path,{signal:AbortSignal.timeout(45000)});
  assert.equal(response.status,status,path);assert.equal(response.headers.get("cache-control"),"no-store");
  assert(response.headers.get("x-request-id"));
  const dto=await response.json();
  if(schema)validate(schema,dto);
  return dto;
}
let ready=false;
for(let i=0;i<40;i++){
  try{const r=await fetch(origin+"/",{signal:AbortSignal.timeout(30000)});if(r.ok){ready=true;break;}}catch{}
  await new Promise(r=>setTimeout(r,1000));
}
assert(ready,"Local server not ready");
if(process.argv.includes("--disabled")){
  for(const path of ["/regions","/categories","/regions/12345678-1234-4234-8234-123456789012","/regions/12345678-1234-4234-8234-123456789012/destinations","/destinations/12345678-1234-4234-8234-123456789012"])await request(path,503,"Error");
  console.log("Discovery production fail-closed: 5/5 endpoints 503");
  process.exit(0);
}
const regionPage=await request("/regions?q=bali",200,"RegionPage");
assert.equal(regionPage.items.length,1);const region=regionPage.items[0];
assert.deepEqual(await request("/regions/"+region.id,200,"Region"),region);
const cats=await request("/categories",200);assert.equal(Object.keys(cats).length,1);assert.equal(cats.items.length,3);cats.items.forEach(c=>validate("Category",c));
const path="/regions/"+region.id+"/destinations";
const full=await request(path,200,"DestinationPage");assert.equal(full.items.length,6);
const paged=await request(path+"?limit=2",200,"DestinationPage");assert(paged.nextCursor);
const next=await request(path+"?limit=2&cursor="+encodeURIComponent(paged.nextCursor),200,"DestinationPage");assert.equal(next.items.length,2);assert(!next.items.some(x=>paged.items.some(y=>x.id===y.id)));
const invalid=await request(path+"?limit=2&q=tanah&cursor="+encodeURIComponent(paged.nextCursor),400,"Error");assert.equal(invalid.error.code,"INVALID_CURSOR");
const event=full.items.find(x=>x.kind==="event");assert(event);
const detail=await request("/destinations/"+event.id,200,"DestinationDetail");assert.equal(detail.availability,"unknown");assert.equal(detail.defaultVisitMinutes,null);assert.equal(detail.scheduleWindows.length,0);assert.equal(detail.assets.length,0);
await request("/destinations/not-a-uuid",400,"Error");await request("/destinations/12345678-1234-4234-8234-123456789012",404,"Error");
assert.equal((await request(path+"?q=no-result",200,"DestinationPage")).items.length,0);
console.log("Discovery HTTP contract: 5 endpoints, DTO schemas, paging, unknown detail, invalid cursor/UUID and empty results PASS");
