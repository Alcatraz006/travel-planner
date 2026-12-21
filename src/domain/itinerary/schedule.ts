import {allowedMode} from "./input";
import type {LegResult,TravelGraph} from "./graph";
import {toUnplacedReason,type ReasonCode,type UnplacedReason} from "./reasons";
import type {Candidate,DayContext,Environment,NormalizedContext,PaceConfig,ResolvedVenue} from "./types";
import {fitsVisit,normalizeWindows} from "./windows";

export type SegmentKind="road"|"road_buffer"|"venue_transfer"|"visit"|"check_in"|"meal"|"wait";
export type Segment=Readonly<{kind:SegmentKind;startMinute:number;endMinute:number;venue:string;fromVenue?:string;destinationId?:string}>;
export type Visit=Readonly<{destinationId:string;sequenceNo:number;startMinute:number;endMinute:number;availability:"verified"|"date_conditional"|"unknown_availability";durationStatus:"verified"|"estimated"}>;
export type Unplaced=Readonly<{destinationId:string;reasons:readonly UnplacedReason[]}>;
export type DaySimulation=Readonly<{
  dayIndex:number;localDate:string|null;timeZone:DayContext["timeZone"];
  status:"scheduled"|"tentative"|"flexible"|"blocked";
  segments:readonly Segment[];visits:readonly Visit[];unplaced:readonly Unplaced[];
  returnMinute:number|null;reasons:readonly ReasonCode[];
}>;
export type SimulationOptions=Readonly<{environment:Environment;asOfEpochMs:number;pace:PaceConfig}>;
export const needsMeal=(day:DayContext)=>day.window.start<=720&&day.window.end>=810;
export const mealBounds=(day:DayContext)=>({start:Math.max(day.window.start,690),end:Math.min(day.window.end,870)});
const int=(n:number,min:number,max:number)=>Number.isSafeInteger(n)&&n>=min&&n<=max;
export function validOptions(o:SimulationOptions){
  const p=o.pace;
  return int(o.asOfEpochMs,0,Number.MAX_SAFE_INTEGER)&&int(p.roadBufferMinutes,0,1440)&&int(p.sameVenueTransferMinutes,1,1440)&&
    int(p.lunchReserveMinutes,1,180)&&int(p.eventCheckInMinutes,0,1440)&&int(p.softVisitTarget,1,20);
}
export const checkIn=(c:Candidate,p:PaceConfig)=>c.kind==="event"?(c.checkInMinutes??p.eventCheckInMinutes):0;
export function legAt(graph:TravelGraph,from:ResolvedVenue,to:ResolvedVenue,day:DayContext,minute:number,o:SimulationOptions):LegResult{
  const cost=graph.cost(from,to,{localDate:day.localDate,departureMinute:minute,asOfEpochMs:o.asOfEpochMs,environment:o.environment},o.pace);
  if(cost.status!=="known")return cost;
  // Defense against malformed injected graph implementations as well as unknown costs.
  const same=from.id===to.id;
  const valid=same?cost.kind==="same_venue"&&cost.quality==="same_venue"&&cost.driveSeconds===0&&cost.driveMinutes===0&&cost.bufferMinutes===o.pace.sameVenueTransferMinutes:
    cost.kind==="road"&&int(cost.driveSeconds,1,Number.MAX_SAFE_INTEGER)&&cost.driveMinutes===Math.ceil(cost.driveSeconds/60)&&cost.bufferMinutes===o.pace.roadBufferMinutes&&
    ["fixture","authorized_verified_estimate","authorized_independent_estimate"].includes(cost.quality)&&(o.environment!=="production"||cost.quality!=="fixture");
  return valid&&cost.occupiedMinutes===cost.driveMinutes+cost.bufferMinutes?
    cost:{status:"unknown",driveSeconds:null,driveMinutes:null,occupiedMinutes:null,reason:"ROUTE_UNKNOWN"};
}
export function availability(c:Candidate,day:DayContext){
  const normalized=normalizeWindows(c.windows,c.kind==="event",day);
  // A verified recurring event slot is scheduling evidence, not proof that a
  // particular occurrence will take place. Keep it conditional unless dated.
  const recurringEvent=c.kind==="event"&&day.localDate!==null&&normalized.status==="known"&&
    !c.windows.some(row=>row.kind==="event_slot"&&row.localDate===day.localDate&&row.confirmation==="verified");
  const w=recurringEvent?{...normalized,dateConditional:true,reasons:[...normalized.reasons,"AVAILABILITY_UNVERIFIED" as const]}:normalized;
  // An entirely absent attraction schedule may be proposed tentatively. Ambiguous,
  // invalid or contradictory rows may conceal closures and are not guessed.
  const tentative=w.status==="unknown"&&c.kind!=="event"&&c.windows.length===0;
  return {w,usable:tentative?{...w,status:"known" as const,intervals:[day.window]}:w,
    status:tentative?"unknown_availability" as const:w.dateConditional?"date_conditional" as const:"verified" as const};
}
type Failure={ok:false;reason:ReasonCode;destinationId?:string};
type Success={ok:true;day:DaySimulation;travel:number;idle:number};
type Attempt=Failure|Success;
type MealChoice={gap:number;side:"before"|"after"}|null;
const distinct=<T>(xs:readonly T[])=>[...new Set(xs)];
function empty(day:DayContext,status:"flexible"|"blocked",unplaced:readonly Unplaced[],reasons:readonly ReasonCode[]):DaySimulation{
  return {dayIndex:day.dayIndex,localDate:day.localDate,timeZone:day.timeZone,status,segments:[],visits:[],unplaced,returnMinute:null,reasons};
}
function attempt(context:NormalizedContext,day:DayContext,ordered:readonly Candidate[],graph:TravelGraph,o:SimulationOptions,meal:MealChoice,firstFloor:number,alternate?:Readonly<{index:number;windowIndex:number}>):Attempt{
  if(!context.start||!context.end)return {ok:false,reason:"ORIGIN_UNRESOLVED"};
  let current=context.start,t=day.window.start,travel=0,idle=0;
  const segments:Segment[]=[],visits:Visit[]=[],reasons:ReasonCode[]=[];
  const push=(kind:SegmentKind,start:number,end:number,venue:string,extra:Pick<Segment,"fromVenue"|"destinationId">={})=>{
    if(end>start)segments.push({kind,startMinute:start,endMinute:end,venue,...extra});
  };
  const pause=(until:number)=>{
    // Idle at origin prior to any trip activity is not travel or occupied wait.
    if(visits.length||segments.some(s=>s.kind==="road"||s.kind==="road_buffer"||s.kind==="venue_transfer")){
      push("wait",t,until,current.id);idle+=until-t;
    }
    t=until;
  };
  function eat():boolean{
    const b=mealBounds(day),start=Math.max(t,b.start),end=start+o.pace.lunchReserveMinutes;
    if(end>b.end)return false;
    pause(start);push("meal",start,end,current.id);t=end;return true;
  }
  function addLeg(to:ResolvedVenue,cost:Extract<LegResult,{status:"known"}>){
    if(cost.kind==="road"){
      push("road",t,t+cost.driveMinutes,to.id,{fromVenue:current.id});
      t+=cost.driveMinutes;push("road_buffer",t,t+cost.bufferMinutes,to.id);t+=cost.bufferMinutes;
    }else{push("venue_transfer",t,t+cost.bufferMinutes,to.id);t+=cost.bufferMinutes;}
    travel+=cost.occupiedMinutes;current=to;
  }
  for(let i=0;i<ordered.length;i++){
    const c=ordered[i],fail=(reason:ReasonCode):Failure=>({ok:false,reason,destinationId:c.destinationId});
    if(c.blockingReasons.length)return fail(c.blockingReasons[0]);
    if(!c.venue)return fail("VENUE_UNRESOLVED");
    if(c.durationStatus==="unknown"||!c.visitMinutes||!int(c.visitMinutes,1,1440))return fail("DURATION_UNKNOWN");
    if(c.lock&&(c.lock.dayIndex!==undefined&&c.lock.dayIndex!==day.dayIndex||c.lock.sequenceNo!==undefined&&c.lock.sequenceNo!==i+1))return fail("LOCK_CONFLICT");
    const a=availability(c,day);
    if(a.usable.status!=="known")return fail(a.w.reasons[0]??"AVAILABILITY_UNVERIFIED");
    if(meal?.gap===i&&meal.side==="before"&&!eat())return fail("TIME_CONFLICT");
    let cost=legAt(graph,current,c.venue,day,t,o);
    if(cost.status!=="known")return fail(cost.reason);
    const lead=checkIn(c,o.pace);
    const arrival=t+cost.occupiedMinutes;
    const ready=meal?.gap===i&&meal.side==="after"?Math.max(arrival,mealBounds(day).start)+o.pace.lunchReserveMinutes:arrival;
    if(meal?.gap===i&&meal.side==="after"&&ready>mealBounds(day).end)return fail("TIME_CONFLICT");
    const earliest=Math.max(ready+lead,i===0?firstFloor:0);
    const exact=c.lock?.startMinute;
    const duration=c.visitMinutes;
    const windows=alternate?.index===i?a.usable.intervals.slice(alternate.windowIndex):a.usable.intervals;
    const start=windows.map(w=>exact??(c.kind==="event"?w.start:Math.max(earliest,w.start)))
      .find((s,j)=>s>=earliest&&s>=windows[j].start&&s+duration<=windows[j].end&&fitsVisit(a.usable,c.kind==="event",s,duration));
    if(start===undefined)return fail(exact!==undefined?"LOCK_CONFLICT":"TIME_CONFLICT");
    // Compact idle at origin by delaying the first departure, but only when the
    // graph at the new departure still returns the same permitted cost.
    if(i===0&&(meal?.gap!==0||meal.side!=="after")){
      const later=start-lead-cost.occupiedMinutes;
      if(later>t&&later<1440){
        const updated=legAt(graph,current,c.venue,day,later,o);
        if(updated.status==="known"&&updated.kind===cost.kind&&updated.driveSeconds===cost.driveSeconds&&updated.occupiedMinutes===cost.occupiedMinutes&&updated.quality===cost.quality){t=later;cost=updated;}
      }
    }
    addLeg(c.venue,cost);
    if(meal?.gap===i&&meal.side==="after"&&!eat())return fail("TIME_CONFLICT");
    pause(start-lead);
    push("check_in",t,start,current.id,{destinationId:c.destinationId});
    const end=start+c.visitMinutes;push("visit",start,end,current.id,{destinationId:c.destinationId});
    t=end;visits.push({destinationId:c.destinationId,sequenceNo:i+1,startMinute:start,endMinute:end,availability:a.status,durationStatus:c.durationStatus});
    reasons.push(...a.w.reasons);
  }
  if(meal?.gap===ordered.length&&!eat())return {ok:false,reason:"TIME_CONFLICT"};
  const last=ordered.at(-1);
  if(!last)return {ok:false,reason:"NO_FEASIBLE_ACTIVITIES"};
  const cost=legAt(graph,current,context.end,day,t,o);
  if(cost.status!=="known")return {ok:false,reason:cost.reason,destinationId:last.destinationId};
  if(t+cost.occupiedMinutes>day.window.end)return {ok:false,reason:"DAY_CAPACITY",destinationId:last.destinationId};
  addLeg(context.end,cost);const returnMinute=t;
  if(meal?.gap===ordered.length+1&&!eat())return {ok:false,reason:"TIME_CONFLICT"};
  const tentative=visits.some(v=>v.availability==="unknown_availability"||v.availability==="date_conditional"&&context.dataMode!=="fixture");
  return {ok:true,travel,idle,day:{dayIndex:day.dayIndex,localDate:day.localDate,timeZone:day.timeZone,status:tentative?"tentative":"scheduled",
    segments,visits,unplaced:[],returnMinute,reasons:distinct([...reasons,...context.reasons])}};
}
function better(a:Success,b:Success){
  // Fixed order and same candidates: compare occupied transport, idle, stable earliest visit.
  return a.travel<b.travel||a.travel===b.travel&&(a.idle<b.idle||a.idle===b.idle&&a.day.visits[0].startMinute<b.day.visits[0].startMinute);
}
/** One ordered day only: never choose, drop, reorder or silently relocate candidates. */
export function simulateDay(context:NormalizedContext,dayIndex:number,orderedIds:readonly string[],graph:TravelGraph,o:SimulationOptions):DaySimulation{
  const day=context.days.find(d=>d.dayIndex===dayIndex);
  if(!day)throw Error("INVALID_DAY_INDEX");
  const blocked=(reason:ReasonCode,failures:readonly Failure[]=[])=>
    empty(day,"blocked",distinct(orderedIds).map(id=>{
      const observed=failures.filter(f=>!f.destinationId||f.destinationId===id).map(f=>f.reason);
      return {destinationId:id,reasons:distinct((observed.length?observed:[failures.length?"NO_FEASIBLE_ACTIVITIES":reason]).map(toUnplacedReason))};
    }),distinct([reason,...context.reasons,...failures.map(f=>f.reason)]));
  if(!allowedMode(o.environment,context.dataMode))return blocked("DATA_RIGHTS_BLOCKED");
  if(!validOptions(o)||orderedIds.length>20||distinct(orderedIds).length!==orderedIds.length)return blocked("CONFLICT_REQUIRES_REVIEW");
  if(!orderedIds.length)return empty(day,"flexible",[],["FLEXIBLE_DAY",...context.reasons]);
  const ordered:Candidate[]=[];
  for(const id of orderedIds){const c=context.explicit.find(x=>x.destinationId===id);if(!c)return blocked("DESTINATION_UNAVAILABLE");ordered.push(c);}
  const choices:MealChoice[]=needsMeal(day)?[
    {gap:0,side:"before"},...ordered.flatMap((_,i):MealChoice[]=>i===0?[{gap:0,side:"after"}]:[{gap:i,side:"before"},{gap:i,side:"after"}]),
    {gap:ordered.length,side:"before"},{gap:ordered.length+1,side:"before"}
  ]:[null];
  let best:Success|undefined;const failures:Failure[]=[];
  const failedChoices:MealChoice[]=[];
  for(const meal of choices){
    const a=attempt(context,day,ordered,graph,o,meal,0);
    if(!a.ok){failures.push(a);failedChoices.push(meal);continue;}
    if(!best||better(a,best))best=a;
    // Bounded slack probe: delay an unlocked non-event first visit by existing
    // idle, run the whole chain including meal and actual departure costs again.
    if(!ordered[0].lock&&ordered[0].kind!=="event"&&a.idle>0){
      const shifted=attempt(context,day,ordered,graph,o,meal,a.day.visits[0].startMinute+a.idle);
      if(shifted.ok&&(!best||better(shifted,best)))best=shifted;
    }
  }
  // Retry alternative windows when the earliest chain fails (e.g. a later
  // departure validity band). Bound total extra probes independently of n.
  let probes=0,limited=false;
  if(!best){
    outer:for(const meal of failedChoices)for(let i=0;i<ordered.length;i++){
      const a=availability(ordered[i],day);
      if(ordered[i].lock?.startMinute!==undefined)continue;
      for(let w=1;w<a.usable.intervals.length;w++){
        if(probes>=32){limited=true;break outer;}
        probes++;
        const next=attempt(context,day,ordered,graph,o,meal,0,{index:i,windowIndex:w});
        if(next.ok){if(!best||better(next,best))best=next;}
        else failures.push(next);
      }
    }
  }
  // Search is intentionally bounded; failure is not a proof of infeasibility.
  if(limited&&!best)failures.push({ok:false,reason:"SEARCH_LIMIT"});
  return best?.day??blocked(limited?"SEARCH_LIMIT":failures[0]?.reason??"NO_FEASIBLE_ACTIVITIES",failures);
}
