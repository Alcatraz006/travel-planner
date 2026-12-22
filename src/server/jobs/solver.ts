import {fixture} from "./fixture";
import {recommend} from "../../domain/recommendation/rank";
import {normalizeContext} from "../../domain/itinerary/normalize";
import {createTravelGraph,type RouteCostSnapshotPort} from "../../domain/itinerary/graph";
import {solveOptimizedManual,solveOptimizedAuto} from "../../domain/itinerary/local-improve";
import {previewEdit,type VerifiedEditBase} from "../../domain/itinerary/edit";
import {simulateDay,type Unplaced} from "../../domain/itinerary/schedule";
import {finalizeManual,type ManualResult} from "../../domain/itinerary/scheduler";
import {UNPLACED_REASONS,type UnplacedReason} from "../../domain/itinerary/reasons";
import {editableInput,visitDurationAllowed} from "../../shared/contracts/edit-fixture";
import type {NormalizedContext} from "../../domain/itinerary/types";
import {validateSchedule} from "../../domain/itinerary/validator";
import {PACE_CONFIG} from "../../domain/itinerary/types";
import type {GenerationRequest,Proposal} from "../../shared/contracts/generated";
import {ENGINE_VERSION,proposalSchema,canonicalRequest} from "./contracts";
export function validateFixtureRequest(request:GenerationRequest){
  const f=fixture();
  if(request.cloudContext!==null||(request.intent==="generate"?request.edit!==null:!request.edit?.baseGenerationId||request.input.mode!=="manual"))return {ok:false as const,code:"VALIDATION_FAILED"};
  // No raw provider place identifiers or private GPS in the fixture runtime.
  if([request.input.startPoint,request.input.endPoint].some(p=>p?.kind==="provider_place"||p?.kind==="user_coordinates"))return {ok:false as const,code:"DATA_RIGHTS_BLOCKED"};
  const v=normalizeContext(request.input,f.catalog,"local");
  if(!v.ok)return {ok:false as const,code:v.issues[0]?.code??"VALIDATION_FAILED"};
  return {ok:true as const,context:v.context,graph:createTravelGraph(f.catalog.venues.map(v=>v.id),f.snapshot)};
}
export type SolverOutcome={result:Proposal;error:null}|{result:null;error:"VALIDATION_FAILED"|"CONFLICT_REQUIRES_REVIEW"|"DATA_RIGHTS_BLOCKED"|"WORKER_FAILURE"};
export function solveFixture(request:GenerationRequest,finalSnapshot:RouteCostSnapshotPort=fixture().snapshot):SolverOutcome{
  if(request.intent!=="generate")return {result:null,error:"VALIDATION_FAILED"};
  const v=validateFixtureRequest(request);
  if(!v.ok)return {result:null,error:v.code==="DATA_RIGHTS_BLOCKED"?"DATA_RIGHTS_BLOCKED":"VALIDATION_FAILED"};
  const {context,graph}=v,options={environment:"local" as const,asOfEpochMs:0,pace:PACE_CONFIG[request.input.pace]};
  const auto=request.input.mode==="auto"?recommend(request.input,fixture().catalog,"local"):null;
  if(auto&&!auto.ok)return {result:null,error:"VALIDATION_FAILED"};
  // Keep canonical input intact; the legacy context.explicit field is the full internal scheduler pool here.
  const poolContext=auto?{...context,explicit:auto.pool,reasons:auto.warnings}:context;
  // Final verification uses a separate authorized snapshot; no network or polling-side acquisition.
  if(finalSnapshot.dataMode!=="fixture")return {result:null,error:"DATA_RIGHTS_BLOCKED"};
  const finalGraph=createTravelGraph(fixture().catalog.venues.map(v=>v.id),finalSnapshot);
  const r=(auto?solveOptimizedAuto(poolContext,graph,options,[finalGraph]):solveOptimizedManual(poolContext,graph,options,[],[finalGraph])).result;
  return project(request,poolContext,r,finalGraph,options);
}
function project(request:GenerationRequest,poolContext:NormalizedContext,r:ManualResult,finalGraph:ReturnType<typeof createTravelGraph>,options:Parameters<typeof validateSchedule>[4]):SolverOutcome{
  const context=poolContext;
  if(r.status==="failed")return {result:null,error:r.reason};
  if(!validateSchedule(poolContext,r.days,r.unplaced,finalGraph,options).valid)return {result:null,error:"CONFLICT_REQUIRES_REVIEW"};
  const warnings:Proposal["warnings"]=[...new Set([...r.warnings,"FIXTURE_ONLY"])].map(code=>({
    code,severity:code==="FIXTURE_ONLY"?"info":r.blockingReview&&(code==="LOCK_CONFLICT"||code==="CONFLICT_REQUIRES_REVIEW")?"blocking":"warning",affectedIds:[],
    message:code==="FIXTURE_ONLY"?"Data sintetis untuk pengujian, bukan estimasi atau jadwal perjalanan nyata.":"Tinjau kondisi dan keterbatasan jadwal sebelum menggunakan hasil.",suggestedAction:"REVIEW_DATA"}));
  if(r.blockingReview&&!warnings.some(w=>w.severity==="blocking"))warnings.push({code:"CONFLICT_REQUIRES_REVIEW",severity:"blocking",affectedIds:[],message:"Jadwal terkunci perlu ditinjau.",suggestedAction:"REVIEW_LOCK"});
  const result=proposalSchema.parse({
    schemaVersion:1,engineVersion:ENGINE_VERSION,status:r.status,input:request.input,timeZone:context.timeZone,
    candidates:poolContext.explicit.map(c=>({destinationId:c.destinationId,name:c.name,origin:c.origin,required:c.required,
      reasonCodes:[...new Set([...c.reasons,...r.allocations.filter(a=>a.destinationId===c.destinationId).flatMap(a=>a.reasons)])],visitMinutes:c.visitMinutes})),
    days:r.days.map(d=>({dayIndex:d.dayIndex,localDate:d.localDate,startMinute:context.days[d.dayIndex-1].window.start,endMinute:context.days[d.dayIndex-1].window.end,
      status:d.visits.length?"planned":"flexible",items:d.visits.map(visit=>({destinationId:visit.destinationId,sequenceNo:visit.sequenceNo,startMinute:visit.startMinute,visitMinutes:visit.endMinute-visit.startMinute,
      locked:!!poolContext.explicit.find(c=>c.destinationId===visit.destinationId)?.lock,scheduleStatus:visit.availability==="unknown_availability"?"unknown_availability":visit.availability==="verified"?"confirmed_window":"estimated"}))})),
    unplaced:r.unplaced.map(u=>({destinationId:u.destinationId,reasonCodes:u.reasons,suggestedActions:["REVIEW_DATA"]})),warnings,dataMode:"fixture",routeValidation:"fixture_only",
  });
  return {result,error:null};
}


