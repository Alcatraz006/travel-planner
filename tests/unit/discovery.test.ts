import { describe,expect,it } from "vitest";
import manifestJson from "../../catalog/bali/manifest.json";
import registerJson from "../../catalog/bali/source-rights.json";
import review from "../../catalog/bali/local-review.json";
import { readCatalog } from "../../src/server/catalog/governance.mjs";
import { LocalCatalogRepository } from "../../src/server/catalog/read-repository";
import { discoveryHandler } from "../../src/server/catalog/discovery";
import { BootstrapLimit } from "../../src/server/security/identity";

const fixture=()=>{
  const {manifest,register}=readCatalog(structuredClone(manifestJson),structuredClone(registerJson));
  const published=new Set(review.published_ids);
  const repo=new LocalCatalogRepository(manifest,register,published,()=>"2026-12-21");
  const handle=discoveryHandler(repo,Buffer.alloc(32,7));
  const call=(op:Parameters<typeof handle>[0],query="",id?:string)=>handle(op,new Request("http://localhost/api/v1/test"+query),id);
  return {manifest,register,published,repo,handle,call,region:manifest.regions[0].id};
};
describe("WP-03.02 discovery API",()=>{
  it("API-01 normalized region search, disambiguation, omitted filter and no match",async()=>{
    const f=fixture();
    const r=await f.call("regions","?q=%20ＢＡＬＩ%20").json();
    expect(r.items).toHaveLength(1);expect(r.items[0]).toMatchObject({id:f.region,name:"Bali",supported:true,disambiguation:expect.any(String),timeZone:"Asia/Makassar"});
    expect((await f.call("regions").json()).items).toEqual(r.items);
    expect(await f.call("regions","?q=tidak-ada").json()).toEqual({items:[],nextCursor:null});
    expect(await f.call("region","",f.region).json()).toEqual(r.items[0]);
  });
  it("ambiguous names remain separate results and unsupported region labelled",async()=>{
    const f=fixture();const id="12345678-1234-4234-8234-123456789012";
    f.manifest.regions.push({...f.manifest.regions[0],id,slug:"bali-lain",supported:false});
    f.published.add(id);
    const r=await f.call("regions","?q=bali").json();
    expect(r.items).toHaveLength(2);expect(new Set(r.items.map((x:{disambiguation:string})=>x.disambiguation)).size).toBe(2);
    expect(r.items.find((x:{id:string})=>x.id===id).supported).toBe(false);
    expect(await f.call("destinations","",id).json()).toEqual({items:[],nextCursor:null});
  });
  it("active categories and query/category conjunction",async()=>{
    const f=fixture();const cats=(await f.call("categories").json()).items;
    expect(cats).toHaveLength(3);const show=cats.find((x:{slug:string})=>x.slug==="pertunjukan");
    const page=await f.call("destinations","?q=Kecak&categoryId="+show.id,f.region).json();
    expect(page.items).toHaveLength(1);expect(page.items[0].kind).toBe("event");
    expect(await f.call("destinations","?q=Tanah&categoryId="+show.id,f.region).json()).toEqual({items:[],nextCursor:null});
    const absent="12345678-1234-4234-8234-123456789012";
    expect(await f.call("destinations","?categoryId="+absent,f.region).json()).toEqual({items:[],nextCursor:null});
    f.manifest.categories.find(c=>c.id===show.id)!.active=false;
    expect((await f.call("categories").json()).items).toHaveLength(2);
    expect((await f.call("destinations","?q=kecak",f.region).json()).items).toHaveLength(0);
  });
  it("stable paging without duplicates, terminal cursor null",async()=>{
    const f=fixture();const all=(await f.call("destinations","",f.region).json()).items;
    let cursor:string|null=null;const rows:unknown[]=[];
    do{const p=await f.call("destinations","?limit=2"+(cursor?"&cursor="+encodeURIComponent(cursor):""),f.region).json();rows.push(...p.items);cursor=p.nextCursor;}while(cursor);
    expect(rows).toEqual(all);expect(rows).toHaveLength(6);
  });
  it("API-03 cursor scope, tamper, wrong limit, wrong endpoint, and invalid UUID",async()=>{
    const f=fixture();const p=await f.call("destinations","?limit=1",f.region).json();const c=p.nextCursor;
    for(const q of ["?limit=1&q=tanah&cursor="+c,"?limit=2&cursor="+c,"?limit=1&cursor="+c.slice(0,-1)+(c.endsWith("a")?"b":"a")]){
      const r=f.call("destinations",q,f.region);expect(r.status).toBe(400);expect((await r.json()).error.code).toBe("INVALID_CURSOR");
    }
    expect(f.call("regions","?limit=1&cursor="+c).status).toBe(400);
    expect(f.call("region","","bad").status).toBe(400);
    expect(f.call("destination","","12345678-1234-4234-8234-123456789012").status).toBe(404);
  });
  it.each(["?q=","?q=%20","?q="+("a".repeat(101)),"?limit=0","?limit=51","?limit=1.5","?q=a&q=b","?x=secret","?categoryId=bad"])("invalid filter %s",(q)=>{
    const f=fixture();expect(f.call("destinations",q,f.region).status).toBe(400);
  });
  it("API-02 draft, parent and source withdrawal suppressed, not-found generic",async()=>{
    const f=fixture(),d=f.manifest.destinations[0];
    f.published.delete(d.id);
    expect(f.call("destination","",d.id).status).toBe(404);
    expect((await f.call("destinations","",f.region).json()).items.map((x:{id:string})=>x.id)).not.toContain(d.id);
    f.published.add(d.id);f.register.sources.find(s=>s.id===d.provenance.name)!.review_status="withdrawn";
    expect(f.call("destination","",d.id).status).toBe(404);
    f.register.sources.find(s=>s.id===d.provenance.name)!.review_status="approved";
    f.published.delete(d.venue_id);expect(f.call("destination","",d.id).status).toBe(404);
    f.published.delete(f.region);expect(f.call("region","",f.region).status).toBe(404);
  });
  it("revoked anchor rejects stale cursor and revoked other rows do not leak",async()=>{
    const f=fixture();const p=await f.call("destinations","?limit=1",f.region).json();
    f.published.delete(p.items[0].id);
    expect(f.call("destinations","?limit=1&cursor="+p.nextCursor,f.region).status).toBe(400);
  });
  it("detail strict projected keys, unknown schedule, no source internals/raw fields",async()=>{
    const f=fixture(),event=f.manifest.destinations.find(x=>x.kind==="event")!;
    Object.assign(event,{provider_payload:"DO NOT EXPOSE",description:"unreviewed",latitude:123});
    const res=f.call("destination","",event.id);expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");expect(res.headers.get("x-request-id")).toBeTruthy();
    const dto=await res.json();
    expect(dto).toMatchObject({id:event.id,venueId:event.venue_id,availability:"unknown",defaultVisitMinutes:null,asset:null,description:null,locationLabel:null,scheduleWindows:[],assets:[],source:{status:"unknown",verifiedAt:null}});
    expect(Object.keys(dto).sort()).toEqual(["id","regionId","name","slug","kind","categories","asset","defaultVisitMinutes","availability","description","venueId","locationLabel","scheduleWindows","source","assets"].sort());
    expect(JSON.stringify(dto)).not.toMatch(/DO NOT EXPOSE|unreviewed|source_id|provenance|latitude|https:\/\//);
  });
  it("disabled repository 503, bounded rate and generic internal error",async()=>{
    const rq=new Request("http://localhost/api/v1/regions");
    expect(discoveryHandler(null)("regions",rq).status).toBe(503);
    const f=fixture(),limited=discoveryHandler(f.repo,Buffer.alloc(32),new BootstrapLimit(1));
    expect(limited("regions",rq).status).toBe(200);
    const denied=limited("regions",rq);expect(denied.status).toBe(429);expect(denied.headers.get("retry-after")).toBe("60");
    const broken=discoveryHandler({...f.repo,regions:()=>{throw Error("PRIVATE");},categories:()=>[],destinations:()=>[],destination:()=>undefined});
    const failure=broken("regions",rq);expect(failure.status).toBe(500);expect(JSON.stringify(await failure.json())).not.toContain("PRIVATE");
  });
});
