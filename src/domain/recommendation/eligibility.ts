import type {AuthorizedCatalogSnapshot,CatalogDestination,NormalizedContext,PaceConfig,Candidate} from "../itinerary/types";
import {projectCandidate} from "../itinerary/normalize";
import {normalizeWindows,fitsVisit,validScheduleWindow} from "../itinerary/windows";
import {checkIn} from "../itinerary/schedule";
import {RECOMMENDATION_CONFIG as cfg} from "./config";
const idPattern=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
export type Eligible=Readonly<{candidate:Candidate;feasibleDays:number;windowPoints:number;confidencePoints:number}>;
/** Bounded, stable optional query on an authorized snapshot. Explicit/lock candidates never count toward 200. */
export function preRankRows(context:NormalizedContext,catalog:AuthorizedCatalogSnapshot){
  const excluded=new Set([...context.input.excludedIds,...context.explicit.map(c=>c.destinationId)]);
  const interests=new Set(context.input.interests),categories=new Set(catalog.categoryIds);
  const venues=new Set(catalog.venues.filter(v=>v.permitted&&v.regionId===context.input.regionId).map(v=>v.id));
  const eligible=(row:CatalogDestination)=>row.regionId===context.input.regionId&&row.disposition==="published"&&
    idPattern.test(row.destinationId)&&!excluded.has(row.destinationId)&&row.name.trim().length>0&&row.name.length<=160&&
    row.venueId!==null&&venues.has(row.venueId)&&row.visitMinutes!==null&&Number.isInteger(row.visitMinutes)&&row.visitMinutes>0&&row.visitMinutes<=1440&&
    (row.durationStatus==="verified"||row.durationStatus==="estimated")&&row.categoryIds.some(id=>categories.has(id)&&(interests.size===0||interests.has(id)));
  const rows=catalog.destinations.filter(eligible).sort((a,b)=>a.destinationId<b.destinationId?-1:a.destinationId>b.destinationId?1:0);
  return {rows:rows.slice(0,cfg.maxPreRank),matchingCount:rows.length};
}
/** A known suitable window outranks uncertainty. Unknown normal hours may be reviewed;
 * unknown fixed events, invalid/oversized windows, or known impossible days are excluded.
 * Ranking does not prove a full route or schedule is feasible. */
export function evaluateOptional(row:CatalogDestination,catalog:AuthorizedCatalogSnapshot,context:NormalizedContext,pace:PaceConfig):Eligible|null{
  const c=projectCandidate(row,catalog,{origin:"recommended",required:false,priority:0,originalIndex:0,lock:null,reasons:[]});
  const duration=c.visitMinutes;
  if(c.blockingReasons.length||!c.venue||duration===null||c.windows.length>256||c.windows.some(w=>!validScheduleWindow(w)))return null;
  const lead=checkIn(c,pace);
  let known=0,uncertain=0;
  for(const day of context.days){
    if(duration+lead>day.window.end-day.window.start)continue;
    const w=normalizeWindows(c.windows,c.kind==="event",day);
    if(w.status==="known"){
      if(w.intervals.some(i=>{
        const start=c.kind==="event"?i.start:Math.max(i.start,day.window.start+lead);
        return start>=day.window.start+lead&&fitsVisit(w,c.kind==="event",start,duration);
      }))known++;
    }else if(w.status==="unknown"&&c.kind!=="event"&&!w.reasons.includes("SEARCH_LIMIT"))uncertain++;
  }
  if(!known&&!uncertain)return null;
  return {candidate:c,feasibleDays:known+uncertain,windowPoints:known?cfg.weights.window:cfg.unknownWindow,
    confidencePoints:row.sourceStatus==="current"&&row.durationStatus==="verified"?cfg.weights.confidence:cfg.uncertainConfidence};
}
