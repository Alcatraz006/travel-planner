import {generationSchema} from "../../shared/contracts/generation-fixture";
import {isSession} from "../../shared/contracts/guards";
import type {Generation,GenerationRequest,Proposal} from "../../shared/contracts/generated";

export type Scenario="bali"|"unresolved";
export type Tracking={key:string;id:string|null;scenario:Scenario};
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export function parseTracking(raw:string|null):Tracking|null{
  if(raw===null)return null;
  const value:unknown=JSON.parse(raw);
  if(typeof value!=="object"||!value||!("key" in value)||!("id" in value)||!("scenario" in value)||
    typeof value.key!=="string"||!uuid.test(value.key)||!(value.id===null||typeof value.id==="string"&&uuid.test(value.id))||
    (value.scenario!=="bali"&&value.scenario!=="unresolved")||Object.keys(value).length!==3)throw Error("INVALID_TRACKING");
  return {key:value.key,id:value.id,scenario:value.scenario};
}
export function requestFor(baseline:GenerationRequest,scenario:Scenario):GenerationRequest{
  return scenario==="bali"?baseline:{...baseline,input:{...baseline.input,startPoint:null}};
}
export class GenerationError extends Error {
  constructor(readonly status:number){super("Generation request failed");}
}
async function json(url:string,init:RequestInit,signal:AbortSignal){
  const response=await fetch(url,{...init,signal:AbortSignal.any([signal,AbortSignal.timeout(15000)]),credentials:"same-origin",cache:"no-store",redirect:"error"});
  if(!response.ok)throw new GenerationError(response.status);
  return await response.json() as unknown;
}
async function csrf(signal:AbortSignal){
  const session=await json("/api/v1/guest-sessions",{method:"POST"},signal);
  if(!isSession(session))throw Error("INVALID_SESSION");
  return session.csrfToken;
}
export function accountable(proposal:Proposal,request:GenerationRequest){
  const expected=request.input.selections.map(s=>s.destinationId);
  const candidates=proposal.candidates.map(c=>c.destinationId);
  const accounted=[...proposal.days.flatMap(d=>d.items.map(i=>i.destinationId)),...proposal.unplaced.map(u=>u.destinationId)];
  const exact=(ids:string[])=>ids.length===expected.length&&new Set(ids).size===ids.length&&expected.every(id=>ids.includes(id));
  return proposal.dataMode==="fixture"&&proposal.routeValidation==="fixture_only"&&
    JSON.stringify(proposal.input)===JSON.stringify(request.input)&&proposal.input.mode==="manual"&&
    proposal.candidates.every(c=>c.origin==="explicit")&&exact(candidates)&&exact(accounted)&&
    proposal.days.length===request.input.days&&proposal.days.every((d,i)=>d.dayIndex===i+1&&d.startMinute===request.input.dailyStartMinute&&
      d.endMinute===request.input.dailyEndMinute&&(d.status==="flexible")===(d.items.length===0)&&d.items.every((item,n)=>
        item.sequenceNo===n+1&&item.startMinute>=d.startMinute&&item.startMinute+item.visitMinutes<=d.endMinute&&
        (n===0||item.startMinute>=d.items[n-1].startMinute+d.items[n-1].visitMinutes)))&&
    (proposal.status!=="ready"||proposal.unplaced.length===0);
}
function parseJob(raw:unknown,tracking:Tracking,request:GenerationRequest):Generation{
  const g=generationSchema.parse(raw);
  if((tracking.id&&g.id!==tracking.id)||g.result&&!accountable(g.result,request))throw Error("INVALID_RESULT");
  return g;
}
export async function submit(tracking:Tracking,request:GenerationRequest,signal:AbortSignal){
  const token=await csrf(signal);
  return parseJob(await json("/api/v1/generations",{method:"POST",headers:{"Content-Type":"application/json","X-CSRF-Token":token,"Idempotency-Key":tracking.key},body:JSON.stringify(request)},signal),tracking,request);
}
export async function poll(tracking:Tracking,request:GenerationRequest,signal:AbortSignal){
  if(!tracking.id)throw Error("UNKNOWN_JOB");
  return parseJob(await json("/api/v1/generations/"+tracking.id,{method:"GET"},signal),tracking,request);
}
export async function cancel(tracking:Tracking,request:GenerationRequest,signal:AbortSignal){
  if(!tracking.id)throw Error("UNKNOWN_JOB");
  const token=await csrf(signal);
  return parseJob(await json("/api/v1/generations/"+tracking.id+"/cancel",{method:"POST",headers:{"X-CSRF-Token":token}},signal),tracking,request);
}
export const pending=(g:Generation)=>g.status==="queued"||g.status==="running";
export function pollDelay(g:Generation){return Math.min(30_000,Math.max(1000,g.pollAfterMs??1500));}
export function generationMessage(e:unknown){
  if(e instanceof GenerationError){
    if(e.status===410)return "Hasil demo kedaluwarsa. Buat demo baru jika diinginkan.";
    if(e.status===401||e.status===403||e.status===404)return "Sesi atau hasil demo tidak tersedia. Draf tetap tersimpan.";
    if(e.status===429)return "Antrean demo penuh. Tunggu sebelum mencoba lagi.";
    if(e.status===503)return "Worker fixture lokal belum tersedia. Draf tetap tersimpan.";
    if(e.status===409)return "Permintaan demo bertentangan. Jangan membuat ulang secara otomatis.";
  }
  return "Koneksi atau respons demo tidak dapat diverifikasi. Coba lanjutkan permintaan yang sama.";
}
export const canStartAgain=(e:unknown)=>e instanceof GenerationError&&[401,404,410].includes(e.status);
