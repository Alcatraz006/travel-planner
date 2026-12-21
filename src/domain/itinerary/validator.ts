import {allowedMode} from "./input";
import type {TravelGraph} from "./graph";
import {UNPLACED_REASONS,type ReasonCode,type UnplacedReason} from "./reasons";
import {availability,checkIn,legAt,mealBounds,needsMeal,validOptions,type DaySimulation,type Segment,type SimulationOptions,type Unplaced} from "./schedule";
import type {Candidate,DayContext,NormalizedContext,ResolvedVenue} from "./types";
import {dayContexts,fitsVisit} from "./windows";

export type ValidationIssue=Readonly<{code:ReasonCode;dayIndex?:number;destinationId?:string}>;
export type ScheduleValidation=Readonly<{valid:boolean;issues:readonly ValidationIssue[];reviewRequired:boolean}>;
const venue=(id:string):ResolvedVenue=>({kind:"venue",id});
const validMinute=(x:number)=>Number.isInteger(x)&&x>=0&&x<=1440;
const knownReasons=(xs:readonly UnplacedReason[])=>xs.length>0&&xs.every(r=>UNPLACED_REASONS.includes(r));
/** Replay route occupancy independently of search, including actual departure scope. */
function verifyLeg(chunk:readonly Segment[],from:string,to:string,day:DayContext,graph:TravelGraph,o:SimulationOptions):{end:number;reason?:never}|{reason:ReasonCode;end?:never}{
  const legs=chunk.filter(s=>s.kind==="road"||s.kind==="road_buffer"||s.kind==="venue_transfer");
  const first=legs[0];
  if(!first)return {reason:"ROUTE_UNKNOWN"};
  const cost=legAt(graph,venue(from),venue(to),day,first.startMinute,o);
  if(cost.status!=="known")return {reason:cost.reason};
  if(cost.kind==="same_venue"){
    if(legs.length!==1||first.kind!=="venue_transfer"||first.venue!==to||first.fromVenue!==undefined||first.endMinute-first.startMinute!==cost.bufferMinutes)return {reason:"TIME_CONFLICT"};
  }else{
    const buffer=legs[1];
    if(first.kind!=="road"||first.fromVenue!==from||first.venue!==to||first.endMinute-first.startMinute!==cost.driveMinutes||
      legs.length!==(cost.bufferMinutes>0?2:1)||cost.bufferMinutes>0&&(!buffer||buffer.kind!=="road_buffer"||buffer.venue!==to||buffer.startMinute!==first.endMinute||buffer.endMinute-buffer.startMinute!==cost.bufferMinutes))return {reason:"TIME_CONFLICT"};
  }
  const last=legs[legs.length-1];
  // Wait and meal may occur at either stationary end of the leg, never mid-leg.
  for(const s of chunk.filter(s=>s.kind==="wait"||s.kind==="meal")){
    if(s.endMinute<=first.startMinute?s.venue!==from:s.startMinute>=last.endMinute?s.venue!==to:true)return {reason:"TIME_CONFLICT"};
  }
  if(chunk.filter(s=>s.kind==="check_in").some(s=>s.venue!==to||s.startMinute<last.endMinute))return {reason:"TIME_CONFLICT"};
  return {end:last.endMinute};
}
/** Validation is structural/hard-feasibility review, never authorization to accept/persist a revision. */
export function validateSchedule(context:NormalizedContext,days:readonly DaySimulation[],unplaced:readonly Unplaced[],graph:TravelGraph,o:SimulationOptions):ScheduleValidation{
  const issues:ValidationIssue[]=[];
  let reviewRequired=false;
  const add=(code:ReasonCode,dayIndex?:number,destinationId?:string)=>{issues.push({code,...(dayIndex===undefined?{}:{dayIndex}),...(destinationId===undefined?{}:{destinationId})});};
  if(!allowedMode(o.environment,context.dataMode)||!validOptions(o))add("DATA_RIGHTS_BLOCKED");
  const expected=dayContexts(context.input,context.timeZone);
  if(days.length!==expected.length||context.days.length!==expected.length)add("CONFLICT_REQUIRES_REVIEW");
  const seen=new Set<string>();
  const catalog=new Map(context.explicit.map(c=>[c.destinationId,c]));
  function account(id:string,dayIndex?:number):Candidate|undefined{
    const c=catalog.get(id);
    if(!c||seen.has(id))add("CONFLICT_REQUIRES_REVIEW",dayIndex,id);
    seen.add(id);return c;
  }
  function checkUnplaced(item:Unplaced,dayIndex?:number){
    const c=account(item.destinationId,dayIndex);reviewRequired=true;
    if(!knownReasons(item.reasons))add("CONFLICT_REQUIRES_REVIEW",dayIndex,item.destinationId);
    if(c?.lock)reviewRequired=true;
  }
  for(const item of unplaced)checkUnplaced(item);
  for(let i=0;i<days.length;i++){
    const d=days[i],day=expected[i],index=d.dayIndex;
    if(!day||index!==day.dayIndex||d.localDate!==day.localDate||d.timeZone!==day.timeZone){add("CONFLICT_REQUIRES_REVIEW",index);continue;}
    if(d.status==="flexible"||d.status==="blocked"){
      if(d.segments.length||d.visits.length||d.returnMinute!==null||d.status==="flexible"&&d.unplaced.length||d.status==="blocked"&&!d.unplaced.length)add("CONFLICT_REQUIRES_REVIEW",index);
      for(const u of d.unplaced)checkUnplaced(u,index);
      if(d.status==="blocked")reviewRequired=true;
      continue;
    }
    if(d.unplaced.length||!d.visits.length||!context.start||!context.end){add("CONFLICT_REQUIRES_REVIEW",index);continue;}
    let cursor=day.window.start,travelBegun=false;
    for(const s of d.segments){
      if(!validMinute(s.startMinute)||!validMinute(s.endMinute)||s.startMinute<cursor||s.startMinute<day.window.start||s.endMinute>day.window.end||s.endMinute<=s.startMinute||
         travelBegun&&s.startMinute!==cursor||!["road","road_buffer","venue_transfer","visit","check_in","meal","wait"].includes(s.kind)||
         (s.kind==="road")!==(s.fromVenue!==undefined)||(["visit","check_in"].includes(s.kind))!==(s.destinationId!==undefined))add("TIME_CONFLICT",index,s.destinationId);
      if(s.kind==="road"||s.kind==="venue_transfer")travelBegun=true;
      cursor=s.endMinute;
    }
    const meals=d.segments.filter(s=>s.kind==="meal"),bounds=mealBounds(day);
    if(meals.length!==(needsMeal(day)?1:0)||meals.some(s=>s.startMinute<bounds.start||s.endMinute>bounds.end||s.endMinute-s.startMinute!==o.pace.lunchReserveMinutes))add("TIME_CONFLICT",index);
    const visitSegments=d.segments.filter(s=>s.kind==="visit");
    if(visitSegments.length!==d.visits.length)add("CONFLICT_REQUIRES_REVIEW",index);
    let current=context.start.id,offset=0,tentative=false;
    for(let j=0;j<d.visits.length;j++){
      const v=d.visits[j],c=account(v.destinationId,index),seg=visitSegments[j];
      if(!c||!seg||!c.venue||c.blockingReasons.length||c.durationStatus==="unknown"||!c.visitMinutes){add("DESTINATION_UNAVAILABLE",index,v.destinationId);continue;}
      if(seg.destinationId!==v.destinationId||seg.venue!==c.venue.id||seg.startMinute!==v.startMinute||seg.endMinute!==v.endMinute||v.endMinute-v.startMinute!==c.visitMinutes||v.sequenceNo!==j+1||v.durationStatus!==c.durationStatus)add("TIME_CONFLICT",index,v.destinationId);
      if(c.lock&&(c.lock.dayIndex!==undefined&&c.lock.dayIndex!==index||c.lock.sequenceNo!==undefined&&c.lock.sequenceNo!==v.sequenceNo||c.lock.startMinute!==undefined&&c.lock.startMinute!==v.startMinute))add("LOCK_CONFLICT",index,v.destinationId);
      const a=availability(c,day);
      if(!fitsVisit(a.usable,c.kind==="event",v.startMinute,c.visitMinutes)||v.availability!==a.status)add(a.w.reasons[0]??"TIME_CONFLICT",index,v.destinationId);
      if(a.status==="unknown_availability"||a.status==="date_conditional"&&context.dataMode!=="fixture")tentative=true;
      const pos=d.segments.indexOf(seg),chunk=d.segments.slice(offset,pos);
      if(pos<offset||chunk.some(s=>s.kind==="visit"))add("TIME_CONFLICT",index,v.destinationId);
      const lead=checkIn(c,o.pace),checks=chunk.filter(s=>s.kind==="check_in");
      if(checks.length!==(lead>0?1:0)||checks.some(s=>s.destinationId!==v.destinationId||s.venue!==c.venue?.id||s.endMinute!==v.startMinute||s.endMinute-s.startMinute!==lead))add("TIME_CONFLICT",index,v.destinationId);
      const leg=verifyLeg(chunk,current,c.venue.id,day,graph,o);
      if(leg.reason)add(leg.reason,index,v.destinationId);
      else if(leg.end>v.startMinute-lead)add("TIME_CONFLICT",index,v.destinationId);
      current=c.venue.id;offset=pos+1;
    }
    const rest=d.segments.slice(offset);
    if(rest.some(s=>s.kind==="check_in"||s.kind==="visit"))add("TIME_CONFLICT",index);
    const final=verifyLeg(rest,current,context.end.id,day,graph,o);
    if(final.reason)add(final.reason,index);
    else if(d.returnMinute!==final.end||final.end>day.window.end)add("DAY_CAPACITY",index);
    if(d.status!==(tentative?"tentative":"scheduled"))add("AVAILABILITY_UNVERIFIED",index);
    reviewRequired ||= tentative;
  }
  for(const id of catalog.keys())if(!seen.has(id))add("CONFLICT_REQUIRES_REVIEW",undefined,id);
  return {valid:issues.length===0,issues,reviewRequired:reviewRequired||issues.length>0};
}
