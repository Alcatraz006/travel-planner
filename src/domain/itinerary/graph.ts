import type {ReasonCode} from "./reasons";
import {localDateForDay} from "../../shared/contracts/setup";
import type {DataMode,Environment,PaceConfig,ResolvedVenue} from "./types";
export type CostQuality="fixture"|"authorized_verified_estimate"|"authorized_independent_estimate";
export type CostScope=Readonly<{kind:"static"}>|Readonly<{kind:"departure";localDate:string;startMinute:number;endMinute:number}>;
type AuthorizedCost=Readonly<{quality:CostQuality;permittedForScheduling:boolean;validUntilEpochMs:number|null;scope:CostScope}>;
export type DirectedCost=Readonly<{
  from:string;to:string;transport:"car";
  value:Readonly<{kind:"unknown";durationSeconds:null}>|
    (AuthorizedCost & (Readonly<{kind:"known";durationSeconds:number}>|Readonly<{kind:"unreachable";durationSeconds:null}>));
}>;
export type TravelContext=Readonly<{localDate:string|null;departureMinute:number;asOfEpochMs:number;environment:Environment}>;
export type LegResult=
  |Readonly<{status:"known";kind:"road"|"same_venue";driveSeconds:number;driveMinutes:number;bufferMinutes:number;occupiedMinutes:number;quality:CostQuality|"same_venue"}>
  |Readonly<{status:"unknown"|"unreachable";driveSeconds:null;driveMinutes:null;occupiedMinutes:null;reason:ReasonCode}>;
export interface TravelGraph {
  cost(from:ResolvedVenue|null,to:ResolvedVenue|null,context:TravelContext,pace:PaceConfig):LegResult;
}
/** A pure port describes requested pairs; only a future application adapter may perform I/O. */
export type RoutePairRequest=Readonly<{from:ResolvedVenue;to:ResolvedVenue;transport:"car";localDate:string|null;departureMinute:number}>;
export interface RouteCostSnapshotPort { readonly dataMode:DataMode;readonly edges:readonly DirectedCost[]; }
/** No fake zero or inferred reverse edge. Reject ambiguous repeated directed pairs. */
const key=(from:string,to:string)=>JSON.stringify([from,to]);
const unknown=(reason:ReasonCode="ROUTE_UNKNOWN"):LegResult=>({status:"unknown",driveSeconds:null,driveMinutes:null,occupiedMinutes:null,reason});
const integer=(n:number,min:number,max:number)=>Number.isSafeInteger(n)&&n>=min&&n<=max;
function validScope(scope:CostScope){
  if(scope.kind==="static")return true;
  return localDateForDay(scope.localDate,1)===scope.localDate&&integer(scope.startMinute,0,1439)&&integer(scope.endMinute,1,1440)&&scope.startMinute<scope.endMinute;
}
function copyCost(edge:DirectedCost):DirectedCost{
  const v=edge.value;
  return {...edge,value:v.kind!=="unknown"?{...v,scope:{...v.scope}}:{...v}};
}
export function createTravelGraph(approvedVenueIds:readonly string[],snapshot:RouteCostSnapshotPort):TravelGraph{
  const nodes=new Set(approvedVenueIds);
  const mode=snapshot.dataMode;
  const edges=new Map<string,DirectedCost>();
  const ambiguous=new Set<string>();
  for(const edge of snapshot.edges){
    if(!nodes.has(edge.from)||!nodes.has(edge.to)||edge.from===edge.to||edge.transport!=="car")continue;
    const k=key(edge.from,edge.to);
    if(edges.has(k)||ambiguous.has(k)){edges.delete(k);ambiguous.add(k);}
    else edges.set(k,copyCost(edge));
  }
  return {cost(from,to,context,pace){
    if(context.environment==="production"&&mode==="fixture")return unknown("DATA_RIGHTS_BLOCKED");
    if(!from||!to||!nodes.has(from.id)||!nodes.has(to.id))return unknown("VENUE_UNRESOLVED");
    if(!integer(context.departureMinute,0,1439)||!integer(context.asOfEpochMs,0,Number.MAX_SAFE_INTEGER)||
        !integer(pace.roadBufferMinutes,0,1440)||!integer(pace.sameVenueTransferMinutes,0,1440))return unknown();
    if(from.id===to.id)return {status:"known",kind:"same_venue",driveSeconds:0,driveMinutes:0,bufferMinutes:pace.sameVenueTransferMinutes,occupiedMinutes:pace.sameVenueTransferMinutes,quality:"same_venue"};
    const edge=edges.get(key(from.id,to.id));
    if(!edge||edge.value.kind==="unknown")return unknown();
    const v=edge.value;
    if(!v.permittedForScheduling||!["fixture","authorized_verified_estimate","authorized_independent_estimate"].includes(v.quality)||
        (v.quality==="fixture")!==(mode==="fixture")||(mode==="independent"&&v.quality==="authorized_verified_estimate"))return unknown("DATA_RIGHTS_BLOCKED");
    if(!validScope(v.scope))return unknown();
    if(v.validUntilEpochMs!==null&&(!integer(v.validUntilEpochMs,0,Number.MAX_SAFE_INTEGER)||v.validUntilEpochMs<=context.asOfEpochMs))return unknown("ESTIMATE_STALE");
    // Non-fixture provider estimates need explicit freshness; independent data may have no expiry only when static.
    if(v.validUntilEpochMs===null&&(v.quality==="authorized_verified_estimate"||v.scope.kind!=="static"))return unknown("ESTIMATE_STALE");
    if(v.scope.kind==="departure"&&(context.localDate===null||context.localDate!==v.scope.localDate||context.departureMinute<v.scope.startMinute||context.departureMinute>=v.scope.endMinute))return unknown("ESTIMATE_STALE");
    if(v.kind==="unreachable")return {status:"unreachable",driveSeconds:null,driveMinutes:null,occupiedMinutes:null,reason:"ROUTE_UNREACHABLE"};
    if(!integer(v.durationSeconds,1,Number.MAX_SAFE_INTEGER))return unknown();
    const driveMinutes=Math.ceil(v.durationSeconds/60);
    return {status:"known",kind:"road",driveSeconds:v.durationSeconds,driveMinutes,bufferMinutes:pace.roadBufferMinutes,occupiedMinutes:driveMinutes+pace.roadBufferMinutes,quality:v.quality};
  }};
}
