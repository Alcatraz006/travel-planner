import {z} from "zod";
import type {EditItem,EditRequest} from "../../shared/contracts/generated";
import {allowedMode} from "./input";
import type {TravelGraph} from "./graph";
import {optimizeFrom,solveOptimizedManual,type OptimizationOptions,type OptimizedResult} from "./local-improve";
import type {LayoutAnchor} from "./objective";
import {simulateDay,validOptions,type DaySimulation,type Unplaced} from "./schedule";
import {finalizeManual,MAX_INSERTION_EVALUATIONS,type Diagnostics,type ManualResult} from "./scheduler";
import type {Lock,NormalizedContext} from "./types";

const uuid=z.string().regex(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i).transform(v=>v.toLowerCase());
const item=z.strictObject({destinationId:uuid,dayIndex:z.number().int().min(1).max(7),sequenceNo:z.number().int().min(1).max(20),startMinute:z.number().int().min(0).max(1439),visitMinutes:z.number().int().min(1).max(1440)});
export const editSchema=z.strictObject({baseGenerationId:uuid.nullable(),desiredItems:z.array(item).max(20),removeIds:z.array(uuid).max(20),allowReschedule:z.boolean()}) satisfies z.ZodType<EditRequest>;
/** Authorized, unexpired proposal or current accepted revision supplied by the service.
 * The domain never authenticates arbitrary client-claimed base layout or confirmations. */
