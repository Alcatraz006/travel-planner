import {preferencesSchema,type Preferences} from "../../shared/contracts/setup";
export const DRAFT_SCHEMA_VERSION=3;
export type Mode="manual"|"auto";
export type LocalDraft={
  schemaVersion:3; localVersion:number; draftId:string; regionId:string; regionName:string;
  mode:Mode|null; selectedIds:string[]; requiredIds:string[]; priorities:Record<string,number>;
  preferences:Preferences|null; locks:[]; updatedAt:string; dirty:true;
};
const object=(v:unknown):v is Record<string,unknown>=>typeof v==="object"&&v!==null&&!Array.isArray(v);
export const isUuid=(v:unknown):v is string=>typeof v==="string"&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
const ids=(v:unknown):v is string[]=>Array.isArray(v)&&v.length<=20&&v.every(isUuid)&&new Set(v).size===v.length;
const subset=(a:string[],b:string[])=>a.every(id=>b.includes(id));
const date=(v:unknown):v is string=>typeof v==="string"&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString()===v;
const label=(v:unknown):v is string=>typeof v==="string"&&v.trim().length>0&&v.length<=120;
const baseKeys=["schemaVersion","localVersion","draftId","regionId","regionName","mode","selectedIds","requiredIds","preferences","locks","updatedAt","dirty"];
type V1=Omit<LocalDraft,"schemaVersion"|"priorities"|"preferences">&{schemaVersion:1;preferences:null};
type V2=Omit<LocalDraft,"schemaVersion"|"preferences">&{schemaVersion:2;preferences:null};
function base(v:unknown,version:1|2|3,keys:string[]):v is V1|V2|LocalDraft{
  return object(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k))&&
    v.schemaVersion===version&&typeof v.localVersion==="number"&&Number.isSafeInteger(v.localVersion)&&v.localVersion>=1&&
    isUuid(v.draftId)&&isUuid(v.regionId)&&label(v.regionName)&&(v.mode===null||v.mode==="manual"||v.mode==="auto")&&
    ids(v.selectedIds)&&ids(v.requiredIds)&&subset(v.requiredIds,v.selectedIds)&&
    (v.preferences===null||(version===3&&preferencesSchema.safeParse(v.preferences).success))&&Array.isArray(v.locks)&&v.locks.length===0&&date(v.updatedAt)&&v.dirty===true;
}
function hasPriorities(v:V2|LocalDraft){
  if(!object(v.priorities))return false;
  return Object.entries(v.priorities).every(([k,n])=>v.selectedIds.includes(k)&&Number.isInteger(n)&&n>=1&&n<=20);
}
export function isDraft(v:unknown):v is LocalDraft{
  return base(v,3,[...baseKeys,"priorities"])&&v.schemaVersion===3&&hasPriorities(v);
}
export function migrateDraft(v:unknown):LocalDraft|null{
  if(isDraft(v))return v;
  let next:LocalDraft;
  if(base(v,1,baseKeys)&&v.schemaVersion===1)next={...v,schemaVersion:3,localVersion:v.localVersion+1,priorities:{}};
  else if(base(v,2,[...baseKeys,"priorities"])&&v.schemaVersion===2&&hasPriorities(v))next={...v,schemaVersion:3,localVersion:v.localVersion+1};
  else return null;
  return isDraft(next)?next:null;
}
// New drafts use DTO v3; the IndexedDB store layout is unchanged.
export function createDraft(region:{id:string;name:string},draftId:string,now:string):LocalDraft {
  const value:LocalDraft={schemaVersion:3,localVersion:1,draftId,regionId:region.id,regionName:region.name,mode:null,selectedIds:[],requiredIds:[],priorities:{},preferences:null,locks:[],updatedAt:now,dirty:true};
  if(!isDraft(value))throw new Error("INVALID_DRAFT");
  return value;
}
export function changeMode(draft:LocalDraft,mode:Mode,now:string):LocalDraft {
  if(!isDraft(draft)||!["manual","auto"].includes(mode))throw new Error("INVALID_DRAFT");
  if(draft.mode===mode)return draft;
  const next:LocalDraft={...draft,mode,localVersion:draft.localVersion+1,updatedAt:now};
  if(!isDraft(next))throw new Error("INVALID_DRAFT");
  return next;
}
