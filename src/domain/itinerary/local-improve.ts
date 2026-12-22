import {buildAffinity} from "./affinity";
import type {TravelGraph} from "./graph";
import {manualCandidates} from "./manual-candidate";
import {compareObjective,objective,type LayoutAnchor} from "./objective";
import {UNPLACED_REASONS,type UnplacedReason} from "./reasons";
import {simulateDay,type DaySimulation,type Unplaced} from "./schedule";
import {finalizeManual,solveManual,solveAutoPool,MAX_INSERTION_EVALUATIONS,type ManualOptions,type ManualResult,type Diagnostics} from "./scheduler";
import type {NormalizedContext} from "./types";
import {validateSchedule} from "./validator";

export const MAX_LOCAL_EVALUATIONS=2000,MAX_IMPROVEMENT_PASSES=3,MAX_REPAIR_PASSES=2;
export type OptimizationOptions=ManualOptions&Readonly<{maxLocalEvaluations?:number;maxImprovementPasses?:number;maxRepairPasses?:number}>;
export type OptimizationMetrics=Readonly<{localEvaluations:number;improvementPasses:number;repairPasses:number;acceptedImprovements:number;searchLimitReached:boolean}>;
export type OptimizedResult=Readonly<{result:ManualResult;optimization:OptimizationMetrics}>;
export type PlanState=Readonly<{days:readonly DaySimulation[];unplaced:readonly Unplaced[]}>;
type Budget={max:number;passes:number;repair:number;evaluations:number;usedPasses:number;usedRepair:number;improved:number;limited:boolean};
type Layout=readonly (readonly string[])[];
const same=(a:readonly string[],b:readonly string[])=>a.length===b.length&&a.every((v,i)=>v===b[i]);
const idsOf=(s:PlanState):Layout=>s.days.map(d=>d.visits.map(v=>v.destinationId));
function limits(o:OptimizationOptions,verifyCount:number):Budget|null{
  const max=o.maxLocalEvaluations??MAX_LOCAL_EVALUATIONS,passes=o.maxImprovementPasses??MAX_IMPROVEMENT_PASSES,repair=o.maxRepairPasses??MAX_REPAIR_PASSES;
  if(![max,passes,repair].every(Number.isSafeInteger)||max<0||max>MAX_LOCAL_EVALUATIONS||passes<0||passes>MAX_IMPROVEMENT_PASSES||repair<0||repair>MAX_REPAIR_PASSES||verifyCount>repair)return null;
  return {max,passes,repair,evaluations:0,usedPasses:0,usedRepair:0,improved:0,limited:false};
}
function emptyDiagnostics():Diagnostics{return {insertionEvaluations:0,searchLimitReached:false,missingPairs:[],missingPairsTruncated:false};}
function metrics(b:Budget|null):OptimizationMetrics{return {localEvaluations:b?.evaluations??0,improvementPasses:b?.usedPasses??0,repairPasses:b?.usedRepair??0,acceptedImprovements:b?.improved??0,searchLimitReached:b?.limited??false};}
function failure(reason:Extract<ManualResult,{status:"failed"}>["reason"],diagnostics=emptyDiagnostics()):ManualResult{return {status:"failed",reason,issues:[],diagnostics};}
function flexible(context:NormalizedContext,dayIndex:number):DaySimulation{
  const d=context.days.find(x=>x.dayIndex===dayIndex);
  if(!d)throw Error("INVALID_DAY_INDEX");
  return {dayIndex,localDate:d.localDate,timeZone:d.timeZone,status:"flexible",segments:[],visits:[],unplaced:[],returnMinute:null,reasons:["FLEXIBLE_DAY",...context.reasons]};
}
function accounted(context:NormalizedContext,days:readonly DaySimulation[],prior:readonly Unplaced[],extra:ReadonlyMap<string,readonly UnplacedReason[]>=new Map()):Unplaced[]{
  const placed=new Set(days.flatMap(d=>d.visits.map(v=>v.destinationId)));
  return context.explicit.filter(c=>!placed.has(c.destinationId)).map(c=>({destinationId:c.destinationId,reasons:extra.get(c.destinationId)??prior.find(u=>u.destinationId===c.destinationId)?.reasons??["SEARCH_LIMIT"]}));
}
/** Enumerate stable neighborhood lazily. All locked visits stay in place; simulator checks all lock dimensions. */
function* neighbors(context:NormalizedContext,state:PlanState,o:OptimizationOptions):Generator<Layout>{
  const orders=idsOf(state),candidates=manualCandidates(context,o.pace).map(x=>x.candidate),locked=new Set(candidates.filter(c=>c.lock).map(c=>c.destinationId));
  const replace=(d:number,items:readonly string[])=>orders.map((row,i)=>i===d?items:[...row]);
  const unplaced=new Set(state.unplaced.map(u=>u.destinationId));
  for(const c of candidates.filter(c=>unplaced.has(c.destinationId)&&!c.blockingReasons.length)){
    for(let d=0;d<orders.length;d++)for(let p=0;p<=orders[d].length;p++){
      if(c.lock?.dayIndex!==undefined&&c.lock.dayIndex!==d+1)continue;
      if(c.lock?.sequenceNo!==undefined&&c.lock.sequenceNo!==p+1)continue;
      yield replace(d,[...orders[d].slice(0,p),c.destinationId,...orders[d].slice(p)]);
    }
    // A replacement can recover a higher-priority explicit; displaced IDs are accounted.
    for(let d=0;d<orders.length;d++)for(let p=0;p<orders[d].length;p++)if(!locked.has(orders[d][p])){
      yield replace(d,orders[d].map((id,i)=>i===p?c.destinationId:id));
    }
  }
  for(let a=0;a<orders.length;a++)for(let i=0;i<orders[a].length;i++){
    const id=orders[a][i];if(locked.has(id))continue;
    for(let b=0;b<orders.length;b++){
      const from=orders[a].filter((_,j)=>j!==i),to=a===b?from:orders[b];
      for(let j=0;j<=to.length;j++){
        const moved=[...to.slice(0,j),id,...to.slice(j)];
        if(a===b&&same(moved,orders[a]))continue;
        yield orders.map((row,d)=>d===b?moved:d===a?from:[...row]);
      }
      for(let j=0;j<orders[b].length;j++){
        if(a===b&&j<=i||b<a||locked.has(orders[b][j]))continue;
        const other=orders[b][j];
        if(a===b)yield replace(a,orders[a].map((v,k)=>k===i?other:k===j?id:v));
        else yield orders.map((row,d)=>d===a?row.map((v,k)=>k===i?other:v):d===b?row.map((v,k)=>k===j?id:v):[...row]);
      }
    }
  }
  for(let d=0;d<orders.length;d++)for(let i=0;i<orders[d].length;i++)for(let j=i+1;j<orders[d].length;j++){
    const sub=orders[d].slice(i,j+1);
    if(sub.some(id=>locked.has(id)))continue;
    yield replace(d,[...orders[d].slice(0,i),...sub.reverse(),...orders[d].slice(j+1)]);
  }
}
function simulateChanged(context:NormalizedContext,state:PlanState,layout:Layout,graph:TravelGraph,o:OptimizationOptions,b:Budget):PlanState|null{
  const current=idsOf(state),changed=layout.map((row,i)=>same(row,current[i])? -1:i).filter(i=>i>=0);
  if(!changed.length)return null;
  if(b.evaluations+changed.length>b.max){b.limited=true;return null;}
  const days=[...state.days];
  for(const i of changed){b.evaluations++;const d=simulateDay(context,i+1,layout[i],graph,o);if(d.status==="blocked")return null;days[i]=d;}
  return {days,unplaced:accounted(context,days,state.unplaced)};
}
function improve(context:NormalizedContext,state:PlanState,graph:TravelGraph,o:OptimizationOptions,b:Budget,anchors:readonly LayoutAnchor[]):PlanState{
  const affinity=buildAffinity(context.explicit);
  while(b.usedPasses<b.passes){
    b.usedPasses++;
    let best=state,score=objective(context,state.days,o.pace.softVisitTarget,anchors,affinity);
    const seen=new Set<string>();
    for(const candidate of neighbors(context,state,o)){
      const key=JSON.stringify(candidate);if(seen.has(key))continue;seen.add(key);
      const trial=simulateChanged(context,state,candidate,graph,o,b);
      if(b.limited)break;
      if(!trial)continue;
      const value=objective(context,trial.days,o.pace.softVisitTarget,anchors,affinity);
      if(compareObjective(value,score)<0){best=trial;score=value;}
    }
    if(best===state)break;
    state=best;b.improved++;
    if(b.limited)break;
  }
  return state;
}
/** Re-simulate under new directed graph, remove low-ranked candidates when required.
 * If budget ends, affected days are explicitly emptied, never return stale legs. */
