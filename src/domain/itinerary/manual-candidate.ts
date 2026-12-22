import type {Candidate,NormalizedContext,PaceConfig} from "./types";
import {availability,checkIn} from "./schedule";
import {fitsVisit} from "./windows";
export type RankedCandidate=Readonly<{candidate:Candidate;feasibleDays:number}>;
const cmp=(a:string,b:string)=>a<b?-1:a>b?1:0;
function scarcity(c:Candidate,context:NormalizedContext,pace:PaceConfig){
  const duration=c.visitMinutes;
  if(c.blockingReasons.length||duration===null||!c.venue)return 0;
  return context.days.filter(day=>{
    if(c.lock?.dayIndex!==undefined&&c.lock.dayIndex!==day.dayIndex)return false;
    const a=availability(c,day),lead=checkIn(c,pace);
    return a.usable.intervals.some(w=>{
      const earliest=Math.max(w.start,day.window.start+lead);
      const start=c.lock?.startMinute??(c.kind==="event"?w.start:earliest);
      return start>=earliest&&fitsVisit(a.usable,c.kind==="event",start,duration);
    });
  }).length;
}
const lockRank=(c:Candidate)=>c.lock?.dayIndex!==undefined||c.lock?.startMinute!==undefined?0:c.lock?1:2;
const priority=(c:Candidate)=>c.priority===0?21:c.priority;
/** Retain the trusted normalized pool exactly. Explicit precedence is inherited from manual mode; optional order is the precomputed auto rank. */
export function manualCandidates(context:NormalizedContext,pace:PaceConfig):readonly RankedCandidate[]{
  return context.explicit.map(candidate=>({candidate,feasibleDays:scarcity(candidate,context,pace)})).sort((a,b)=>
    Number(a.candidate.origin==="recommended")-Number(b.candidate.origin==="recommended")||
    (a.candidate.origin==="recommended"&&b.candidate.origin==="recommended"?a.candidate.originalIndex-b.candidate.originalIndex:0)||
    lockRank(a.candidate)-lockRank(b.candidate)||Number(b.candidate.required)-Number(a.candidate.required)||
    priority(a.candidate)-priority(b.candidate)||a.feasibleDays-b.feasibleDays||
    a.candidate.originalIndex-b.candidate.originalIndex||cmp(a.candidate.destinationId,b.candidate.destinationId));
}