export type VerifiedEditBase=Readonly<{source:Readonly<{kind:"generation"|"revision";id:string}>;context:NormalizedContext;proposal:Exclude<ManualResult,{status:"failed"}>}>;
export type VerifiedEditPermissions=Readonly<{additionIds:readonly string[];confirmedRemovalIds:readonly string[];confirmedLockChangeIds:readonly string[];confirmedRequiredChangeIds:readonly string[]}>;
export type EditIssue=Readonly<{code:"VALIDATION_FAILED"|"INVALID_SELECTION"|"LOCK_CONFLICT"|"CONFLICT_REQUIRES_REVIEW"|"DATA_RIGHTS_BLOCKED";field:string;destinationId?:string}>;
type Validation={ok:true;edit:EditRequest;anchors:readonly LayoutAnchor[];targets:readonly EditItem[]}|{ok:false;issues:readonly EditIssue[]};
export type EditOutcome={ok:false;issues:readonly EditIssue[]}|{ok:true;proposal:ManualResult;optimization:OptimizedResult["optimization"]};
const distinct=<T>(xs:readonly T[])=>new Set(xs).size===xs.length;
const lockEquals=(a:Readonly<Lock>|null,b:Readonly<Lock>|null)=>!a||!b?a===b:a.dayIndex===b.dayIndex&&a.startMinute===b.startMinute&&a.sequenceNo===b.sequenceNo;
const matchesLock=(d:EditItem,l:Readonly<Lock>|null)=>!l||(l.dayIndex===undefined||l.dayIndex===d.dayIndex)&&(l.sequenceNo===undefined||l.sequenceNo===d.sequenceNo)&&(l.startMinute===undefined||l.startMinute===d.startMinute);
const cleanMetrics=()=>({localEvaluations:0,improvementPasses:0,repairPasses:0,acceptedImprovements:0,searchLimitReached:false});
const diagnostics=(evaluations=0):Diagnostics=>({insertionEvaluations:evaluations,searchLimitReached:false,missingPairs:[],missingPairsTruncated:false});
export function validateEdit(raw:unknown,context:NormalizedContext,base:VerifiedEditBase,permissions:VerifiedEditPermissions):Validation{
  const parsed=editSchema.safeParse(raw);
  if(!parsed.success)return {ok:false,issues:parsed.error.issues.map(i=>({code:"VALIDATION_FAILED",field:i.path.join(".")||"edit"}))};
  const edit=parsed.data,issues:EditIssue[]=[];
  const add=(code:EditIssue["code"],field:string,destinationId?:string)=>issues.push({code,field,...(destinationId?{destinationId}:{})});
  const current=new Map(context.explicit.map(c=>[c.destinationId,c])),old=new Map(base.context.explicit.map(c=>[c.destinationId,c]));
  const baseRows=base.proposal.days.flatMap(d=>d.visits.map(v=>({...v,dayIndex:d.dayIndex})));
  const baseIds=[...baseRows.map(v=>v.destinationId),...base.proposal.unplaced.map(u=>u.destinationId)];
  const requestedIds=[...new Set([...context.input.selections.map(s=>s.destinationId),...context.input.locks.map(l=>l.destinationId)])];
  if(context.input.regionId!==base.context.input.regionId||context.input.mode!=="manual"||base.context.input.mode!=="manual"||
    current.size!==context.explicit.length||old.size!==base.context.explicit.length||current.size!==requestedIds.length||requestedIds.some(id=>!current.has(id))||
    context.explicit.some(c=>c.origin!=="explicit")||!distinct(baseIds)||baseIds.length!==old.size||baseIds.some(id=>!old.has(id))||
    (base.source.kind==="generation"?edit.baseGenerationId!==base.source.id:edit.baseGenerationId!==null))add("VALIDATION_FAILED","base");
  if(!distinct(edit.removeIds)||!distinct(edit.desiredItems.map(x=>x.destinationId)))add("INVALID_SELECTION","edit");
  const removed=new Set(edit.removeIds);
  for(const id of removed){
    const c=old.get(id);
    if(!c||current.has(id)||!context.input.excludedIds.includes(id)||context.input.requiredIds.includes(id)||context.input.locks.some(l=>l.destinationId===id))add("INVALID_SELECTION","removeIds",id);
    if(c&&(c.required||c.lock)&&!permissions.confirmedRemovalIds.includes(id))add("LOCK_CONFLICT","removeIds",id);
    if(c?.lock&&!permissions.confirmedLockChangeIds.includes(id))add("LOCK_CONFLICT","locks",id);
    if(c?.required&&!permissions.confirmedRequiredChangeIds.includes(id))add("LOCK_CONFLICT","requiredIds",id);
  }
  for(const [id,c] of old){
    const n=current.get(id);
    if(!n){if(!removed.has(id))add("INVALID_SELECTION","removeIds",id);continue;}
    if(!lockEquals(c.lock,n.lock)&&!permissions.confirmedLockChangeIds.includes(id))add("LOCK_CONFLICT","locks",id);
    if(c.required&&!n.required&&!permissions.confirmedRequiredChangeIds.includes(id))add("LOCK_CONFLICT","requiredIds",id);
  }
  for(const id of current.keys())if(!old.has(id)&&!permissions.additionIds.includes(id))add("INVALID_SELECTION","additionIds",id);
  const targets=new Map<string,EditItem>();
  for(const v of baseRows)if(current.has(v.destinationId))targets.set(v.destinationId,{destinationId:v.destinationId,dayIndex:v.dayIndex,sequenceNo:v.sequenceNo,startMinute:v.startMinute,visitMinutes:v.endMinute-v.startMinute});
  for(const d of edit.desiredItems){
    const c=current.get(d.destinationId);
    if(!c||removed.has(d.destinationId)){add("INVALID_SELECTION","desiredItems",d.destinationId);continue;}
    // No arbitrary duration override; supplied duration must already be verified/authorized in normalized catalog.
    if(d.visitMinutes!==c.visitMinutes||d.dayIndex>context.input.days||d.startMinute<context.input.dailyStartMinute||d.startMinute+d.visitMinutes>context.input.dailyEndMinute)add("VALIDATION_FAILED","desiredItems",d.destinationId);
    if(!matchesLock(d,c.lock))add("LOCK_CONFLICT","desiredItems",d.destinationId);
    targets.set(d.destinationId,d);
  }
  if(!edit.allowReschedule){
    for(const id of current.keys())if(!old.has(id)&&!targets.has(id))add("INVALID_SELECTION","desiredItems",id);
    for(const d of targets.values()){
      const c=current.get(d.destinationId);
      if(!c||d.dayIndex>context.input.days||d.visitMinutes!==c.visitMinutes||!matchesLock(d,c.lock))add("LOCK_CONFLICT","desiredItems",d.destinationId);
    }
    for(let day=1;day<=context.input.days;day++){
      const rows=[...targets.values()].filter(d=>d.dayIndex===day).sort((a,b)=>a.sequenceNo-b.sequenceNo);
      if(rows.some((r,i)=>r.sequenceNo!==i+1||i>0&&rows[i-1].startMinute+rows[i-1].visitMinutes>r.startMinute))add("CONFLICT_REQUIRES_REVIEW","desiredItems");
    }
  }
  return issues.length?{ok:false,issues}:{ok:true,edit,targets:[...targets.values()],anchors:[...targets.values()].map(d=>({destinationId:d.destinationId,dayIndex:d.dayIndex,sequenceNo:d.sequenceNo,startMinute:d.startMinute}))};
}
function exactAttempt(context:NormalizedContext,targets:readonly EditItem[],base:VerifiedEditBase,graph:TravelGraph,o:OptimizationOptions,max:number):{result:ManualResult;evaluations:number}{
  const byId=new Map(targets.map(t=>[t.destinationId,t])),days:DaySimulation[]=[];
  const constrained:NormalizedContext={...context,explicit:context.explicit.map(c=>{
    const t=byId.get(c.destinationId);
    return t?{...c,lock:{destinationId:c.destinationId,dayIndex:t.dayIndex,sequenceNo:t.sequenceNo,startMinute:t.startMinute}}:c;
  })};
  let count=0;
  const fail=():ManualResult=>({status:"failed",reason:"CONFLICT_REQUIRES_REVIEW",issues:[{code:"LOCK_CONFLICT"}],diagnostics:diagnostics(count)});
  for(const day of context.days){
    const ordered=targets.filter(t=>t.dayIndex===day.dayIndex).sort((a,b)=>a.sequenceNo-b.sequenceNo).map(t=>t.destinationId);
    if(ordered.length&&count>=max)return {result:{...fail(),diagnostics:{...diagnostics(count),searchLimitReached:true}},evaluations:count};
    if(ordered.length)count++;
    const d=simulateDay(constrained,day.dayIndex,ordered,graph,o);
    if(d.status==="blocked")return {result:fail(),evaluations:count};
    days.push(d);
  }
  const unplaced:Unplaced[]=context.explicit.filter(c=>!byId.has(c.destinationId)).map(c=>base.proposal.unplaced.find(u=>u.destinationId===c.destinationId)??{destinationId:c.destinationId,reasons:["SEARCH_LIMIT"]});
  const result=finalizeManual(constrained,days,unplaced,graph,o,diagnostics(count));
  if(result.status==="failed")return {result,evaluations:count};
  // Verify against the original hard locks and restore original allocation reasons.
  return {result:finalizeManual(context,days,unplaced,graph,o,diagnostics(count)),evaluations:count};
}
/** Internal preview only. Exact mode never slides a requested or retained layout.
 * Reschedule uses a feasible exact seed when available, then bounded optimization against anchors. */