function repair(context:NormalizedContext,state:PlanState,graph:TravelGraph,o:OptimizationOptions,b:Budget):PlanState{
  const rank=manualCandidates(context,o.pace).map(x=>x.candidate.destinationId),extra=new Map<string,readonly UnplacedReason[]>();
  const days:DaySimulation[]=[];
  for(const old of state.days){
    // Retain unaffected time/layout exactly when its existing segments replay on the new graph.
    const isolated=context.days.map(d=>d.dayIndex===old.dayIndex?old:flexible(context,d.dayIndex));
    if(validateSchedule(context,isolated,accounted(context,isolated,state.unplaced),graph,o).valid){days.push(old);continue;}
    let order=old.visits.map(v=>v.destinationId),next:DaySimulation|undefined;
    let lastReasons:UnplacedReason[]=["ROUTE_UNKNOWN"];
    while(order.length){
      if(b.evaluations>=b.max){b.limited=true;lastReasons=["SEARCH_LIMIT"];break;}
      b.evaluations++;
      const trial=simulateDay(context,old.dayIndex,order,graph,o);
      if(trial.status!=="blocked"){next=trial;break;}
      lastReasons=UNPLACED_REASONS.filter(r=>trial.reasons.includes(r));
      if(!lastReasons.length)lastReasons=["TIME_CONFLICT"];
      // Remove lowest precedence. Exact locks cannot be moved; unplaced locks remain blocking.
      const victim=[...order].sort((a,c)=>rank.indexOf(c)-rank.indexOf(a))[0];
      const own=trial.unplaced.find(u=>u.destinationId===victim);
      extra.set(victim,own?.reasons.length?own.reasons:lastReasons);
      order=order.filter(id=>id!==victim);
    }
    if(!next){for(const id of order)extra.set(id,lastReasons);next=flexible(context,old.dayIndex);}
    days.push(next);
  }
  return {days,unplaced:accounted(context,days,state.unplaced,extra)};
}
/** Optimize a verified initial proposal. Verification snapshots are injected, never fetched.
 * Local, all repair evaluations and improvement passes share one budget. */
