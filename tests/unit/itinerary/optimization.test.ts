import {describe,expect,it} from "vitest";
import {fixture,destinationIds,fixtureIds} from "./fixture";
import {normalizeContext} from "../../../src/domain/itinerary/normalize";
import {createTravelGraph,type RouteCostSnapshotPort} from "../../../src/domain/itinerary/graph";
import {solveManual,finalizeManual,type ManualResult} from "../../../src/domain/itinerary/scheduler";
import {solveOptimizedManual,optimizeFrom,type OptimizationOptions} from "../../../src/domain/itinerary/local-improve";
import {objective,compareObjective,layoutOf} from "../../../src/domain/itinerary/objective";
import {simulateDay} from "../../../src/domain/itinerary/schedule";
import {validateSchedule} from "../../../src/domain/itinerary/validator";
import {previewEdit,validateEdit,type VerifiedEditBase,type VerifiedEditPermissions} from "../../../src/domain/itinerary/edit";
import {PACE_CONFIG,type PlanInput} from "../../../src/domain/itinerary/types";
const f=fixture(),[T,U,K]=destinationIds;
const opts:OptimizationOptions={environment:"test",asOfEpochMs:0,pace:PACE_CONFIG.relaxed};
const diag={insertionEvaluations:0,searchLimitReached:false,missingPairs:[],missingPairsTruncated:false};
const baseId="50000000-0000-4000-8000-000000000001",permissions:VerifiedEditPermissions={additionIds:[],confirmedRemovalIds:[],confirmedLockChangeIds:[],confirmedRequiredChangeIds:[]};
function prepare(patch:Partial<PlanInput>={},catalog=f.catalog,snapshot=f.snapshot){
  const r=normalizeContext({...f.input,...patch},catalog,"test");
  if(!r.ok)throw Error(JSON.stringify(r.issues));
  const graph=createTravelGraph(catalog.venues.filter(v=>v.permitted).map(v=>v.id),snapshot);
  return {context:r.context,graph};
}
function result(r:ManualResult){
  if(r.status==="failed")throw Error(JSON.stringify(r));
  return r;
}
function base(p=prepare()):VerifiedEditBase{return {source:{kind:"generation",id:baseId},context:p.context,proposal:result(solveManual(p.context,p.graph,opts))};}
function account(p:ReturnType<typeof prepare>,r:Exclude<ManualResult,{status:"failed"}>){
  expect([...r.days.flatMap(d=>d.visits.map(v=>v.destinationId)),...r.unplaced.map(u=>u.destinationId)].sort()).toEqual(p.context.explicit.map(c=>c.destinationId).sort());
}
const edit=(desiredItems:unknown[]=[],allowReschedule=false,removeIds:string[]=[])=>({baseGenerationId:baseId,desiredItems,removeIds,allowReschedule});
const item=(destinationId:string,dayIndex:number,sequenceNo:number,startMinute:number,visitMinutes:number)=>({destinationId,dayIndex,sequenceNo,startMinute,visitMinutes});