export function previewEdit(raw:unknown,context:NormalizedContext,base:VerifiedEditBase,permissions:VerifiedEditPermissions,graph:TravelGraph,o:OptimizationOptions):EditOutcome{
  if(!allowedMode(o.environment,context.dataMode))return {ok:false,issues:[{code:"DATA_RIGHTS_BLOCKED",field:"dataMode"}]};
  const v=validateEdit(raw,context,base,permissions);
  if(!v.ok)return v;
  const max=o.maxInsertionEvaluations??MAX_INSERTION_EVALUATIONS;
  if(!validOptions(o)||!Number.isSafeInteger(max)||max<0||max>MAX_INSERTION_EVALUATIONS)return {ok:false,issues:[{code:"VALIDATION_FAILED",field:"options"}]};
  const exact=exactAttempt(context,v.targets,base,graph,o,max);
  if(!v.edit.allowReschedule)return {ok:true,proposal:exact.result,optimization:cleanMetrics()};
  let optimized:OptimizedResult;
  if(exact.result.status!=="failed")optimized=optimizeFrom(context,exact.result,graph,o,v.anchors);
  else{
    optimized=solveOptimizedManual(context,graph,{...o,maxInsertionEvaluations:max-exact.evaluations},v.anchors);
    optimized={...optimized,result:{...optimized.result,diagnostics:{...optimized.result.diagnostics,insertionEvaluations:exact.evaluations+optimized.result.diagnostics.insertionEvaluations}}};
  }
  return {ok:true,proposal:optimized.result,optimization:optimized.optimization};
}
