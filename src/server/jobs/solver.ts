import {fixture} from "./fixture";
import {recommend} from "../../domain/recommendation/rank";
import {normalizeContext} from "../../domain/itinerary/normalize";
import {createTravelGraph,type RouteCostSnapshotPort} from "../../domain/itinerary/graph";
import {solveOptimizedManual,solveOptimizedAuto} from "../../domain/itinerary/local-improve";
import {validateSchedule} from "../../domain/itinerary/validator";
import {PACE_CONFIG} from "../../domain/itinerary/types";
import type {GenerationRequest,Proposal} from "../../shared/contracts/generated";
import {ENGINE_VERSION,proposalSchema} from "./contracts";
export function validateFixtureRequest(request:GenerationRequest){
  const f=fixture();
  if(request.intent!=="generate"||request.cloudContext!==null||request.edit!==null)return {ok:false as const,code:"VALIDATION_FAILED"};
  // No raw provider place identifiers or private GPS in the fixture runtime.
  if([request.input.startPoint,request.input.endPoint].some(p=>p?.kind==="provider_place"||p?.kind==="user_coordinates"))return {ok:false as const,code:"DATA_RIGHTS_BLOCKED"};
  const v=normalizeContext(request.input,f.catalog,"local");
  if(!v.ok)return {ok:false as const,code:v.issues[0]?.code??"VALIDATION_FAILED"};
  return {ok:true as const,context:v.context,graph:createTravelGraph(f.catalog.venues.map(v=>v.id),f.snapshot)};
}
export type SolverOutcome={result:Proposal;error:null}|{result:null;error:"VALIDATION_FAILED"|"CONFLICT_REQUIRES_REVIEW"|"DATA_RIGHTS_BLOCKED"|"WORKER_FAILURE"};
export function solveFixture(request:GenerationRequest,finalSnapshot:RouteCostSnapshotPort=fixture().snapshot):SolverOutcome{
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
