import {describe,expect,it} from "vitest";
import {fixture,destinationIds,fixtureIds} from "./fixture";
import {normalizeContext} from "../../../src/domain/itinerary/normalize";
import {createTravelGraph,type RouteCostSnapshotPort,type TravelGraph} from "../../../src/domain/itinerary/graph";
import {buildAffinity} from "../../../src/domain/itinerary/affinity";
import {manualCandidates} from "../../../src/domain/itinerary/manual-candidate";
import {solveManual,type ManualOptions,type ManualResult} from "../../../src/domain/itinerary/scheduler";
import {validateSchedule} from "../../../src/domain/itinerary/validator";
import {PACE_CONFIG,type AuthorizedCatalogSnapshot,type PlanInput,type VerifiedPriorContext,type Candidate} from "../../../src/domain/itinerary/types";
const f=fixture(),[T,U,K]=destinationIds;
const opts:ManualOptions={environment:"test",asOfEpochMs:0,pace:PACE_CONFIG.relaxed};
function prepare(patch:Partial<PlanInput>={},catalog=f.catalog,snapshot=f.snapshot,prior?:VerifiedPriorContext){
  const r=normalizeContext({...f.input,...patch},catalog,"test",prior);
  if(!r.ok)throw Error("fixture normalization failed");
  const graph=createTravelGraph(catalog.venues.filter(v=>v.permitted).map(v=>v.id),snapshot);
  return {context:r.context,graph,run:(o=opts)=>solveManual(r.context,graph,o)};
}
function result(r:ManualResult){
  if(r.status==="failed")throw Error(JSON.stringify(r));
  return r;
}
function modify(id:string,patch:Partial<AuthorizedCatalogSnapshot["destinations"][number]>):AuthorizedCatalogSnapshot{
  return {...f.catalog,destinations:f.catalog.destinations.map(d=>d.destinationId===id?{...d,...patch}:d)};
}
function account(r:ReturnType<typeof result>,ids=destinationIds){
  expect([...r.days.flatMap(d=>d.visits.map(v=>v.destinationId)),...r.unplaced.map(u=>u.destinationId)].sort()).toEqual([...ids].sort());
}
describe("WP-05.03 manual constrained insertion",()=>{
  it("ENG-01 solves reference automatically, groups U/K, preserves flexible day and arithmetic, no extras",()=>{
    const p=prepare(),r=result(p.run());
    expect(r.status).toBe("ready");
    expect(r.days.map(d=>d.visits.map(v=>v.destinationId))).toEqual([[T],[U,K],[]]);
    expect(r.days.map(d=>d.returnMinute)).toEqual([1130,1190,null]);
    expect(r.routeValidation).toBe("fixture_only");
    expect(r.allocations.find(a=>a.destinationId===K)?.reasons).toEqual(expect.arrayContaining(["SAME_VENUE","GROUPED_NEARBY"]));
    expect(r.unplaced).toEqual([]);
    account(r);expect(validateSchedule(p.context,r.days,r.unplaced,p.graph,opts).valid).toBe(true);
    expect(p.run()).toEqual(r);
  });
  it("manual selects only chosen destination and retains optional explicit candidates; no auto-add",()=>{
    const p=prepare({selections:[{destinationId:T,priority:0,required:false}],requiredIds:[]});
    const r=result(p.run());account(r,[T]);expect(r.status).toBe("ready");
    expect(r.days.filter(d=>d.status==="flexible")).toHaveLength(2);
    expect(prepare({mode:"auto"}).run()).toMatchObject({status:"failed",reason:"VALIDATION_FAILED"});
  });
  it("ENG-05 conflicting one-day windows leave explicit unplaced and no overlap",()=>{
    const p=prepare({days:1}),r=result(p.run());
    expect(r.status).toBe("partial");expect(r.unplaced.length).toBeGreaterThan(0);
    account(r);expect(validateSchedule(p.context,r.days,r.unplaced,p.graph,opts).valid).toBe(true);
  });
  it("ENG-09 closure all weekdays explicit reason rather than disappearing",()=>{
    const windows=Array.from({length:7},(_,i)=>({kind:"closed" as const,weekday:i+1,localDate:null,startMinute:null,endMinute:null,confirmation:"verified" as const}));
    const p=prepare({},modify(T,{windows})),r=result(p.run());
    expect(r.status).toBe("partial");expect(r.unplaced).toContainEqual({destinationId:T,reasons:expect.arrayContaining(["CLOSED_WINDOW"])});
    account(r);
  });
  it("ENG-10 unknown attraction opening is tentative and not confirmed",()=>{
    const p=prepare({},modify(T,{windows:[]})),r=result(p.run());
    expect(r.status).toBe("partial");account(r);
    expect(r.days.flatMap(d=>d.visits).find(v=>v.destinationId===T)?.availability).toBe("unknown_availability");
  });
  it("ENG-25 prior archived retained only as safe generic candidate",()=>{
    const p=prepare({},modify(T,{disposition:"archived"}),f.snapshot,{previousSelectionIds:[T],editCandidateIds:[]});
    const r=result(p.run());
    expect(p.context.explicit.find(c=>c.destinationId===T)?.name).toBe("Destinasi tidak tersedia");
    expect(r.unplaced).toContainEqual({destinationId:T,reasons:["DESTINATION_UNAVAILABLE"]});
    account(r);
  });
  it("ENG-29 missing routes leave all explicitly unplaced and flexible; not READY",()=>{
    const p=prepare({},f.catalog,{...f.snapshot,edges:[]}),r=result(p.run());
    expect(r.status).toBe("partial");expect(r.days.every(d=>d.status==="flexible")).toBe(true);
    expect(r.warnings).toContain("NO_FEASIBLE_ACTIVITIES");
    expect(r.unplaced).toHaveLength(3);
    expect(r.diagnostics.missingPairs.length).toBeGreaterThan(0);
    expect(r.diagnostics.missingPairs.length).toBeLessThanOrEqual(64);
    account(r);
  });
  it("priority locked exact, required, 1 before 2 before 0, scarcity and input order",()=>{
    const p=prepare({selections:[{destinationId:T,priority:1,required:false},{destinationId:U,priority:0,required:true},{destinationId:K,priority:20,required:false}],requiredIds:[],locks:[{destinationId:K,dayIndex:2,startMinute:1080}]});
    expect(manualCandidates(p.context,opts.pace).map(x=>x.candidate.destinationId)).toEqual([K,U,T]);
    const p2=prepare({selections:[{destinationId:T,priority:0,required:false},{destinationId:U,priority:2,required:false},{destinationId:K,priority:1,required:false}],requiredIds:[]});
    expect(manualCandidates(p2.context,opts.pace).map(x=>x.candidate.destinationId)).toEqual([K,U,T]);
  });
  it("honors day/start/sequence locks, defers a strict sequence lock when necessary; unplaced lock blocks review",()=>{
    const p=prepare({locks:[{destinationId:K,dayIndex:2,sequenceNo:2,startMinute:1080}]}),r=result(p.run());
    expect(r.days[1].visits[1]).toMatchObject({destinationId:K,sequenceNo:2,startMinute:1080});account(r);
    const p2=prepare({locks:[{destinationId:K,dayIndex:1,sequenceNo:20}]}),r2=result(p2.run());
    expect(r2.blockingReview).toBe(true);expect(r2.unplaced.find(u=>u.destinationId===K)?.reasons).toContain("LOCK_CONFLICT");
  });
  it("exact evaluation cap zero and mid-search: explicit SEARCH_LIMIT, never claims impossible",()=>{
    const p=prepare(),zero=result(p.run({...opts,maxInsertionEvaluations:0}));
    expect(zero.status).toBe("partial");expect(zero.diagnostics).toMatchObject({insertionEvaluations:0,searchLimitReached:true});
    expect(zero.unplaced.every(u=>u.reasons.includes("SEARCH_LIMIT"))).toBe(true);account(zero);
    const r=result(p.run({...opts,maxInsertionEvaluations:2}));expect(r.diagnostics.insertionEvaluations).toBe(2);
    expect(r.diagnostics.searchLimitReached).toBe(true);account(r);
    expect(p.run({...opts,maxInsertionEvaluations:8001})).toMatchObject({status:"failed",reason:"VALIDATION_FAILED"});
  });
  it("directed missing return not inferred from outward edge; fixture denied production",()=>{
    const snapshot:RouteCostSnapshotPort={...f.snapshot,edges:f.snapshot.edges.filter(e=>!(e.from===fixtureIds.ULU&&e.to===fixtureIds.START))};
    const p=prepare({},f.catalog,snapshot),r=result(p.run());
    expect(r.unplaced.some(u=>u.destinationId===U||u.destinationId===K)).toBe(true);
    account(r);expect(validateSchedule(p.context,r.days,r.unplaced,p.graph,opts).valid).toBe(true);
    expect(p.run({...opts,environment:"production"})).toMatchObject({status:"failed",reason:"DATA_RIGHTS_BLOCKED"});
  });
  it("independent final replay fails closed when graph result changes during validation",()=>{
    const p=prepare({selections:[{destinationId:T,priority:1,required:false}],requiredIds:[]});
    // Determine the exact number of graph reads in search and independent replay.
    let calls=0;
    const counting:TravelGraph={cost(from,to,ctx,pace){calls++;return p.graph.cost(from,to,ctx,pace);}};
    const r=result(solveManual(p.context,counting,{...opts,maxInsertionEvaluations:3}));
    const total=calls;
    validateSchedule(p.context,r.days,r.unplaced,counting,opts);
    const replayCalls=calls-total;
    expect(replayCalls).toBeGreaterThan(0);
    calls=0;
    const changing:TravelGraph={cost(from,to,ctx,pace){
      calls++;
      if(calls>total-replayCalls)return {status:"unknown",driveSeconds:null,driveMinutes:null,occupiedMinutes:null,reason:"ROUTE_UNKNOWN"};
      return p.graph.cost(from,to,ctx,pace);
    }};
    const changed=solveManual(p.context,changing,{...opts,maxInsertionEvaluations:3});
    expect(changed).toMatchObject({status:"failed",reason:"CONFLICT_REQUIRES_REVIEW"});
    expect("days" in changed).toBe(false);
  });
  it("20 explicit candidates across seven days are never dropped even under a low cap",()=>{
    const rows=Array.from({length:20},(_,i)=>({...f.catalog.destinations[0],destinationId:"30000000-0000-4000-8000-"+String(i+100).padStart(12,"0"),visitMinutes:8}));
    const catalog={...f.catalog,destinations:rows};
    const p=prepare({days:7,selections:rows.map(d=>({destinationId:d.destinationId,required:true,priority:1})),requiredIds:rows.map(d=>d.destinationId)},catalog);
    const r=result(p.run({...opts,maxInsertionEvaluations:100}));
    account(r,rows.map(d=>d.destinationId));
    expect(r.diagnostics.insertionEvaluations).toBeLessThanOrEqual(100);
    expect(validateSchedule(p.context,r.days,r.unplaced,p.graph,opts).valid).toBe(true);
  });
  it("seeded variable cost/pace/cap cases deterministic and exactly accounted",()=>{
    let seed=93021;
    const rand=(n:number)=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed%n;};
    for(let i=0;i<35;i++){
      const snapshot:RouteCostSnapshotPort={...f.snapshot,edges:f.snapshot.edges.map(e=>e.value.kind==="known"?{...e,value:{...e.value,durationSeconds:60*(15+rand(120))}}:e)};
      const p=prepare({days:1+rand(4)},f.catalog,snapshot);
      const o={...opts,maxInsertionEvaluations:rand(30),pace:[PACE_CONFIG.relaxed,PACE_CONFIG.balanced,PACE_CONFIG.packed][rand(3)]};
      const r=result(p.run(o));account(r);expect(p.run(o)).toEqual(r);
      expect(validateSchedule(p.context,r.days,r.unplaced,p.graph,o).valid).toBe(true);
      expect(r.diagnostics.insertionEvaluations).toBeLessThanOrEqual(o.maxInsertionEvaluations);
    }
  });
});
describe("affinity, approved complete-link groups",()=>{
  const p=prepare(),base=p.context.explicit[0];
  const c=(id:string,latitude:number|undefined,area?:string):Candidate=>({...base,destinationId:id,venue:{id,kind:"venue"},affinity:{approvedAreaId:area,...(latitude===undefined?{}:{independentCoordinates:{latitude,longitude:0}})}});
  it("same verified venue distinct destinations; unknown remains singleton",()=>{
    const r=buildAffinity(p.context.explicit);expect(r.groups).toContainEqual([U,K].sort());
    expect(r.groups).toContainEqual([T]);
  });
  it("no geographic chaining beyond ten km, conflicting distance overrides approved area",()=>{
    const rows=[c("a",0),c("b",0.07),c("c",0.14)];
    const r=buildAffinity(rows);expect(r.groups.every(g=>g.length<=2)).toBe(true);
    expect(r.pairs.some(x=>x.left==="a"&&x.right==="c")).toBe(false);
    expect(buildAffinity([c("a",0,"area"),c("b",0.2,"area")]).groups).toEqual([["a"],["b"]]);
    expect(buildAffinity([c("a",undefined,"area"),c("b",undefined,"area")]).groups).toEqual([["a","b"]]);
    expect(buildAffinity([c("a",undefined),c("b",undefined)]).groups).toEqual([["a"],["b"]]);
  });
  it("normalization ignores invalid coordinate and nonpermitted venue data",()=>{
    const catalog={...f.catalog,venues:f.catalog.venues.map(v=>v.id===fixtureIds.TANAH?{...v,affinity:{independentCoordinates:{latitude:999,longitude:0}}}:v)};
    expect(prepare({},catalog).context.explicit[0].affinity?.independentCoordinates).toBeUndefined();
  });
});
