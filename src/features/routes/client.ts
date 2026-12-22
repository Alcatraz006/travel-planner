import {z} from "zod";
import type {Proposal,RoutePreview} from "../../shared/contracts/generated";
import {isSession} from "../../shared/contracts/guards";
const index=z.number().int().min(0).max(21);
// Fixture-only runtime boundary: reject live/foreign metadata and every navigation URL.
const schema=z.strictObject({
  dayIndex:z.number().int().min(1).max(7),
  status:z.enum(["fixture_only","partial","unavailable","not_needed"]),
  stops:z.array(z.strictObject({sequenceNo:index,kind:z.enum(["start","visit","end"]),destinationId:z.uuid().nullable(),label:z.string().min(1).max(160),navigationUrl:z.null()})).max(22),
  legs:z.array(z.strictObject({fromSequence:index,toSequence:index,status:z.enum(["fixture_only","unknown"]),durationSeconds:z.number().int().min(0).max(172800).nullable(),distanceMeters:z.null(),encodedPolyline:z.null(),estimatedAt:z.null()})).max(21),
  warnings:z.array(z.strictObject({code:z.string().min(1).max(64),severity:z.enum(["info","warning","blocking"]),affectedIds:z.array(z.uuid()).max(20),message:z.string().min(1).max(300),suggestedAction:z.string().max(64).nullable()})).max(100),
  dayNavigationUrl:z.null(),attribution:z.null(),
}) satisfies z.ZodType<RoutePreview>;
export function parseFixturePreview(raw:unknown,p:Proposal,dayIndex:number):RoutePreview{
  const r=schema.parse(raw),day=p.days.find(d=>d.dayIndex===dayIndex);
  const fail=()=>{throw Error("INVALID_PREVIEW");};
  if(p.dataMode!=="fixture"||p.routeValidation!=="fixture_only"||!day||r.dayIndex!==dayIndex||!r.warnings.some(w=>w.code==="FIXTURE_ONLY"))return fail();
  if(!day.items.length){if(r.status!=="not_needed"||r.stops.length||r.legs.length)return fail();return r;}
  const names=new Map(p.candidates.map(c=>[c.destinationId,c.name]));
  const expected=[{kind:"start",destinationId:null,label:p.input.startPoint?.label??"Titik awal belum diketahui"},
    ...day.items.map(i=>({kind:"visit",destinationId:i.destinationId,label:names.get(i.destinationId)})),
    {kind:"end",destinationId:null,label:p.input.endPoint?.label??"Titik akhir belum diketahui"}];
  if(r.stops.length!==expected.length||r.legs.length!==expected.length-1||r.stops.some((s,i)=>s.sequenceNo!==i||s.kind!==expected[i].kind||s.destinationId!==expected[i].destinationId||s.label!==expected[i].label)||
    r.legs.some((l,i)=>l.fromSequence!==i||l.toSequence!==i+1||(l.status==="unknown")!==(l.durationSeconds===null)))return fail();
  const known=r.legs.filter(l=>l.status==="fixture_only").length;
  if(r.status!==(known===r.legs.length?"fixture_only":known?"partial":"unavailable"))return fail();
  return r;
}
export class PreviewError extends Error{constructor(readonly status:number){super("Route preview failed");}}
async function json(url:string,init:RequestInit,signal:AbortSignal){
  const response=await fetch(url,{...init,signal:AbortSignal.any([signal,AbortSignal.timeout(15000)]),credentials:"same-origin",cache:"no-store",redirect:"error"});
  if(!response.ok)throw new PreviewError(response.status);
  return response.json() as Promise<unknown>;
}
export async function loadPreview(generationId:string,p:Proposal,dayIndex:number,key:string,signal:AbortSignal){
  if(!z.uuid().safeParse(generationId).success||!p.days.some(d=>d.dayIndex===dayIndex)||!z.uuid().safeParse(key).success)throw Error("INVALID_TARGET");
  const session=await json("/api/v1/guest-sessions",{method:"POST"},signal);
  if(!isSession(session))throw Error("INVALID_SESSION");
  return parseFixturePreview(await json("/api/v1/routes/preview",{method:"POST",headers:{"Content-Type":"application/json","X-CSRF-Token":session.csrfToken,"Idempotency-Key":key},body:JSON.stringify({target:{kind:"proposal",generationId},dayIndex})},signal),p,dayIndex);
}
export function previewMessage(e:unknown){
  if(e instanceof PreviewError){
    if(e.status===429)return "Batas refresh tercapai. Tunggu sebelum mencoba lagi.";
    if(e.status===409)return "Permintaan sudah dipakai. Tekan refresh secara eksplisit untuk permintaan baru.";
    if([401,403,404,410].includes(e.status))return "Sesi atau itinerary tidak tersedia atau kedaluwarsa.";
  }
  return "Pratinjau rute tidak tersedia. Jadwal tetap dapat dilihat; waktu tempuh belum diketahui.";
}
