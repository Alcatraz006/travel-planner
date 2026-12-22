import {shareCreatedSchema,sharePageSchema} from "../../shared/contracts/share-fixture";
import type {ShareCreate} from "../../shared/contracts/generated";
import {z} from "zod";
import {tripSchema,tripPageSchema,revisionPageSchema,revisionSchema} from "../../shared/contracts/trip-fixture";
import {generationSchema} from "../../shared/contracts/generation-fixture";
import {accountable} from "../generation/client";
import type {GenerationRequest,TripCreate,TripPatch,RevisionAccept} from "../../shared/contracts/generated";
export class TripError extends Error{constructor(readonly status:number){super(status===401?"Masuk akun fixture terlebih dahulu.":status===409?"Versi atau permintaan bertentangan. Muat ulang dan tinjau kembali.":status===410?"Proposal telah kedaluwarsa.":status===422?"Proposal tidak dapat diterima. Periksa konflik dan peringatan.":status===403||status===404?"Perjalanan atau sesi tidak tersedia.":"Penyimpanan fixture sementara tidak tersedia.");}}
const root="/api/v1/trips";
async function json(url:string,method="GET",body?:unknown,key?:string,csrf?:string){
  const headers:Record<string,string>={"X-Mock-Account":"1"};
  if(body!==undefined)headers["Content-Type"]="application/json";
  if(key)headers["Idempotency-Key"]=key;if(csrf)headers["X-CSRF-Token"]=csrf;
  const res=await fetch(url,{method,headers,body:body===undefined?undefined:JSON.stringify(body),credentials:"same-origin",cache:"no-store",redirect:"error",signal:AbortSignal.timeout(15000)});
  if(!res.ok)throw new TripError(res.status);
  return res.status===204?null:await res.json() as unknown;
}
const accountSchema=z.strictObject({account:z.enum(["a","b"])});
export const getAccount=async()=>accountSchema.parse(await json("/api/v1/mock-account"));
export const login=async(account:"a"|"b",code:string)=>accountSchema.parse(await json("/api/v1/mock-account","POST",{account,code}));
export const logout=()=>json("/api/v1/mock-account","DELETE");
export const listTrips=async(cursor?:string)=>tripPageSchema.parse(await json(root+(cursor?"?cursor="+encodeURIComponent(cursor):"")));
export const getTrip=async(id:string)=>tripSchema.parse(await json(root+"/"+id));
export const importTrip=async(b:TripCreate,key:string,csrf?:string)=>tripSchema.parse(await json(root,"POST",b,key,csrf));
export const patchTrip=async(id:string,b:TripPatch,key:string)=>tripSchema.parse(await json(root+"/"+id,"PATCH",b,key));
export const deleteTrip=(id:string,key:string)=>json(root+"/"+id,"DELETE",undefined,key);
export const listRevisions=async(id:string,cursor?:string)=>revisionPageSchema.parse(await json(root+"/"+id+"/revisions"+(cursor?"?cursor="+encodeURIComponent(cursor):"")));
export const getRevision=async(id:string,revision:string)=>revisionSchema.parse(await json(root+"/"+id+"/revisions/"+revision));
export const acceptRevision=async(id:string,b:RevisionAccept,key:string)=>revisionSchema.parse(await json(root+"/"+id+"/revisions","POST",b,key));
function verifyJob(raw:unknown,q:GenerationRequest,id?:string){
  const g=generationSchema.parse(raw);
  if(id&&id!==g.id||!g.cloudContext||!q.cloudContext||g.cloudContext.tripId!==q.cloudContext.tripId||g.cloudContext.expectedRowVersion!==q.cloudContext.expectedRowVersion||g.cloudContext.baseRevisionId!==q.cloudContext.baseRevisionId||g.result&&!accountable(g.result,q))throw Error("Respons generasi fixture tidak valid.");
  return g;
}
export const generateCloud=async(q:GenerationRequest,key:string)=>verifyJob(await json("/api/v1/generations","POST",q,key),q);
export const pollCloud=async(id:string,q:GenerationRequest)=>verifyJob(await json("/api/v1/generations/"+id),q,id);
export const cancelCloud=async(id:string,q:GenerationRequest)=>verifyJob(await json("/api/v1/generations/"+id+"/cancel","POST"),q,id);
export async function guestProof(){
  // Bootstrap may rotate an expired cookie; import will still fail if it no longer owns the proposal.
  const raw=await fetch("/api/v1/guest-sessions",{method:"POST",credentials:"same-origin",cache:"no-store",signal:AbortSignal.timeout(15000)});
  if(!raw.ok)throw new TripError(raw.status);
  return z.strictObject({scope:z.literal("guest"),expiresAt:z.iso.datetime({offset:true}),csrfToken:z.string().min(1)}).parse(await raw.json()).csrfToken;
}
export async function getEraseStatus(){
  try{return z.strictObject({state:z.enum(["pending","done"])}).parse(await json("/api/v1/mock-account/erase-status")).state;}
  catch(e){if(e instanceof TripError&&(e.status===401||e.status===404))return null;throw e;}
}
export const reauthAccount=(code:string)=>json("/api/v1/mock-account/reauth","POST",{code});
export const eraseAccount=()=>json("/api/v1/account","DELETE",{confirm:true});

export const listShares=async(id:string,cursor?:string)=>sharePageSchema.parse(await json(root+"/"+id+"/shares"+(cursor?"?cursor="+encodeURIComponent(cursor):"")));
export const createShare=async(id:string,b:ShareCreate,key:string)=>shareCreatedSchema.parse(await json(root+"/"+id+"/shares","POST",b,key));
export const revokeShare=(id:string,shareId:string,key:string)=>json(root+"/"+id+"/shares/"+shareId,"DELETE",undefined,key);
