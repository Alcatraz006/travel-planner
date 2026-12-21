import {z} from "zod";
import {localDateForDay} from "../../shared/contracts/setup";
import type {AuthorizedCatalogSnapshot,Environment,PlanInput,VerifiedPriorContext} from "./types";
const uuid=z.string().regex(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i).transform(v=>v.toLowerCase());
const ids=z.array(uuid).max(20);
const label=z.string().min(1).max(160).refine(v=>v.trim().length>0&&!/[\u0000-\u001f\u007f]/u.test(v));
const minute=z.number().int().min(0).max(1439);
const day=z.number().int().min(1).max(7);
const point=z.discriminatedUnion("kind",[
  z.strictObject({kind:z.literal("area"),label}),
  z.strictObject({kind:z.literal("venue"),venueId:uuid,label}),
  z.strictObject({kind:z.literal("provider_place"),placeId:z.string().min(1).max(512),label}),
  z.strictObject({kind:z.literal("user_coordinates"),label,latitude:z.number().min(-90).max(90),longitude:z.number().min(-180).max(180)}),
]);
const lock=z.strictObject({destinationId:uuid,dayIndex:day.optional(),startMinute:minute.optional(),sequenceNo:z.number().int().min(1).max(20).optional()});
export const planSchema=z.strictObject({
  schemaVersion:z.literal(1),regionId:uuid,mode:z.enum(["manual","auto"]),days:day,startDate:z.iso.date().nullable(),
  transport:z.literal("car"),pace:z.enum(["relaxed","balanced","packed"]),dailyStartMinute:minute,dailyEndMinute:z.number().int().min(1).max(1440),
  startPoint:point.nullable(),endPoint:point.nullable(),
  selections:z.array(z.strictObject({destinationId:uuid,required:z.boolean(),priority:z.number().int().min(0).max(20)})).max(20),
  requiredIds:ids,interests:ids,locks:z.array(lock).max(20),excludedIds:ids,
}) satisfies z.ZodType<PlanInput>;
export type InputIssue=Readonly<{code:"VALIDATION_FAILED"|"UNSUPPORTED_REGION"|"INVALID_SELECTION"|"LOCK_CONFLICT"|"DATA_RIGHTS_BLOCKED";field:string}>;
export type InputValidation={ok:true;input:PlanInput}|{ok:false;issues:readonly InputIssue[]};
const duplicate=(xs:readonly string[])=>new Set(xs).size!==xs.length;
export const validZone=(v:string)=>["Asia/Jakarta","Asia/Makassar","Asia/Jayapura"].includes(v);
export const allowedMode=(environment:Environment,mode:AuthorizedCatalogSnapshot["dataMode"])=>mode!=="fixture"||environment!=="production";
/** Input from an API/draft is untrusted; catalog and prior context are injected by an authorized service. */
export function validateInput(raw:unknown,catalog:AuthorizedCatalogSnapshot,environment:Environment,prior:VerifiedPriorContext={previousSelectionIds:[],editCandidateIds:[]}):InputValidation{
  const shape=planSchema.safeParse(raw);
  if(!shape.success)return {ok:false,issues:shape.error.issues.map(i=>({code:"VALIDATION_FAILED",field:i.path.join(".")||"input"}))};
  const input=shape.data,issues:InputIssue[]=[];
  const add=(code:InputIssue["code"],field:string)=>{if(!issues.some(i=>i.code===code&&i.field===field))issues.push({code,field});};
  if(!allowedMode(environment,catalog.dataMode))add("DATA_RIGHTS_BLOCKED","dataMode");
  if(input.regionId!==catalog.region.id||!catalog.region.supported||!catalog.region.published||!validZone(catalog.region.timeZone))add("UNSUPPORTED_REGION","regionId");
  if(input.dailyEndMinute<=input.dailyStartMinute)add("VALIDATION_FAILED","dailyEndMinute");
  if(input.startDate!==null&&(input.startDate.startsWith("0000")||localDateForDay(input.startDate,input.days)===null))add("VALIDATION_FAILED","startDate");
  const selectionIds=input.selections.map(s=>s.destinationId),selectionSet=new Set(selectionIds);
  const locks=input.locks.map(l=>l.destinationId),excluded=new Set(input.excludedIds);
  const effective=new Set([...selectionIds,...locks]);
  const scopeRows=catalog.destinations.filter(d=>d.regionId===input.regionId);
  const known=new Map(scopeRows.map(d=>[d.destinationId,d]));
  if(duplicate(scopeRows.map(d=>d.destinationId))||duplicate(catalog.venues.map(v=>v.id)))add("DATA_RIGHTS_BLOCKED","catalog");
  const eligible=(id:string)=>{
    const row=known.get(id);
    return !!row&&(row.disposition==="published"||prior.previousSelectionIds.includes(id)||prior.editCandidateIds.includes(id));
  };
  if(duplicate(selectionIds)||input.mode==="manual"&&!selectionIds.length||effective.size>20||selectionIds.some(id=>!eligible(id)||excluded.has(id)))add("INVALID_SELECTION","selections");
  if(duplicate(input.requiredIds)||input.requiredIds.some(id=>!selectionSet.has(id)||excluded.has(id)))add("INVALID_SELECTION","requiredIds");
  if(duplicate(input.excludedIds)||input.excludedIds.some(id=>!known.has(id)&&!prior.editCandidateIds.includes(id)))add("INVALID_SELECTION","excludedIds");
  if(duplicate(input.interests)||input.interests.some(id=>!catalog.categoryIds.includes(id)))add("INVALID_SELECTION","interests");
  if(duplicate(locks))add("LOCK_CONFLICT","locks");
  for(const l of input.locks){
    if(!eligible(l.destinationId)||(!selectionSet.has(l.destinationId)&&!prior.editCandidateIds.includes(l.destinationId))||excluded.has(l.destinationId)||
      (l.dayIndex===undefined&&l.startMinute===undefined&&l.sequenceNo===undefined)||
      (l.dayIndex!==undefined&&l.dayIndex>input.days)||
      (l.startMinute!==undefined&&(l.startMinute<input.dailyStartMinute||l.startMinute>=input.dailyEndMinute)))add("LOCK_CONFLICT","locks");
  }
  // Same-day exact start or sequence conflict is a hard contradiction, not an instruction to move a lock.
  for(let i=0;i<input.locks.length;i++)for(const b of input.locks.slice(i+1)){
    const a=input.locks[i];
    if(a.dayIndex!==undefined&&a.dayIndex===b.dayIndex&&((a.startMinute!==undefined&&a.startMinute===b.startMinute)||(a.sequenceNo!==undefined&&a.sequenceNo===b.sequenceNo)))add("LOCK_CONFLICT","locks");
  }
  return issues.length?{ok:false,issues}:{ok:true,input};
}
