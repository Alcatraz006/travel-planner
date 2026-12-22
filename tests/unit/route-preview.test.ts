import {describe,it,expect} from "vitest";
import {fixture,fixtureIds} from "../../src/server/jobs/fixture";
import {solveFixture} from "../../src/server/jobs/solver";
import {projectPreview,previewHandler,previewSchema} from "../../src/server/routes/preview";
import {createTravelGraph} from "../../src/domain/itinerary/graph";
import {PACE_CONFIG} from "../../src/domain/itinerary/types";
import type {GenerationRequest} from "../../src/shared/contracts/generated";
const f=fixture(),request:GenerationRequest={intent:"generate",input:f.input,cloudContext:null,edit:null};
function result(r=request){const o=solveFixture(r);if(!o.result)throw Error("No proposal");return o.result;}
describe("WP-07.04 final verification and preview",()=>{
  it("projects canonical stops, fixture-only costs and no fabricated links",()=>{
    const p=result(),day=p.days.find(d=>d.items.length)!;
    const r=projectPreview(p,day.dayIndex);
    expect(r.status).toBe("fixture_only");expect(r.stops.map(s=>s.sequenceNo)).toEqual(Array.from({length:day.items.length+2},(_,i)=>i));
    expect(r.stops.every(s=>s.navigationUrl===null)).toBe(true);
    expect(r.legs.every(l=>l.status==="fixture_only"&&l.distanceMeters===null&&l.encodedPolyline===null)).toBe(true);
    expect(r.dayNavigationUrl).toBeNull();
  });
  it("returns unknown null rather than fake zero, and flexible needs no route",()=>{
    const p=result(),day=p.days.find(d=>d.items.length)!;
    const r=projectPreview(p,day.dayIndex,{dataMode:"fixture",edges:[]});
    expect(r.legs.some(l=>l.status==="unknown"&&l.durationSeconds===null)).toBe(true);
    expect(r.status).not.toBe("estimated");
    const copy=structuredClone(p);copy.days[0].items=[];copy.days[0].status="flexible";
    expect(projectPreview(copy,1)).toMatchObject({status:"not_needed",stops:[],legs:[],dayNavigationUrl:null});
  });
  it("revalidates increased return cost in both modes; never reports impossible return",()=>{
    const snapshot={...f.snapshot,edges:f.snapshot.edges.map(e=>e.to===fixtureIds.START&&e.value.kind==="known"?{...e,value:{...e.value,durationSeconds:24*3600}}:e)};
    for(const mode of ["manual","auto"] as const){
      const o=solveFixture({...request,input:{...request.input,mode}},snapshot);
      expect(o.result?.status??o.error).toMatch(/partial|CONFLICT_REQUIRES_REVIEW/);
      if(o.result)expect(o.result.days.every(d=>d.items.length===0)).toBe(true);
    }
  });
  it("rejects fixture production and nonfixture final snapshots",async()=>{
    const graph=createTravelGraph(f.catalog.venues.map(v=>v.id),f.snapshot);
    expect(graph.cost({kind:"venue",id:fixtureIds.START},{kind:"venue",id:fixtureIds.TANAH},{environment:"production",localDate:null,departureMinute:500,asOfEpochMs:0},PACE_CONFIG.balanced)).toMatchObject({status:"unknown",reason:"DATA_RIGHTS_BLOCKED"});
    expect(solveFixture(request,{dataMode:"independent",edges:[]}).error).toBe("DATA_RIGHTS_BLOCKED");
    expect((await previewHandler(null,null)(new Request("http://localhost/api/v1/routes/preview",{method:"POST"}))).status).toBe(503);
  });
  it("strict schema denies arbitrary coordinates, extra properties and invalid day",()=>{
    const target={kind:"proposal",generationId:"40000000-0000-4000-8000-000000000001"};
    expect(previewSchema.safeParse({target,dayIndex:1}).success).toBe(true);
    expect(previewSchema.safeParse({target,dayIndex:1,waypoints:[]}).success).toBe(false);
    expect(previewSchema.safeParse({target:{...target,url:"https://example.com"},dayIndex:1}).success).toBe(false);
    expect(previewSchema.safeParse({target,dayIndex:8}).success).toBe(false);
  });
});
