import type {Point} from "../../shared/contracts/generated";
import {validateInput,type InputIssue} from "./input";
import type {ReasonCode} from "./reasons";
import {dayContexts} from "./windows";
import type {AffinityEvidence,AuthorizedCatalogSnapshot,Candidate,CatalogDestination,Environment,NormalizedContext,ResolvedVenue,VerifiedPriorContext} from "./types";
/** A venue is resolved only by exact scoped, permitted reference; identical user labels are not proof of location. */
export function resolveVenue(id:string|null,catalog:AuthorizedCatalogSnapshot):ResolvedVenue|null{
  return id!==null&&catalog.venues.some(v=>v.id===id&&v.regionId===catalog.region.id&&v.permitted)?{kind:"venue",id}:null;
}
export function safeAffinity(id:string,catalog:AuthorizedCatalogSnapshot):AffinityEvidence|undefined{
  const row=catalog.venues.find(v=>v.id===id&&v.regionId===catalog.region.id&&v.permitted);
  const evidence=row?.affinity;
  if(!evidence)return undefined;
  const area=typeof evidence.approvedAreaId==="string"&&evidence.approvedAreaId.trim()!==""&&evidence.approvedAreaId.length<=160?evidence.approvedAreaId:undefined;
  const coords=evidence.independentCoordinates;
  const valid=coords&&Number.isFinite(coords.latitude)&&Math.abs(coords.latitude)<=90&&Number.isFinite(coords.longitude)&&Math.abs(coords.longitude)<=180;
  return {...(area?{approvedAreaId:area}:{}),...(valid?{independentCoordinates:{latitude:coords.latitude,longitude:coords.longitude}}:{})};
}
export function resolvePoint(point:Point|null,catalog:AuthorizedCatalogSnapshot):ResolvedVenue|null{
  return point?.kind==="venue"?resolveVenue(point.venueId,catalog):null;
}
/** One projection for explicit and optional rows; use only authorized catalog records. */
export function projectCandidate(row:CatalogDestination,catalog:AuthorizedCatalogSnapshot,
    metadata:Pick<Candidate,"origin"|"required"|"priority"|"originalIndex"|"lock"|"reasons">):Candidate{
    const blockingReasons:ReasonCode[]=[];
    const permitted=row.disposition==="published";
    if(!permitted)blockingReasons.push(row.disposition==="rights_blocked"?"DATA_RIGHTS_BLOCKED":"DESTINATION_UNAVAILABLE");
    const venue=permitted?resolveVenue(row.venueId,catalog):null;
    if(permitted&&!venue)blockingReasons.push("VENUE_UNRESOLVED");
    const visitMinutes=permitted&&row.durationStatus!=="unknown"&&typeof row.visitMinutes==="number"&&Number.isInteger(row.visitMinutes)&&row.visitMinutes>0&&row.visitMinutes<=1440?row.visitMinutes:null;
    if(permitted&&visitMinutes===null)blockingReasons.push("DURATION_UNKNOWN");
    const checkInMinutes=permitted&&typeof row.checkInMinutes==="number"&&Number.isInteger(row.checkInMinutes)&&row.checkInMinutes>=0&&row.checkInMinutes<=1440?row.checkInMinutes:null;
    return {destinationId:row.destinationId,name:permitted?row.name:"Destinasi tidak tersedia",kind:permitted?row.kind:"attraction",...metadata,
      categoryIds:permitted?[...new Set(row.categoryIds.filter(c=>catalog.categoryIds.includes(c)))].sort():[],
      venue,...(venue?{affinity:safeAffinity(venue.id,catalog)}:{}),visitMinutes,durationStatus:visitMinutes===null?"unknown":row.durationStatus,windows:permitted?row.windows.map(w=>({...w})):[],checkInMinutes,blockingReasons};
}
export type ContextResult={ok:true;context:NormalizedContext}|{ok:false;issues:readonly InputIssue[]};
/** Normalizes explicit candidates only. Auto ranking and schedule search belong to later WPs. */
export function normalizeContext(raw:unknown,catalog:AuthorizedCatalogSnapshot,environment:Environment,prior?:VerifiedPriorContext):ContextResult{
  const parsed=validateInput(raw,catalog,environment,prior);
  if(!parsed.ok)return parsed;
  const input=parsed.input;
  const allIds=[...new Set([...input.selections.map(s=>s.destinationId),...input.locks.map(l=>l.destinationId)])];
  const explicit:Candidate[]=allIds.map((id,index)=>{
    const row=catalog.destinations.find(d=>d.destinationId===id&&d.regionId===input.regionId);
    // validateInput ensures membership; a prior lock never invents a catalog destination.
    if(!row)throw Error("INVALID_SELECTION");
    const selection=input.selections.find(s=>s.destinationId===id),lock=input.locks.find(l=>l.destinationId===id)??null;
    const required=Boolean(selection?.required||input.requiredIds.includes(id));
    const reasons:ReasonCode[]=["USER_SELECTED"];
    if(required)reasons.push("USER_REQUIRED");
    if(lock)reasons.push("USER_LOCKED");
    return projectCandidate(row,catalog,{origin:"explicit",required,priority:selection?.priority??0,originalIndex:index,lock,reasons});
  });
  const start=resolvePoint(input.startPoint,catalog),end=resolvePoint(input.endPoint,catalog);
  const reasons:ReasonCode[]=[];
  if(input.startDate===null)reasons.push("DATE_UNSPECIFIED");
  if(!start||!end)reasons.push("ORIGIN_UNRESOLVED");
  if(catalog.dataMode==="fixture")reasons.push("FIXTURE_ONLY");
  return {ok:true,context:{input,dataMode:catalog.dataMode,timeZone:catalog.region.timeZone,days:dayContexts(input,catalog.region.timeZone),start,end,explicit,reasons}};
}
