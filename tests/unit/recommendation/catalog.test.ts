import {it,expect} from "vitest";
import manifestJson from "../../../catalog/bali/manifest.json";
import registerJson from "../../../catalog/bali/source-rights.json";
import review from "../../../catalog/bali/local-review.json";
import {readCatalog} from "../../../src/server/catalog/governance.mts";
import {LocalCatalogRepository} from "../../../src/server/catalog/read-repository";
import {recommend} from "../../../src/domain/recommendation/rank";
import {fixture} from "../itinerary/fixture";
function setup(){
  const {manifest,register}=readCatalog(structuredClone(manifestJson),structuredClone(registerJson));
  const published=new Set(review.published_ids),region=manifest.regions[0].id;
  const repo=new LocalCatalogRepository(manifest,register,published,()=>"2026-12-21");
  return {manifest,register,published,region,repo};
}
it("internal WP-03.02 projection checks current scheduling authority, not just display; no fabricated duration/ETA",()=>{
  const f=setup();const snapshot=f.repo.recommendationSnapshot(f.region);
  expect(snapshot).not.toBeNull();
  expect(snapshot?.dataMode).toBe("independent");
  expect(snapshot?.destinations).toHaveLength(6);
  expect(snapshot?.destinations.every(d=>d.visitMinutes===null&&d.windows.length===0&&d.durationStatus==="unknown")).toBe(true);
  expect(snapshot?.venues.every(v=>v.affinity===undefined)).toBe(true);
  if(!snapshot)throw Error("snapshot");
  const r=recommend({...fixture().input,regionId:f.region,mode:"auto",selections:[],requiredIds:[],interests:[],locks:[],startPoint:null,endPoint:null},snapshot,"test");
  expect(r).toMatchObject({ok:true,pool:[],warnings:expect.arrayContaining(["INSUFFICIENT_CANDIDATES"])});
  const d=f.manifest.destinations[0];
  f.published.delete(d.id);expect(f.repo.recommendationSnapshot(f.region)?.destinations.map(x=>x.destinationId)).not.toContain(d.id);
  f.published.add(d.id);
  const source=f.register.sources.find(s=>s.id===d.provenance.name)!;
  source.permitted_fields["destination.name"].scheduling=false;
  expect(f.repo.destination(d.id)).toBeDefined(); // display alone never confers scheduling rights
  expect(f.repo.recommendationSnapshot(f.region)?.destinations.map(x=>x.destinationId)).not.toContain(d.id);
  source.permitted_fields["destination.name"].scheduling=true;
  source.review_status="withdrawn";
  expect(f.repo.recommendationSnapshot(f.region)?.destinations.some(x=>x.destinationId===d.id)??false).toBe(false);
  expect(f.repo.recommendationSnapshot("unknown")).toBeNull();
});
it("parent publication and expired scheduling rights fail closed",()=>{
  const f=setup();const d=f.manifest.destinations[0];f.published.delete(d.venue_id);
  expect(f.repo.recommendationSnapshot(f.region)?.destinations.map(x=>x.destinationId)).not.toContain(d.id);
  f.published.add(d.venue_id);f.published.delete(f.region);expect(f.repo.recommendationSnapshot(f.region)).toBeNull();
  f.published.add(f.region);
  const r=f.register.sources.find(s=>s.id===f.manifest.regions[0].source_id)!;r.valid_until="2026-12-20";
  expect(f.repo.recommendationSnapshot(f.region)).toBeNull();
});
