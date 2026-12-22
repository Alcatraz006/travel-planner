import {buildAffinity,type AffinityGroups} from "./affinity";
import {allowedMode} from "./input";
import type {RoutePairRequest,TravelGraph} from "./graph";
import {manualCandidates} from "./manual-candidate";
import {toUnplacedReason,UNPLACED_REASONS,type ReasonCode,type UnplacedReason} from "./reasons";
import {simulateDay,validOptions,type DaySimulation,type SimulationOptions,type Unplaced} from "./schedule";
import type {Candidate,NormalizedContext} from "./types";
import {validateSchedule,type ValidationIssue} from "./validator";

export const MAX_INSERTION_EVALUATIONS=8000;
const MAX_DIAGNOSTIC_PAIRS=64;
export type ManualOptions=SimulationOptions&Readonly<{maxInsertionEvaluations?:number}>;
type Diagnostics=Readonly<{insertionEvaluations:number;searchLimitReached:boolean;missingPairs:readonly RoutePairRequest[];missingPairsTruncated:boolean}>;
type Allocation=Readonly<{destinationId:string;dayIndex:number;reasons:readonly ReasonCode[]}>;
export type ManualResult=
  |Readonly<{status:"ready"|"partial";days:readonly DaySimulation[];unplaced:readonly Unplaced[];allocations:readonly Allocation[];
    dataMode:NormalizedContext["dataMode"];routeValidation:"fixture_only"|"verified_estimate"|"partial"|"unknown";warnings:readonly ReasonCode[];blockingReview:boolean;diagnostics:Diagnostics}>
  |Readonly<{status:"failed";reason:"VALIDATION_FAILED"|"DATA_RIGHTS_BLOCKED"|"CONFLICT_REQUIRES_REVIEW";issues:readonly ValidationIssue[];diagnostics:Diagnostics}>;
