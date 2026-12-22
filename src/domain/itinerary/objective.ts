import {buildAffinity,type AffinityGroups} from "./affinity";
import type {DaySimulation} from "./schedule";
import type {NormalizedContext} from "./types";
export type LayoutAnchor=Readonly<{destinationId:string;dayIndex:number;sequenceNo:number;startMinute:number}>;
export type Objective=Readonly<{vector:readonly number[];tie:readonly (readonly [number,string,number])[]}>;
export function layoutOf(days:readonly DaySimulation[]):LayoutAnchor[]{
  return days.flatMap(d=>d.visits.map(v=>({destinationId:v.destinationId,dayIndex:d.dayIndex,sequenceNo:v.sequenceNo,startMinute:v.startMinute})));
}
const cmp=(a:string,b:string)=>a<b?-1:a>b?1:0;
/** Lower lexicographic vector is better. Only compare independently hard-feasible states. */
export function objective(context:NormalizedContext,days:readonly DaySimulation[],target:number,anchors:readonly LayoutAnchor[]=[],affinity:AffinityGroups=buildAffinity(context.explicit)):Objective{
  const layout=layoutOf(days),positions=new Map(layout.map(v=>[v.destinationId,v]));
  const priority=Array<number>(21).fill(0);
  let protectedPlaced=0,explicitPlaced=0,optionalPlaced=0,optionalScore=0,uncertain=0,movedDay=0,displacement=0,ordinal=0,travel=0,idle=0,overflow=0,split=0,early=0;
  for(const c of context.explicit){
    if(!positions.has(c.destinationId))continue;
    if(c.origin==="explicit"){
      explicitPlaced++;
      if(c.required||c.lock)protectedPlaced++;
      priority[c.priority===0?20:c.priority-1]++;
    }else{optionalPlaced++;optionalScore+=c.recommendationScore??0;}
  }
  for(const a of anchors){
    const p=positions.get(a.destinationId);
    if(!p)continue; // placement completeness takes precedence
    movedDay+=Number(a.dayIndex!==p.dayIndex);displacement+=Math.abs(a.startMinute-p.startMinute);ordinal+=Math.abs(a.sequenceNo-p.sequenceNo);
  }
  for(const d of days){
    if(d.visits.length)early+=d.dayIndex;
    for(const v of d.visits)if(v.availability==="unknown_availability"||v.availability==="date_conditional"&&context.dataMode!=="fixture")uncertain++;
    for(const s of d.segments){
      const n=s.endMinute-s.startMinute;
      if(s.kind==="road"||s.kind==="road_buffer"||s.kind==="venue_transfer")travel+=n;
      if(s.kind==="wait")idle+=n;
    }
    overflow+=Math.max(0,d.visits.length-target);
  }
  for(const g of affinity.groups)split+=Math.max(0,new Set(g.flatMap(id=>{const p=positions.get(id);return p?[p.dayIndex]:[];})).size-1);
  return {vector:[-protectedPlaced,-explicitPlaced,...priority.map(n=>-n),...(context.input.mode==="auto"?[-optionalPlaced,-optionalScore]:[]),uncertain,movedDay,displacement,ordinal,travel,idle,overflow,split,early],
    tie:layout.map(v=>[v.dayIndex,v.destinationId,v.startMinute])};
}
export function compareObjective(a:Objective,b:Objective):number{
  for(let i=0;i<Math.min(a.vector.length,b.vector.length);i++)if(a.vector[i]!==b.vector[i])return a.vector[i]-b.vector[i];
  if(a.vector.length!==b.vector.length)return a.vector.length-b.vector.length;
  for(let i=0;i<Math.min(a.tie.length,b.tie.length);i++){
    const diff=a.tie[i][0]-b.tie[i][0]||cmp(a.tie[i][1],b.tie[i][1])||a.tie[i][2]-b.tie[i][2];
    if(diff)return diff;
  }
  return a.tie.length-b.tie.length;
}
