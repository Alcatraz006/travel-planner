import {createHash} from "node:crypto";
import {z} from "zod";
import type {DirectedCost,RouteCostSnapshotPort} from "../../domain/itinerary/graph";
import type {ResolvedVenue} from "../../domain/itinerary/types";
import {fixture} from "../jobs/fixture";
import {simulateMatrix,type MockQuotaLedger,type MockOutcome,mockBatchSchema} from "../quota/mock-ledger";

const uuid=z.string().uuid();
// Design-only allowlist. Never sent to any service; no endpoint, credential or transport.
export const GOOGLE_MATRIX_FIELDS=Object.freeze(["originIndex","destinationIndex","status","condition","duration"] as const);
export const GOOGLE_MATRIX_FEATURES=Object.freeze({method:"computeRouteMatrix",travelMode:"DRIVE",routingPreference:"TRAFFIC_UNAWARE"} as const);
const ids=z.array(uuid).min(1).max(64).refine(v=>new Set(v).size===v.length);
const requestSchema=z.strictObject({
  jobId:uuid,fence:mockBatchSchema.shape.fence,batch:mockBatchSchema.shape.batch,
  regionId:uuid,origins:ids,destinations:ids,transport:z.literal("car"),environment:z.literal("local")
});
type MatrixRequest=z.infer<typeof requestSchema>;
const pointSchema=z.strictObject({regionId:uuid,venueId:uuid,environment:z.literal("local")});
export type PointResolution={kind:"resolved";venue:ResolvedVenue;dataMode:"fixture"}|{kind:"unresolved"|"blocked"};
export type MatrixResult={kind:"ok";snapshot:RouteCostSnapshotPort;attempts:number;missingPairs:number}|{kind:"blocked"|"invalid"|"limited"|"denied"|"uncertain"|"unavailable"|"malformed";attempts:number};
export interface PointProvider{resolve(input:unknown):PointResolution}
export interface RouteProvider{acquire(input:unknown):MatrixResult}
type Scenario=MockOutcome|"missing"|"unreachable"|"malformed";
const scenarioSchema=z.array(z.enum(["ok","timeout","429","missing","unreachable","malformed"])).min(1).max(2);
const element=z.discriminatedUnion("kind",[
  z.strictObject({originIndex:z.number().int().nonnegative(),destinationIndex:z.number().int().nonnegative(),kind:z.literal("known"),durationSeconds:z.number().int().positive().max(86400*7)}),
  z.strictObject({originIndex:z.number().int().nonnegative(),destinationIndex:z.number().int().nonnegative(),kind:z.literal("unreachable")}),
  z.strictObject({originIndex:z.number().int().nonnegative(),destinationIndex:z.number().int().nonnegative(),kind:z.literal("unknown")})
]);
type Element=z.infer<typeof element>;
const fixtureCost={quality:"fixture",permittedForScheduling:true,validUntilEpochMs:null,scope:{kind:"static"}} as const;
const pairKey=(from:string,to:string)=>JSON.stringify([from,to]);

/** Strict normalized synthetic elements, not a parser for a Google response.
 * Missing indices never become zero or reverse edges. Self pairs cost units but graph owns same-venue transfer. */
export function normalizeFixtureMatrix(origins:readonly string[],destinations:readonly string[],raw:unknown):{snapshot:RouteCostSnapshotPort;missingPairs:number}|null{
  if(!ids.safeParse(origins).success||!ids.safeParse(destinations).success||origins.length*destinations.length>64)return null;
  const parsed=z.array(element).max(64).safeParse(raw);if(!parsed.success)return null;
  const byIndex=new Map<string,Element>();
  for(const e of parsed.data){
    const k=pairKey(String(e.originIndex),String(e.destinationIndex));
    if(e.originIndex>=origins.length||e.destinationIndex>=destinations.length||byIndex.has(k))return null;
    byIndex.set(k,e);
  }
  const edges:DirectedCost[]=[];let missingPairs=0;
  origins.forEach((from,i)=>destinations.forEach((to,j)=>{
    if(from===to)return;
    const e=byIndex.get(pairKey(String(i),String(j)));
    if(!e||e.kind==="unknown"){missingPairs++;edges.push({from,to,transport:"car",value:{kind:"unknown",durationSeconds:null}});}
    else if(e.kind==="unreachable")edges.push({from,to,transport:"car",value:{kind:"unreachable",durationSeconds:null,...fixtureCost}});
    else edges.push({from,to,transport:"car",value:{kind:"known",durationSeconds:e.durationSeconds,...fixtureCost}});
  }));
  return {snapshot:{dataMode:"fixture",edges},missingPairs};
}

