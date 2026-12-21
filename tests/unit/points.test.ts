import {describe,expect,it} from "vitest";
import manifestJson from "../../catalog/bali/manifest.json";
import registerJson from "../../catalog/bali/source-rights.json";
import review from "../../catalog/bali/local-review.json";
import {readCatalog} from "../../src/server/catalog/governance.mts";
import {LocalCatalogRepository} from "../../src/server/catalog/read-repository";
import {pointHandler} from "../../src/server/points/resolve";
import {BootstrapLimit,GuestIdentity,MemoryGuestStore} from "../../src/server/security/identity";
const origin="http://127.0.0.1:4319";
function fixture(){
  const {manifest,register}=readCatalog(structuredClone(manifestJson),structuredClone(registerJson));
  const published=new Set(review.published_ids),repo=new LocalCatalogRepository(manifest,register,published,()=>"2026-12-22");
  let now=100;
  const identity=new GuestIdentity(new MemoryGuestStore(),new BootstrapLimit(),origin,Buffer.alloc(32,4),()=>now);
  const session=identity.bootstrap(new Headers({origin}));
  const headers={origin,cookie:session.cookie!.split(";")[0],"X-CSRF-Token":session.body.csrfToken,"Idempotency-Key":"fixture-idempotency-key","Content-Type":"application/json"};
  const regionId=manifest.regions[0].id;
  const req=(value:unknown,patch:Record<string,string>={})=>new Request(origin+"/api/v1/points/resolve",{method:"POST",headers:{...headers,...patch},body:JSON.stringify(value)});
  const handle=pointHandler(repo,identity);
  return {manifest,register,published,repo,identity,req,handle,regionId,expiry:()=>{now+=86400000;}};
}
describe("private point resolve",()=>{
  it("returns independently permitted deduplicated physical venues, ambiguous matches and no route claims",async()=>{
    const f=fixture();const r=await f.handle(f.req({query:" ＵＬＵＷＡＴＵ ",regionId:f.regionId}));
    expect(r.status).toBe(200);expect(r.headers.get("cache-control")).toBe("no-store");const dto=await r.json();
    expect(dto.matches).toHaveLength(1);expect(dto.matches[0]).toMatchObject({point:{kind:"venue",label:"Pura Uluwatu"},status:"resolved",source:{status:"unknown",verifiedAt:null}});
    expect(JSON.stringify(dto)).not.toMatch(/latitude|longitude|provider_place|provenance/);
    const many=await (await f.handle(f.req({query:"Pura",regionId:f.regionId}))).json();
    expect(many.matches.length).toBeGreaterThan(1);expect(many.warnings).toEqual(expect.arrayContaining([expect.objectContaining({code:"POINT_AMBIGUOUS"})]));
  });
  it("region is an unresolved area, unknown label returns empty, live flag cannot access provider",async()=>{
    const f=fixture();const area=await (await f.handle(f.req({query:"Bali",regionId:f.regionId}))).json();
    expect(area.matches[0]).toMatchObject({point:{kind:"area",label:"Bali"},status:"unresolved"});
    const none=await (await f.handle(f.req({query:"Hotel contoh tidak dikenal",regionId:f.regionId,allowLiveLookup:true}))).json();
    expect(none.matches).toEqual([]);expect(none.warnings.map((w:{code:string})=>w.code)).toContain("LIVE_LOOKUP_DISABLED");
    expect(JSON.stringify(none)).not.toContain("Hotel contoh");
  });
  it("filters withdrawn or unreviewed venues and denies foreign region",async()=>{
    const f=fixture();f.published.delete(f.manifest.venues[0].id);
    expect((await (await f.handle(f.req({query:"Tanah Lot",regionId:f.regionId}))).json()).matches).toEqual([]);
    expect((await f.handle(f.req({query:"Bali",regionId:"00000000-0000-4000-8000-000000000001"}))).status).toBe(404);
  });
  it("denies missing auth, CSRF, wrong origin, invalid bearer and expired session",async()=>{
    const f=fixture(),p={query:"Bali",regionId:f.regionId};
    for(const [patch,status] of [[{cookie:""},401],[{"X-CSRF-Token":""},403],[{origin:"https://foreign.example"},403],[{authorization:"Bearer invalid"},401]] as const)expect((await f.handle(f.req(p,patch))).status).toBe(status);
    f.expiry();expect((await f.handle(f.req(p))).status).toBe(401);
  });
  it("strict schema, key, body bounds, rate limit and fail closed without config",async()=>{
    const f=fixture(),p={query:"Bali",regionId:f.regionId};
    for(const bad of [{...p,query:""},{...p,query:" "},{...p,regionId:"bad"},{...p,allowLiveLookup:"true"},{...p,url:"https://example.com"}])expect((await f.handle(f.req(bad))).status).toBe(400);
    expect((await f.handle(f.req(p,{"Idempotency-Key":"short"}))).status).toBe(400);
    expect((await f.handle(f.req({...p,query:"a".repeat(4096)}))).status).toBe(413);
    expect((await pointHandler(null,null)(f.req(p))).status).toBe(503);
    const limited=pointHandler(f.repo,f.identity,new BootstrapLimit(1));expect((await limited(f.req(p))).status).toBe(200);expect((await limited(f.req(p))).status).toBe(429);
  });
});