export function optimizeFrom(context:NormalizedContext,initial:ManualResult,graph:TravelGraph,o:OptimizationOptions,anchors:readonly LayoutAnchor[]=[],verificationGraphs:readonly TravelGraph[]=[]):OptimizedResult{
  const b=limits(o,verificationGraphs.length);
  if(!b)return {result:failure("VALIDATION_FAILED"),optimization:metrics(b)};
  if(initial.status==="failed")return {result:initial,optimization:metrics(b)};
  if(!validateSchedule(context,initial.days,initial.unplaced,graph,o).valid)return {result:failure("CONFLICT_REQUIRES_REVIEW",initial.diagnostics),optimization:metrics(b)};
  let state:PlanState={days:initial.days,unplaced:initial.unplaced};
  state=improve(context,state,graph,o,b,anchors);
  let current=graph;
  for(const verified of verificationGraphs){
    current=verified;b.usedRepair++;
    if(!validateSchedule(context,state.days,state.unplaced,current,o).valid)state=repair(context,state,current,o,b);
    if(!b.limited)state=improve(context,state,current,o,b,anchors);
  }
  const diagnostics={...initial.diagnostics,searchLimitReached:initial.diagnostics.searchLimitReached||b.limited};
  return {result:finalizeManual(context,state.days,state.unplaced,current,o,diagnostics),optimization:metrics(b)};
}
export function solveOptimizedManual(context:NormalizedContext,graph:TravelGraph,o:OptimizationOptions,anchors:readonly LayoutAnchor[]=[],verificationGraphs:readonly TravelGraph[]=[]):OptimizedResult{
  if(!limits(o,verificationGraphs.length)||o.maxInsertionEvaluations!==undefined&&(!Number.isSafeInteger(o.maxInsertionEvaluations)||o.maxInsertionEvaluations<0||o.maxInsertionEvaluations>MAX_INSERTION_EVALUATIONS))return {result:failure("VALIDATION_FAILED"),optimization:metrics(null)};
  return optimizeFrom(context,solveManual(context,graph,o),graph,o,anchors,verificationGraphs);
}

/** Auto uses the same insertion, replay and improvement after the server has ranked the authorized pool. */
export function solveOptimizedAuto(context:NormalizedContext,graph:TravelGraph,o:OptimizationOptions,verificationGraphs:readonly TravelGraph[]=[]):OptimizedResult{
  return optimizeFrom(context,solveAutoPool(context,graph,o),graph,o,[],verificationGraphs);
}
