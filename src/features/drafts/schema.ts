export const DRAFT_SCHEMA_VERSION=1;
export type Mode="manual"|"auto";
export type LocalDraft={
  schemaVersion:1; localVersion:number; draftId:string; regionId:string; regionName:string;
  mode:Mode|null; selectedIds:string[]; requiredIds:string[];
  preferences:null; locks:[]; updatedAt:string; dirty:true;
};
const object=(v:unknown):v is Record<string,unknown>=>typeof v==="object"&&v!==null&&!Array.isArray(v);
export const isUuid=(v:unknown):v is string=>typeof v==="string"&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
const ids=(v:unknown):v is string[]=>Array.isArray(v)&&v.length<=20&&v.every(isUuid)&&new Set(v).size===v.length;
const subset=(a:string[],b:string[])=>a.every(id=>b.includes(id));
const date=(v:unknown):v is string=>typeof v==="string"&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString()===v;
const label=(v:unknown):v is string=>typeof v==="string"&&v.trim().length>0&&v.length<=120;
export function isDraft(v:unknown):v is LocalDraft {
  const keys=["schemaVersion","localVersion","draftId","regionId","regionName","mode","selectedIds","requiredIds","preferences","locks","updatedAt","dirty"];
  return object(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k))&&
    v.schemaVersion===DRAFT_SCHEMA_VERSION&&typeof v.localVersion==="number"&&Number.isSafeInteger(v.localVersion)&&v.localVersion>=1&&
    isUuid(v.draftId)&&isUuid(v.regionId)&&label(v.regionName)&&(v.mode===null||v.mode==="manual"||v.mode==="auto")&&
    ids(v.selectedIds)&&ids(v.requiredIds)&&subset(v.requiredIds,v.selectedIds)&&
    v.preferences===null&&Array.isArray(v.locks)&&v.locks.length===0&&date(v.updatedAt)&&v.dirty===true;
}
// Version zero means a new database, not a previously shipped DTO. Unknown or corrupt data must not be rewritten.
export function createDraft(region:{id:string;name:string},draftId:string,now:string):LocalDraft {
  const value:LocalDraft={schemaVersion:1,localVersion:1,draftId,regionId:region.id,regionName:region.name,mode:null,selectedIds:[],requiredIds:[],preferences:null,locks:[],updatedAt:now,dirty:true};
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