const unique=<T>(xs:readonly T[])=>[...new Set(xs)];
const cmp=(a:string,b:string)=>a<b?-1:a>b?1:0;
function sortedReasons(reasons:readonly UnplacedReason[]):UnplacedReason[]{
  return unique(reasons).sort((a,b)=>UNPLACED_REASONS.indexOf(a)-UNPLACED_REASONS.indexOf(b));
}
function score(days:readonly DaySimulation[],affinity:AffinityGroups,target:number,fixture:boolean):readonly number[]{
  let uncertain=0,travel=0,idle=0,overflow=0,split=0,early=0;
  const positions=new Map<string,number>();
  for(const d of days){
    if(d.visits.length)early+=d.dayIndex;
    for(const v of d.visits){positions.set(v.destinationId,d.dayIndex);if(v.availability==="unknown_availability"||v.availability==="date_conditional"&&!fixture)uncertain++;}
    for(const s of d.segments){
      const length=s.endMinute-s.startMinute;
      if(s.kind==="road"||s.kind==="road_buffer"||s.kind==="venue_transfer")travel+=length;
      if(s.kind==="wait")idle+=length;
    }
    overflow+=Math.max(0,d.visits.length-target);
  }
  for(const g of affinity.groups)split+=Math.max(0,new Set(g.flatMap(id=>positions.has(id)?[positions.get(id)]:[])).size-1);
  return [uncertain,travel,idle,overflow,split,early];
}
function tie(days:readonly DaySimulation[]){
  return days.flatMap(d=>d.visits.map(v=>[d.dayIndex,v.destinationId,v.startMinute] as const));
}
function better(a:readonly DaySimulation[],b:readonly DaySimulation[],affinity:AffinityGroups,target:number,fixture:boolean){
  const sa=score(a,affinity,target,fixture),sb=score(b,affinity,target,fixture);
  for(let i=0;i<sa.length;i++)if(sa[i]!==sb[i])return sa[i]<sb[i];
  const x=tie(a),y=tie(b);
  for(let i=0;i<Math.min(x.length,y.length);i++){
    const diff=x[i][0]-y[i][0]||cmp(x[i][1],y[i][1])||x[i][2]-y[i][2];
    if(diff)return diff<0;
  }
  return x.length<y.length;
}
function allocationReasons(days:readonly DaySimulation[],context:NormalizedContext,affinity:AffinityGroups):Allocation[]{
  return days.flatMap(d=>d.visits.map(v=>{
    const c=context.explicit.find(x=>x.destinationId===v.destinationId);
    const others=new Set(d.visits.filter(x=>x.destinationId!==v.destinationId).map(x=>x.destinationId));
    const grouped=affinity.groups.find(g=>g.includes(v.destinationId))?.some(id=>others.has(id));
    const relationships=grouped?affinity.pairs.filter(p=>p.left===v.destinationId&&others.has(p.right)||p.right===v.destinationId&&others.has(p.left)).map(p=>p.reason):[];
    return {destinationId:v.destinationId,dayIndex:d.dayIndex,reasons:unique<ReasonCode>([...c?.reasons??[],...relationships,...(grouped?["GROUPED_NEARBY" as const]:[]),...(context.start&&context.end&&context.start.id===context.end.id?["RETURN_TO_START" as const]:[])])};
  }));
}
/** One bounded insertion pass, plus strict sequence-lock retries. No local improvement or auto-add. */
export function solveManual(context:NormalizedContext,graph:TravelGraph,o:ManualOptions):ManualResult{
  const max=o.maxInsertionEvaluations??MAX_INSERTION_EVALUATIONS;
  let evaluations=0,searchLimitReached=false,missingPairsTruncated=false;
  const missing=new Map<string,RoutePairRequest>();
  const diagnostics=():Diagnostics=>({insertionEvaluations:evaluations,searchLimitReached,missingPairs:[...missing.values()],missingPairsTruncated});
  const fail=(reason:Extract<ManualResult,{status:"failed"}>["reason"],issues:readonly ValidationIssue[]=[]):ManualResult=>({status:"failed",reason,issues,diagnostics:diagnostics()});
  if(!allowedMode(o.environment,context.dataMode))return fail("DATA_RIGHTS_BLOCKED");
  const ids=context.explicit.map(c=>c.destinationId),requested=unique([...context.input.selections.map(s=>s.destinationId),...context.input.locks.map(l=>l.destinationId)]);
  if(context.input.mode!=="manual"||!validOptions(o)||!Number.isInteger(max)||max<0||max>MAX_INSERTION_EVALUATIONS||
    ids.length<1||ids.length>20||ids.length!==requested.length||new Set(ids).size!==ids.length||ids.some(id=>!requested.includes(id))||context.explicit.some(c=>c.origin!=="explicit"))return fail("VALIDATION_FAILED");
  // Record bounded diagnostic missing pairs only. No route acquisition, no rights bypass.
  const observed:TravelGraph={cost(from,to,travel,pace){
    const r=graph.cost(from,to,travel,pace);
    if(from&&to&&from.id!==to.id&&r.status==="unknown"&&(r.reason==="ROUTE_UNKNOWN"||r.reason==="ESTIMATE_STALE")){
      const key=JSON.stringify([from.id,to.id,travel.localDate,travel.departureMinute]);
      if(!missing.has(key)){if(missing.size<MAX_DIAGNOSTIC_PAIRS)missing.set(key,{from:{...from},to:{...to},transport:"car",localDate:travel.localDate,departureMinute:travel.departureMinute});else missingPairsTruncated=true;}
    }
    return r;
  }};
  const affinity=buildAffinity(context.explicit);
  let days=context.days.map(d=>simulateDay(context,d.dayIndex,[],graph,o));
  const rejected=new Map<string,Unplaced>(),deferred:Candidate[]=[];
  const unplace=(c:Candidate,reasons:readonly UnplacedReason[])=>rejected.set(c.destinationId,{destinationId:c.destinationId,reasons:sortedReasons(reasons.length?reasons:["TIME_CONFLICT"])});
  function insert(c:Candidate):boolean{
    if(c.blockingReasons.length){unplace(c,c.blockingReasons.map(toUnplacedReason));return false;}
    let best:DaySimulation[]|undefined;const reasons:UnplacedReason[]=[];
    let allowedPositions=0,limited=false;
    outer:for(const d of days){
      if(c.lock?.dayIndex!==undefined&&c.lock.dayIndex!==d.dayIndex)continue;
      const ordered=d.visits.map(v=>v.destinationId);
      for(let p=0;p<=ordered.length;p++){
        if(c.lock?.sequenceNo!==undefined&&p+1!==c.lock.sequenceNo)continue;
        allowedPositions++;
        if(evaluations>=max){searchLimitReached=true;limited=true;break outer;}
        evaluations++;
        const result=simulateDay(context,d.dayIndex,[...ordered.slice(0,p),c.destinationId,...ordered.slice(p)],observed,o);
        if(result.status==="blocked"){
          const own=result.unplaced.find(u=>u.destinationId===c.destinationId);
          if(own)reasons.push(...own.reasons);
          // Existing visits may be displaced by this attempt, but never committed that way.
          for(const reason of UNPLACED_REASONS)if(result.reasons.includes(reason))reasons.push(reason);
          continue;
        }
        const alternate=days.map(x=>x.dayIndex===d.dayIndex?result:x);
        if(!best||better(alternate,best,affinity,o.pace.softVisitTarget,context.dataMode==="fixture"))best=alternate;
      }
    }
    if(best){days=best;rejected.delete(c.destinationId);return true;}
    if(limited)reasons.push("SEARCH_LIMIT");
    if(!allowedPositions)reasons.push("LOCK_CONFLICT");
    // A bounded search failure is not a proof of infeasibility.
    unplace(c,reasons);return false;
  }
  for(const {candidate:c} of manualCandidates(context,o.pace)){
    const sequence=c.lock?.sequenceNo,lockedDay=c.lock?.dayIndex;
    if(sequence!==undefined&&sequence>1&&!days.some(d=>(lockedDay===undefined||d.dayIndex===lockedDay)&&d.visits.length>=sequence-1)&&!c.blockingReasons.length){deferred.push(c);continue;}
    insert(c);
  }
  // Exact sequence locks may need earlier visits to exist first. No fake placeholder reaches output.
  let pending=deferred;
  for(let pass=0;pending.length&&pass<deferred.length;pass++){
    const next:Candidate[]=[];let progress=false;
    for(const c of pending){if(insert(c))progress=true;else next.push(c);}
    pending=next;
    if(!progress)break;
  }
  const unplaced=ids.flatMap(id=>{const row=rejected.get(id);return row?[row]:[];});
  const validation=validateSchedule(context,days,unplaced,graph,o);
  if(!validation.valid)return fail("CONFLICT_REQUIRES_REVIEW",validation.issues);
  const anyPlaced=days.some(d=>d.visits.length>0),partial=unplaced.length>0||days.some(d=>d.status==="tentative")||searchLimitReached;
  const blockingReview=unplaced.some(u=>context.explicit.some(c=>c.destinationId===u.destinationId&&c.lock!==null));
  const warnings=unique<ReasonCode>([...context.reasons,...days.flatMap(d=>d.reasons),...(anyPlaced?[]:["NO_FEASIBLE_ACTIVITIES" as const]),...(searchLimitReached?["SEARCH_LIMIT" as const]:[]),...(blockingReview?["CONFLICT_REQUIRES_REVIEW" as const]:[])]);
  return {status:partial?"partial":"ready",days,unplaced,allocations:allocationReasons(days,context,affinity),dataMode:context.dataMode,
    routeValidation:context.dataMode==="fixture"?"fixture_only":!anyPlaced?"unknown":unplaced.length?"partial":"verified_estimate",warnings,blockingReview,diagnostics:diagnostics()};
}
