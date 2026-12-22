import type {Trip} from "../../shared/contracts/generated";

export type Template = "journal" | "minimal";
export type PosterItem = Readonly<{name:string;start:string;duration:string}>;
export type PosterDay = Readonly<{dayIndex:number;items:readonly PosterItem[]}>;
export type Poster = Readonly<{title:string;version:number;region:string;zone:string;partial:boolean;days:readonly PosterDay[];unplaced:readonly string[]}>;
// Only the authorized Bali fixture is eligible in this work package.
const BALI="10000000-0000-4000-8000-000000000001";
const zones={"Asia/Jakarta":"WIB","Asia/Makassar":"WITA","Asia/Jayapura":"WIT"} as const;
const safeText=(s:string,limit:number)=>typeof s==="string"&&s.trim().length>0&&s.length<=limit&&!/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/u.test(s);
const minute=(m:number)=>String(Math.floor(m/60)).padStart(2,"0")+":"+String(m%60).padStart(2,"0");
const validInt=(n:number,min:number,max:number)=>Number.isInteger(n)&&n>=min&&n<=max;
/** Explicit allowlist. No private PlanInput, ids, timestamps, dates, route data or free-form warnings leave this boundary.
 * The caller obtains a schema-validated owned Trip through the existing no-store API, never a proposal/history DTO. */
export function projectActivePoster(trip:Trip,includeTitle=false):Poster|null{
  const r=trip.activeRevision;
  if(!r||trip.status!=="saved"||r.id!==trip.activeRevisionId||r.tripId!==trip.id||!validInt(r.version,1,Number.MAX_SAFE_INTEGER))return null;
  const p=r.proposal;
  if(p.dataMode!=="fixture"||p.routeValidation!=="fixture_only"||p.engineVersion!=="fixture-v0.1"||p.input.regionId!==BALI||trip.regionId!==BALI||p.timeZone!=="Asia/Makassar")return null;
  if(r.status!==p.status||!["ready","partial"].includes(r.status)||r.status==="partial"&&!r.partialAcknowledged||p.warnings.some(w=>w.severity==="blocking"))return null;
  if(!validInt(p.input.days,1,7)||p.days.length!==p.input.days||p.candidates.length>20||p.unplaced.length>20)return null;
  const names=new Map<string,string>();
  for(const c of p.candidates){if(names.has(c.destinationId)||!safeText(c.name,160))return null;names.set(c.destinationId,c.name);}
  const seen=new Set<string>();const days:PosterDay[]=[];
  for(let i=0;i<p.days.length;i++){
    const d=p.days[i];if(d.dayIndex!==i+1||d.items.length>20||(d.status==="flexible")!==(d.items.length===0))return null;
    const items:PosterItem[]=[];
    for(let j=0;j<d.items.length;j++){
      const item=d.items[j],name=names.get(item.destinationId);
      if(!name||seen.has(item.destinationId)||item.sequenceNo!==j+1||!validInt(item.startMinute,0,1439)||!validInt(item.visitMinutes,1,1440)||item.startMinute+item.visitMinutes>1440)return null;
      seen.add(item.destinationId);items.push({name,start:minute(item.startMinute),duration:item.visitMinutes+" menit"});
    }
    days.push({dayIndex:d.dayIndex,items});
  }
  const unplaced:string[]=[];
  for(const item of p.unplaced){const name=names.get(item.destinationId);if(!name||seen.has(item.destinationId))return null;seen.add(item.destinationId);unplaced.push(name);}
  if(seen.size!==names.size||(r.status==="ready"&&unplaced.length!==0))return null;
  const title=includeTitle?r.titleSnapshot:"Perjalanan Bali";
  if(!safeText(title,120))return null;
  return {title,version:r.version,region:"Bali",zone:zones[p.timeZone],partial:r.status==="partial",days,unplaced};
}