/** Canonical order matters because provider element indices refer to ordered arrays.
 * No labels/GPS/place identifiers, raw response or credentials in digest or stored payload. */
function requestDigest(r:MatrixRequest){
  return createHash("sha256").update(JSON.stringify(["mock-matrix-v1",r.regionId,r.transport,r.origins,r.destinations,GOOGLE_MATRIX_FEATURES,GOOGLE_MATRIX_FIELDS])).digest("hex");
}
function authorized(regionId:string,venueId:string){
  const {catalog}=fixture();return regionId===catalog.region.id&&catalog.venues.some(v=>v.id===venueId&&v.permitted);
}
export class MockPointProvider implements PointProvider{
  resolve(input:unknown):PointResolution{
    const p=pointSchema.safeParse(input);if(!p.success)return {kind:"blocked"};
    if(!authorized(p.data.regionId,p.data.venueId))return {kind:"unresolved"};
    return {kind:"resolved",venue:{kind:"venue",id:p.data.venueId},dataMode:"fixture"};
  }
}
export class MockRouteProvider implements RouteProvider{
  constructor(private readonly ledgerForDigest:(digest:string)=>MockQuotaLedger,private readonly scenarios:readonly Scenario[]=["ok"]){}
  acquire(input:unknown):MatrixResult{
    const p=requestSchema.safeParse(input),script=scenarioSchema.safeParse(this.scenarios);
    if(!p.success||!script.success)return {kind:"invalid",attempts:0};
    const r=p.data;
    if(r.origins.length*r.destinations.length>64)return {kind:"limited",attempts:0};
    if(![...r.origins,...r.destinations].every(id=>authorized(r.regionId,id)))return {kind:"blocked",attempts:0};
    const outcomes:MockOutcome[]=script.data.map(s=>s==="timeout"||s==="429"?s:"ok");
    let result;
    try{result=simulateMatrix(this.ledgerForDigest(requestDigest(r)),{jobId:r.jobId,fence:r.fence,batch:r.batch,origins:r.origins.length,destinations:r.destinations.length},outcomes);}
    catch{return {kind:"unavailable",attempts:0};}
    if(result.kind!=="ok")return {kind:result.kind,attempts:result.attempts};
    // Only project sanctioned fixed fixture after successful settlement. No result is persisted.
    const scenario=script.data[result.attempts-1];
    if(scenario==="malformed")return {kind:"malformed",attempts:result.attempts};
    const fixed=fixture().snapshot.edges, elements:Element[]=[];
    r.origins.forEach((from,i)=>r.destinations.forEach((to,j)=>{
      if(from===to||scenario==="missing")return;
      const e=fixed.find(x=>x.from===from&&x.to===to&&x.transport==="car");
      if(scenario==="unreachable")elements.push({originIndex:i,destinationIndex:j,kind:"unreachable"});
      else if(e?.value.kind==="known"&&e.value.permittedForScheduling&&e.value.quality==="fixture")
        elements.push({originIndex:i,destinationIndex:j,kind:"known",durationSeconds:e.value.durationSeconds});
    }));
    const normalized=normalizeFixtureMatrix(r.origins,r.destinations,elements);
    return normalized?{kind:"ok",...normalized,attempts:result.attempts}:{kind:"malformed",attempts:result.attempts};
  }
}
/** Explicit nonfunctional Google adapter: no live I/O even if callers supply a key or live flag. */
export class BlockedGoogleProvider implements PointProvider,RouteProvider{
  resolve():PointResolution{return {kind:"blocked"};}
  acquire():MatrixResult{return {kind:"blocked",attempts:0};}
}