describe("WP-05.04 local improvement, objective and verification repair",()=>{
  it("improves fragmented feasible layout by grouping same venue, strict lex improvement and no mutations",()=>{
    const p=prepare(),days=[[T],[U],[K]].map((ids,i)=>simulateDay(p.context,i+1,ids,p.graph,opts));
    const initial=result(finalizeManual(p.context,days,[],p.graph,opts,diag)),before=structuredClone(initial);
    const x=optimizeFrom(p.context,initial,p.graph,opts),r=result(x.result);
    expect(x.optimization.acceptedImprovements).toBeGreaterThan(0);
    expect(compareObjective(objective(p.context,r.days,3),objective(p.context,initial.days,3))).toBeLessThan(0);
    expect(r.days.some(d=>d.visits.some(v=>v.destinationId===U)&&d.visits.some(v=>v.destinationId===K))).toBe(true);
    expect(initial).toEqual(before);account(p,r);
    expect(validateSchedule(p.context,r.days,r.unplaced,p.graph,opts).valid).toBe(true);
  });
  it("prioritizes required/locked completeness then explicit priority rather than route savings",()=>{
    const p=prepare({days:1,selections:[{destinationId:T,priority:1,required:true},{destinationId:U,priority:2,required:false}],requiredIds:[T]});
    const initial=result(finalizeManual(p.context,[simulateDay(p.context,1,[U],p.graph,opts)],[{destinationId:T,reasons:["TIME_CONFLICT"]}],p.graph,opts,diag));
    const r=result(optimizeFrom(p.context,initial,p.graph,opts).result);
    expect(r.days[0].visits.map(v=>v.destinationId)).toEqual([T]);
    expect(r.unplaced.map(u=>u.destinationId)).toEqual([U]);account(p,r);
  });
  it("ENG-06 exact locked start/day/sequence stays unchanged; no lower-priority move overrides it",()=>{
    const p=prepare({locks:[{destinationId:T,dayIndex:1,startMinute:960,sequenceNo:1}]}),x=solveOptimizedManual(p.context,p.graph,opts),r=result(x.result);
    expect(r.days[0].visits[0]).toMatchObject({destinationId:T,startMinute:960,sequenceNo:1});account(p,r);
  });
  it("ENG-07 conflicting locked day and start rejected at input; overlapping different starts produce blocked review",()=>{
    expect(normalizeContext({...f.input,locks:[{destinationId:T,dayIndex:1,startMinute:960},{destinationId:U,dayIndex:1,startMinute:960}]},f.catalog,"test")).toMatchObject({ok:false,issues:expect.arrayContaining([{code:"LOCK_CONFLICT",field:"locks"}])});
    const p=prepare({locks:[{destinationId:T,dayIndex:1,startMinute:960},{destinationId:U,dayIndex:1,startMinute:900}]});
    const r=result(solveOptimizedManual(p.context,p.graph,opts).result);
    expect(r.status).toBe("partial");expect(r.blockingReview).toBe(true);expect(r.warnings).toContain("CONFLICT_REQUIRES_REVIEW");
    account(p,r);expect(validateSchedule(p.context,r.days,r.unplaced,p.graph,opts).valid).toBe(true);
  });
  it("revalidates new directed estimates then repairs, preserves unaffected day and reports infeasible Kecak",()=>{
    const p=prepare(),initial=result(solveManual(p.context,p.graph,opts));
    const snapshot:RouteCostSnapshotPort={...f.snapshot,edges:f.snapshot.edges.map(e=>e.from===fixtureIds.ULU&&e.to===fixtureIds.START&&e.value.kind==="known"?{...e,value:{...e.value,durationSeconds:120*60}}:e)};
    const revised=prepare({},f.catalog,snapshot);
    const x=optimizeFrom(p.context,initial,p.graph,{...opts,maxImprovementPasses:0},[],[revised.graph]),r=result(x.result);
    expect(x.optimization.repairPasses).toBe(1);expect(r.status).toBe("partial");
    expect(r.days[0]).toEqual(initial.days[0]);expect(r.unplaced.map(u=>u.destinationId)).toContain(K);
    expect(validateSchedule(p.context,r.days,r.unplaced,revised.graph,opts).valid).toBe(true);account(p,r);
    expect(validateSchedule(p.context,initial.days,initial.unplaced,revised.graph,opts).valid).toBe(false);
  });
  it("shared repair/local cap zero fails safe, second verification uses latest graph, invalid limits rejected",()=>{
    const p=prepare(),initial=result(solveManual(p.context,p.graph,opts));
    const no=prepare({},f.catalog,{...f.snapshot,edges:[]});
    const x=optimizeFrom(p.context,initial,p.graph,{...opts,maxLocalEvaluations:0,maxImprovementPasses:0},[],[p.graph,no.graph]),r=result(x.result);
    expect(x.optimization).toMatchObject({localEvaluations:0,repairPasses:2,searchLimitReached:true});
    expect(r.days.every(d=>d.status==="flexible")).toBe(true);expect(r.unplaced).toHaveLength(3);account(p,r);
    expect(validateSchedule(p.context,r.days,r.unplaced,no.graph,opts).valid).toBe(true);
    expect(solveOptimizedManual(p.context,p.graph,{...opts,maxLocalEvaluations:2001}).result).toMatchObject({status:"failed",reason:"VALIDATION_FAILED"});
    expect(solveOptimizedManual(p.context,p.graph,opts,[],[p.graph,p.graph,p.graph]).result).toMatchObject({status:"failed",reason:"VALIDATION_FAILED"});
  });
  it("ENG-23 deterministic and caps respected in seeded cases; no mutable base",()=>{
    let seed=304;
    const rand=(n:number)=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed%n;};
    for(let i=0;i<30;i++){
      const snapshot:RouteCostSnapshotPort={...f.snapshot,edges:f.snapshot.edges.map(e=>e.value.kind==="known"?{...e,value:{...e.value,durationSeconds:60*(15+rand(100))}}:e)};
      const p=prepare({days:1+rand(4)},f.catalog,snapshot);
      const o={...opts,maxLocalEvaluations:rand(100),maxInsertionEvaluations:rand(40)};
      const x=solveOptimizedManual(p.context,p.graph,o),r=result(x.result);
      expect(x).toEqual(solveOptimizedManual(p.context,p.graph,o));account(p,r);
      expect(x.optimization.localEvaluations).toBeLessThanOrEqual(o.maxLocalEvaluations);
      expect(r.diagnostics.insertionEvaluations).toBeLessThanOrEqual(o.maxInsertionEvaluations);
      expect(x.optimization.improvementPasses).toBeLessThanOrEqual(3);
      expect(validateSchedule(p.context,r.days,r.unplaced,p.graph,o).valid).toBe(true);
    }
  });
  it("ENG-24 20 candidates/7 days finite with exact accounting and configured limits",()=>{
    const rows=Array.from({length:20},(_,i)=>({...f.catalog.destinations[0],destinationId:"30000000-0000-4000-8000-"+String(i+100).padStart(12,"0"),visitMinutes:8}));
    const p=prepare({days:7,selections:rows.map(d=>({destinationId:d.destinationId,priority:1,required:true})),requiredIds:rows.map(d=>d.destinationId)},{...f.catalog,destinations:rows});
    const o={...opts,maxInsertionEvaluations:110,maxLocalEvaluations:120};
    const x=solveOptimizedManual(p.context,p.graph,o),r=result(x.result);
    account(p,r);expect(x.optimization.localEvaluations).toBeLessThanOrEqual(120);expect(r.diagnostics.insertionEvaluations).toBeLessThanOrEqual(110);expect(validateSchedule(p.context,r.days,r.unplaced,p.graph,o).valid).toBe(true);
  });
});
describe("WP-05.04 edit semantics",()=>{
  it("ENG-18 exact edit conflict rejects instead of moving, requested fixed event cannot slide",()=>{
    const p=prepare(),b=base(p);
    const bad=previewEdit(edit([item(K,2,2,1081,60)]),p.context,b,permissions,p.graph,opts);
    expect(bad).toMatchObject({ok:true,proposal:{status:"failed",reason:"CONFLICT_REQUIRES_REVIEW"}});
    const overlap=previewEdit(edit([item(T,2,1,960,120)]),p.context,b,permissions,p.graph,opts);
    expect(overlap).toMatchObject({ok:false,issues:expect.arrayContaining([expect.objectContaining({code:"CONFLICT_REQUIRES_REVIEW"})])});
  });
  it("exact unchanged layout and user-authorized exact changes retain base immutable",()=>{
    const p=prepare(),b=base(p),before=structuredClone(b);
    const x=previewEdit(edit([item(T,3,1,960,120)]),p.context,b,permissions,p.graph,opts);
    if(!x.ok)throw Error(JSON.stringify(x));
    const r=result(x.proposal);
    expect(r.days[0].status).toBe("flexible");expect(r.days[2].visits[0]).toMatchObject({destinationId:T,startMinute:960});
    expect(b).toEqual(before);account(p,r);
    expect(validateSchedule(p.context,r.days,r.unplaced,p.graph,opts).valid).toBe(true);
  });
  it("reschedule can repair impossible requested layout but retain valid hard locks; prefers unchanged feasible anchor",()=>{
    const p=prepare({locks:[{destinationId:T,dayIndex:1,startMinute:960}]}),b=base(p);
    const x=previewEdit(edit([item(K,2,2,1081,60)],true),p.context,b,permissions,p.graph,opts);
    if(!x.ok)throw Error(JSON.stringify(x));
    const r=result(x.proposal);
    expect(r.days[0].visits[0]).toMatchObject({destinationId:T,startMinute:960});
    expect(r.days.flatMap(d=>d.visits).find(v=>v.destinationId===K)?.startMinute).toBe(1080);account(p,r);
    const preserved=previewEdit(edit([],true),p.context,b,permissions,p.graph,opts);
    if(!preserved.ok)throw Error(JSON.stringify(preserved));
    expect(layoutOf(result(preserved.proposal).days)).toEqual(layoutOf(b.proposal.days));
    expect(previewEdit(edit([item(T,3,1,960,120)],true),p.context,b,permissions,p.graph,opts)).toMatchObject({ok:false,issues:expect.arrayContaining([expect.objectContaining({code:"LOCK_CONFLICT"})])});
  });
  it("rejects mismatched base, unauthorized removal/unlock, unsupported duration override and extra IDs",()=>{
    const p=prepare({locks:[{destinationId:T,dayIndex:1,startMinute:960}]}),b=base(p);
    expect(validateEdit({...edit(),baseGenerationId:null},p.context,b,permissions)).toMatchObject({ok:false});
    expect(validateEdit(edit([item(T,1,1,960,121)]),p.context,b,permissions)).toMatchObject({ok:false});
    expect(validateEdit(edit([item("50000000-0000-4000-8000-000000000099",1,1,960,60)]),p.context,b,permissions)).toMatchObject({ok:false});
    const unlocked=prepare();expect(validateEdit(edit(),unlocked.context,b,permissions)).toMatchObject({ok:false,issues:expect.arrayContaining([expect.objectContaining({code:"LOCK_CONFLICT",field:"locks"})])});
    const removed=prepare({selections:f.input.selections.filter(s=>s.destinationId!==T),requiredIds:f.input.requiredIds.filter(id=>id!==T),excludedIds:[T]});
    expect(validateEdit(edit([],false,[T]),removed.context,b,permissions)).toMatchObject({ok:false});
    const confirmed={...permissions,confirmedRemovalIds:[T],confirmedLockChangeIds:[T],confirmedRequiredChangeIds:[T]};
    expect(validateEdit(edit([],false,[T]),removed.context,b,confirmed).ok).toBe(true);
  });
});
