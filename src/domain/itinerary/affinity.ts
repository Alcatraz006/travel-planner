import type {AffinityEvidence,Candidate} from "./types";
import type {ReasonCode} from "./reasons";
export type AffinityPair=Readonly<{left:string;right:string;strength:1|2|3;reason:Extract<ReasonCode,"SAME_VENUE"|"SAME_AREA"|"NEARBY_AFFINITY">;distanceKm:number|null}>;
export type AffinityGroups=Readonly<{groups:readonly (readonly string[])[];pairs:readonly AffinityPair[]}>;
const cmp=(a:string,b:string)=>a<b?-1:a>b?1:0;
const radians=(x:number)=>x*Math.PI/180;
type Coordinates=NonNullable<AffinityEvidence["independentCoordinates"]>;
function valid(c:Coordinates|undefined):c is Coordinates{
  return !!c&&Number.isFinite(c.latitude)&&Math.abs(c.latitude)<=90&&Number.isFinite(c.longitude)&&Math.abs(c.longitude)<=180;
}
/** Haversine is affinity only. Never estimate road duration from this number. */
function distance(a:Coordinates,b:Coordinates){
  const h=Math.sin(radians(b.latitude-a.latitude)/2)**2+
    Math.cos(radians(a.latitude))*Math.cos(radians(b.latitude))*Math.sin(radians(b.longitude-a.longitude)/2)**2;
  return 6371*2*Math.asin(Math.sqrt(Math.min(1,Math.max(0,h))));
}
/** Authorized coordinate distance for ranking/grouping only, not ETA. */
export function affinityDistanceKm(a:Coordinates|undefined,b:Coordinates|undefined):number|null{
  return valid(a)&&valid(b)?distance(a,b):null;
}
function pair(a:Candidate,b:Candidate):AffinityPair|null{
  if(!a.venue||!b.venue||a.blockingReasons.length||b.blockingReasons.length)return null;
  const left=a.destinationId,right=b.destinationId;
  if(a.venue.id===b.venue.id)return {left,right,strength:3,reason:"SAME_VENUE",distanceKm:0};
  const x=a.affinity?.independentCoordinates,y=b.affinity?.independentCoordinates;
  const km=affinityDistanceKm(x,y);
  if(km!==null&&km>10)return null; // known conflict overrides same-area hint
  if(a.affinity?.approvedAreaId&&a.affinity.approvedAreaId===b.affinity?.approvedAreaId)return {left,right,strength:2,reason:"SAME_AREA",distanceKm:km};
  return km!==null?{left,right,strength:1,reason:"NEARBY_AFFINITY",distanceKm:km}:null;
}
const key=(a:string,b:string)=>JSON.stringify(a<b?[a,b]:[b,a]);
/** Complete-link greedy grouping prevents geographic chaining. No invented venue/area. */
export function buildAffinity(candidates:readonly Candidate[]):AffinityGroups{
  const rows=[...candidates].sort((a,b)=>cmp(a.destinationId,b.destinationId)),all:AffinityPair[]=[];
  for(let i=0;i<rows.length;i++)for(const b of rows.slice(i+1)){
    const p=pair(rows[i],b);if(p)all.push(p);
  }
  const byPair=new Map(all.map(p=>[key(p.left,p.right),p]));
  // Nearest three geo-neighbors per candidate (union), same venue/area always eligible.
  const preferred=new Set<string>();
  for(const a of rows){
    const neighbors=all.filter(p=>p.left===a.destinationId||p.right===a.destinationId)
      .filter(p=>p.strength===1).sort((x,y)=>(x.distanceKm??Infinity)-(y.distanceKm??Infinity)||cmp(key(x.left,x.right),key(y.left,y.right)));
    for(const p of neighbors.slice(0,3))preferred.add(key(p.left,p.right));
  }
  const edges=all.filter(p=>p.strength>1||preferred.has(key(p.left,p.right)))
    .sort((a,b)=>b.strength-a.strength||(a.distanceKm??Infinity)-(b.distanceKm??Infinity)||cmp(a.left,b.left)||cmp(a.right,b.right));
  let groups=rows.map(r=>[r.destinationId]);
  for(const p of edges){
    const a=groups.find(g=>g.includes(p.left)),b=groups.find(g=>g.includes(p.right));
    if(!a||!b||a===b||!a.every(x=>b.every(y=>byPair.has(key(x,y)))))continue;
    // If merged using area/proximity, every cross pair must itself be compatible.
    groups=groups.filter(g=>g!==a&&g!==b).concat([[...a,...b].sort(cmp)]);
  }
  return {groups:groups.sort((a,b)=>cmp(a[0],b[0])),pairs:all};
}
