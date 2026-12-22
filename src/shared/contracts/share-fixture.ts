import {z} from "zod";
import type {Revision,PublicShare} from "./generated";
const uuid=z.uuid(),iso=z.iso.datetime({offset:true});
export const shareCreateSchema=z.strictObject({revisionId:uuid,expiresAt:iso.nullable(),includeTimes:z.boolean()});
export const shareSummarySchema=z.strictObject({id:uuid,revisionId:uuid,status:z.enum(["active","revoked","expired"]),createdAt:iso,expiresAt:iso.nullable()});
export const shareCreatedSchema=z.strictObject({share:shareSummarySchema,url:z.url().nullable(),replayed:z.boolean()}).refine(v=>v.replayed===(v.url===null));
export const sharePageSchema=z.strictObject({items:z.array(shareSummarySchema).max(50),nextCursor:uuid.nullable()});
const safeText=(max:number)=>z.string().trim().min(1).max(max).refine(s=>!/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/u.test(s));
const item=z.strictObject({name:safeText(160),sequenceNo:z.number().int().min(1).max(20),startMinute:z.number().int().min(0).max(1439).nullable(),visitMinutes:z.number().int().min(1).max(1440).nullable()});
export const shareNotice="Itinerary fixture lokal; bukan jadwal nyata atau navigasi.";
export const publicShareSchema=z.strictObject({title:safeText(120),regionName:z.literal("Bali"),days:z.array(z.strictObject({dayIndex:z.number().int().min(1).max(7),items:z.array(item).max(20),flexible:z.boolean()})).min(1).max(7),isPartial:z.boolean(),notice:z.literal(shareNotice)}).refine(p=>p.days.reduce((n,d)=>n+d.items.length,0)<=20&&p.days.every((d,i)=>d.dayIndex===i+1&&d.flexible===(d.items.length===0)&&d.items.every((v,j)=>v.sequenceNo===j+1&&(v.startMinute===null)===(v.visitMinutes===null)&&(v.startMinute===null||v.startMinute+v.visitMinutes!<=1440))));
/** Preview from an owned immutable accepted revision; the server independently reprojects from normalized rows. */
export function previewShare(r:Revision,includeTimes:boolean):PublicShare|null{
  const p=r.proposal;
  if(p.dataMode!=="fixture"||p.routeValidation!=="fixture_only"||p.engineVersion!=="fixture-v0.1"||p.input.regionId!=="10000000-0000-4000-8000-000000000001"||p.timeZone!=="Asia/Makassar"||p.status!==r.status||r.status==="partial"&&!r.partialAcknowledged||p.warnings.some(w=>w.severity==="blocking"))return null;
  const names=new Map(p.candidates.map(c=>[c.destinationId,c.name]));
  const result=publicShareSchema.safeParse({title:r.titleSnapshot,regionName:"Bali",days:p.days.map(d=>({dayIndex:d.dayIndex,flexible:d.status==="flexible",items:d.items.map(i=>({name:names.get(i.destinationId),sequenceNo:i.sequenceNo,startMinute:includeTimes?i.startMinute:null,visitMinutes:includeTimes?i.visitMinutes:null}))})),isPartial:r.status==="partial",notice:shareNotice});
  return result.success?result.data:null;
}