/** Only an authorized terminal proposal supplied by the fenced worker is accepted.
 * All mutable layout is reconstructed from its canonical DTO and independently replayed. */
export function solveFixtureEdit(request:GenerationRequest,base:Proposal|null):SolverOutcome{
  const fail=(error:Exclude<SolverOutcome["error"],null>="VALIDATION_FAILED"):SolverOutcome=>({result:null,error});
  const edit=request.edit;
  if(request.intent!=="edit"||!edit?.baseGenerationId||!base||!validateFixtureRequest(request).ok)return fail();
  const parsed=proposalSchema.safeParse(base);if(!parsed.success)return fail();
  const f=fixture(),oldInput=editableInput(parsed.data),newInput=request.input;
  const oldIds=oldInput.selections.map(s=>s.destinationId),newIds=newInput.selections.map(s=>s.destinationId);
  const removed=oldIds.filter(id=>!newIds.includes(id)).sort(),added=newIds.filter(id=>!oldIds.includes(id));
  if(JSON.stringify(removed)!==JSON.stringify([...edit.removeIds].sort())||newInput.mode!=="manual")return fail();
  const expectedSelections=newIds.map(id=>oldInput.selections.find(s=>s.destinationId===id)??{destinationId:id,required:false,priority:0});
  const expectedExcluded=[...new Set([...oldInput.excludedIds,...removed])].filter(id=>!newIds.includes(id)).sort();
  // Only explicit candidate additions/removals and lock changes; other trip settings immutable.
  const expected={...oldInput,selections:expectedSelections,requiredIds:expectedSelections.filter(s=>s.required).map(s=>s.destinationId).sort(),excludedIds:expectedExcluded,locks:newInput.locks};
  if(JSON.stringify(canonicalRequest({...request,input:expected}).input)!==JSON.stringify(canonicalRequest(request).input))return fail();
  const durations=new Map(parsed.data.candidates.map(c=>[c.destinationId,c.visitMinutes]));
  const desired=new Map(edit.desiredItems.map(i=>[i.destinationId,i.visitMinutes]));
  function catalogFor(values:Map<string,number|null>){
    if([...values].some(([id,m])=>{const row=f.catalog.destinations.find(d=>d.destinationId===id);return !row||m===null||!visitDurationAllowed(row.kind,row.visitMinutes,m);}))return null;
    return {...f.catalog,destinations:f.catalog.destinations.map(row=>{
      const v=values.get(row.destinationId);return v!==undefined&&v!==null&&v!==row.visitMinutes?{...row,visitMinutes:v,durationStatus:"estimated" as const}:row;
    })};
  }
  const oldCatalog=catalogFor(durations),newCatalog=catalogFor(new Map([...durations,...desired]));
  if(!oldCatalog||!newCatalog)return fail();
  // Empty auto pool can be explicitly edited by adding a catalog destination.
  const before=normalizeContext(oldIds.length?oldInput:{...oldInput,mode:"auto"},oldCatalog,"local");
  const after=normalizeContext(newInput,newCatalog,"local");
  if(!before.ok||!after.ok)return fail();
  const oldContext={...before.context,input:oldInput},graph=createTravelGraph(f.catalog.venues.map(v=>v.id),f.snapshot),options={environment:"local" as const,asOfEpochMs:0,pace:PACE_CONFIG[newInput.pace]};
  const rows=parsed.data.days.flatMap(d=>d.items.map(i=>({...i,dayIndex:d.dayIndex})));
  const exactContext={...oldContext,explicit:oldContext.explicit.map(c=>{
    const i=rows.find(r=>r.destinationId===c.destinationId);
    return i?{...c,lock:{destinationId:c.destinationId,dayIndex:i.dayIndex,startMinute:i.startMinute,sequenceNo:i.sequenceNo}}:c;
  })};
  const days=oldContext.days.map(d=>simulateDay(exactContext,d.dayIndex,rows.filter(i=>i.dayIndex===d.dayIndex).sort((a,b)=>a.sequenceNo-b.sequenceNo).map(i=>i.destinationId),graph,options));
  if(days.some(d=>d.status==="blocked")||rows.some(row=>!days[row.dayIndex-1]?.visits.some(v=>v.destinationId===row.destinationId&&v.startMinute===row.startMinute&&v.endMinute-v.startMinute===row.visitMinutes&&v.sequenceNo===row.sequenceNo)))return fail("CONFLICT_REQUIRES_REVIEW");
  const unplaced:Unplaced[]=parsed.data.unplaced.map(u=>({destinationId:u.destinationId,reasons:u.reasonCodes.filter((r):r is UnplacedReason=>UNPLACED_REASONS.includes(r as UnplacedReason))}));
  const old=finalizeManual(oldContext,days,unplaced,graph,options,{insertionEvaluations:0,searchLimitReached:false,missingPairs:[],missingPairsTruncated:false});
  if(old.status==="failed")return fail("CONFLICT_REQUIRES_REVIEW");
  const verified:VerifiedEditBase={source:{kind:"generation",id:edit.baseGenerationId},context:oldContext,proposal:old};
  // Explicit removeIds + corresponding exclusion, lock and requirement deltas are the contract's confirmation.
  // An explicit input lock delta is a requested lock change, not silent engine unlocking.
  const permission={additionIds:added,confirmedRemovalIds:removed,confirmedLockChangeIds:[...new Set([...oldInput.locks,...newInput.locks].map(l=>l.destinationId))],confirmedRequiredChangeIds:removed};
  const out=previewEdit(edit,after.context,verified,permission,graph,options);
  if(!out.ok)return fail(out.issues.some(i=>i.code==="LOCK_CONFLICT"||i.code==="CONFLICT_REQUIRES_REVIEW")?"CONFLICT_REQUIRES_REVIEW":"VALIDATION_FAILED");
  return project(request,after.context,out.proposal,graph,options);
}
