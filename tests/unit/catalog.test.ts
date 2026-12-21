import { describe,expect,it } from "vitest";
import manifestJson from "../../catalog/bali/manifest.json";
import registerJson from "../../catalog/bali/source-rights.json";
import { assertPublishable,eligibleDestination,readCatalog } from "../../src/server/catalog/governance.mjs";

const on="2026-12-21";
const fixture=()=>readCatalog(structuredClone(manifestJson),structuredClone(registerJson));
describe("WP-03.01 catalog governance",()=>{
  it("Bali reviewed minimal metadata, event separate from venue and unknown times",()=>{
    const {manifest:m,register:r}=fixture();
    expect(m.regions[0].time_zone).toBe("Asia/Makassar");
    expect(m.destinations).toHaveLength(6);expect(m.venues).toHaveLength(5);
    const event=m.destinations.find(d=>d.kind==="event")!,temple=m.destinations.find(d=>d.slug==="pura-uluwatu")!;
    expect(event.id).not.toBe(temple.id);expect(event.venue_id).toBe(temple.venue_id);expect(event.id).not.toBe(event.venue_id);
    expect(m.destinations.every(d=>d.publication==="draft"&&d.availability_status==="unknown")).toBe(true);
    expect(m.schedules).toEqual([]);expect(m.assets).toEqual([]);
    expect(()=>assertPublishable(m,r,on)).not.toThrow();
    expect(eligibleDestination(event,m,r,"scheduling",on)).toBe(true);
    expect(eligibleDestination(event,m,r,"share",on)).toBe(false);
    expect(eligibleDestination(event,m,r,"export",on)).toBe(false);
    expect(eligibleDestination(event,m,r,"derived_storage",on)).toBe(false);
  });
  it("DB-17 withdrawn field provenance blocks destination, scheduling and publication; unrelated stays eligible",()=>{
    const {manifest:m,register:r}=fixture();const d=m.destinations.find(x=>x.slug==="tanah-lot")!;
    r.sources.find(s=>s.id===d.provenance.name)!.review_status="withdrawn";
    for(const use of ["display","durable_storage","scheduling"] as const)expect(eligibleDestination(d,m,r,use,on)).toBe(false);
    expect(eligibleDestination(m.destinations.find(x=>x.slug==="pura-uluwatu")!,m,r,"display",on)).toBe(true);
    expect(()=>assertPublishable(m,r,on)).toThrow(/blocked/);
  });
  it("ENG-22 gate refuses withdrawn primary/venue/region even if destination name remains approved",()=>{
    const {manifest:m,register:r}=fixture();const d=m.destinations[1];r.sources.find(s=>s.id===m.regions[0].provenance.name)!.review_status="withdrawn";
    expect(eligibleDestination(d,m,r,"scheduling",on)).toBe(false);
  });
  it("pending, expired and field-specific denial fail closed",()=>{
    for(const status of ["pending","withdrawn"] as const){const {manifest:m,register:r}=fixture();r.sources[0].review_status=status;expect(()=>assertPublishable(m,r,on)).toThrow();}
    const {manifest:m,register:r}=fixture();r.sources[0].valid_until="2026-12-20";expect(()=>assertPublishable(m,r,on)).toThrow();
    const f=fixture();f.register.sources[0].permitted_fields["destination.kind"].display=false;expect(()=>assertPublishable(f.manifest,f.register,on)).toThrow();
  });
  it("rejects raw response, invented hours, images and unapproved extra fields",()=>{
    for(const extra of [{provider_payload:{}},{latitude:-8.1},{default_visit_minutes:60},{description:"unreviewed"},{publication:"published"}]){
      const m=structuredClone(manifestJson);Object.assign(m.destinations[0],extra);expect(()=>readCatalog(m,registerJson)).toThrow();
    }
    expect(()=>readCatalog({...manifestJson,schedules:[{start_minute:1080}]},registerJson)).toThrow();
    expect(()=>readCatalog({...manifestJson,assets:[{storage_key:"unknown"}]},registerJson)).toThrow();
  });
  it("DB-21 rejects synthetic fixtures, source masquerade, reference-only rights and unknown provenance",()=>{
    expect(()=>readCatalog({...manifestJson,data_mode:"synthetic_test"},registerJson)).toThrow();
    const r=structuredClone(registerJson);r.sources[0].source_type="synthetic_test";expect(()=>readCatalog(manifestJson,r)).toThrow();
    const r2=structuredClone(registerJson);r2.sources[1].review_status="approved";expect(()=>readCatalog(manifestJson,r2)).toThrow();
    const m=structuredClone(manifestJson);m.destinations[0].provenance.name=r2.sources[1].id;expect(()=>readCatalog(m,registerJson)).toThrow();
    m.destinations[0].provenance.name="00000000-0000-4000-8000-000000000000";expect(()=>readCatalog(m,registerJson)).toThrow();
  });
  it("rejects duplicate IDs, slugs/category and cross region/venue mismatches",()=>{
    const m=structuredClone(manifestJson);m.destinations[1].id=m.destinations[0].id;expect(()=>readCatalog(m,registerJson)).toThrow();
    const m2=structuredClone(manifestJson);m2.destinations[0].venue_id=m2.destinations[0].id;expect(()=>readCatalog(m2,registerJson)).toThrow();
    const m3=structuredClone(manifestJson);m3.destinations[0].category_ids=[];expect(()=>readCatalog(m3,registerJson)).toThrow();
  });
});
