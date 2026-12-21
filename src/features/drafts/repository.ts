import {preferencesSchema,type Preferences,planInput} from "../../shared/contracts/setup";
import { changeMode, createDraft, isDraft, migrateDraft, isUuid, type LocalDraft, type Mode } from "./schema";
import {editSelection,SelectionError,type SelectionAction} from "./selection";
const DB="travel-planner-local";
const STORE="drafts";
const VERSION=1;
export class DraftError extends Error {
  constructor(readonly code:"STORAGE_UNAVAILABLE"|"CORRUPT"|"CONFLICT"|"MISSING"|"LIMIT"|"INVALID_SELECTION"|"WRONG_REGION"|"INVALID_SETUP"){super(code);}
}
function open():Promise<IDBDatabase>{
  return new Promise((resolve,reject)=>{
    try{
      const request=indexedDB.open(DB,VERSION);
      let rejected=false;
      request.onupgradeneeded=()=>{
        const db=request.result;
        const store=db.createObjectStore(STORE,{keyPath:"draftId"});
        store.createIndex("regionId","regionId",{unique:true});
      };
      request.onblocked=()=>{rejected=true;reject(new DraftError("STORAGE_UNAVAILABLE"));};
      request.onerror=()=>reject(new DraftError("STORAGE_UNAVAILABLE"));
      request.onsuccess=()=>{
        const db=request.result;
        if(rejected){db.close();return;}
        db.onversionchange=()=>db.close();
        resolve(db);
      };
    }catch{reject(new DraftError("STORAGE_UNAVAILABLE"));}
  });
}
async function transaction<T>(mode:IDBTransactionMode,work:(store:IDBObjectStore,done:(value:T)=>void,fail:(error:DraftError)=>void)=>void):Promise<T>{
  const db=await open();
  try{return await new Promise<T>((resolve,reject)=>{
    const tx=db.transaction(STORE,mode);
    let result:T;let error:DraftError|undefined;
    tx.oncomplete=()=>resolve(result);
    tx.onabort=()=>reject(error??new DraftError("STORAGE_UNAVAILABLE"));
    const fail=(reason:DraftError)=>{error=reason;tx.abort();};
    try{work(tx.objectStore(STORE),value=>{result=value;},fail);}
    catch{fail(new DraftError("STORAGE_UNAVAILABLE"));}
  });}finally{db.close();}
}
export function startDraft(region:{id:string;name:string}):Promise<LocalDraft>{
  return transaction("readwrite",(store,done,fail)=>{
    const req=store.index("regionId").get(region.id);
    req.onsuccess=()=>{
      const existing:unknown=req.result;
      if(existing!==undefined){const value=migrateDraft(existing);if(!value){fail(new DraftError("CORRUPT"));return;}if(value!==existing)store.put(value);done(value);return;}
      try{
        const value=createDraft(region,crypto.randomUUID(),new Date().toISOString());
        store.add(value);done(value);
      }catch{fail(new DraftError("STORAGE_UNAVAILABLE"));}
    };
  });
}
export function readDraft(id:string):Promise<LocalDraft|null>{
  if(!isUuid(id))return Promise.resolve(null);
  return transaction("readwrite",(store,done,fail)=>{
    const req=store.get(id);
    req.onsuccess=()=>{const value:unknown=req.result;if(value===undefined)done(null);else {const migrated=migrateDraft(value);if(!migrated)fail(new DraftError("CORRUPT"));else {if(migrated!==value)store.put(migrated);done(migrated);}}};
  });
}
export function listDrafts():Promise<{drafts:LocalDraft[];unreadable:number}>{
  return transaction("readwrite",(store,done)=>{
    const req=store.getAll();
    req.onsuccess=()=>{
      const records:unknown[]=req.result;
      const drafts=records.flatMap(value=>{const migrated=migrateDraft(value);if(!migrated)return [];if(migrated!==value)store.put(migrated);return [migrated];}).sort((a,b)=>b.updatedAt.localeCompare(a.updatedAt));
      done({drafts,unreadable:records.length-drafts.length});
    };
  });
}
export function setDraftMode(id:string,expectedVersion:number,mode:Mode):Promise<LocalDraft>{
  return transaction("readwrite",(store,done,fail)=>{
    const req=store.get(id);
    req.onsuccess=()=>{
      const value:unknown=req.result;
      if(value===undefined){fail(new DraftError("MISSING"));return;}
      if(!isDraft(value)){fail(new DraftError("CORRUPT"));return;}
      if(value.localVersion!==expectedVersion){fail(new DraftError("CONFLICT"));return;}
      try{const next=changeMode(value,mode,new Date().toISOString());if(next!==value)store.put(next);done(next);}
      catch{fail(new DraftError("CORRUPT"));}
    };
  });
}
export function removeDraft(id:string,expectedVersion:number):Promise<void>{
  return transaction("readwrite",(store,done,fail)=>{
    const req=store.get(id);
    req.onsuccess=()=>{
      const value:unknown=req.result;
      if(!isDraft(value)||value.localVersion!==expectedVersion){fail(new DraftError("CONFLICT"));return;}
      store.delete(id);done(undefined);
    };
  });
}
// Explicit device-clear also removes unreadable records; never invoked automatically.
export function clearDrafts():Promise<void>{
  return transaction("readwrite",(store,done)=>{store.clear();done(undefined);});
}

export function readRegionDraft(regionId:string):Promise<LocalDraft|null>{
  return transaction("readwrite",(store,done,fail)=>{
    const req=store.index("regionId").get(regionId);
    req.onsuccess=()=>{const value:unknown=req.result;if(value===undefined){done(null);return;}const draft=migrateDraft(value);if(!draft){fail(new DraftError("CORRUPT"));return;}if(draft!==value)store.put(draft);done(draft);};
  });
}
export function setSelection(id:string,expectedVersion:number,regionId:string,action:SelectionAction):Promise<LocalDraft>{
  return transaction("readwrite",(store,done,fail)=>{
    const req=store.get(id);
    req.onsuccess=()=>{
      const value:unknown=req.result;
      if(value===undefined){fail(new DraftError("MISSING"));return;}
      if(!isDraft(value)){fail(new DraftError("CORRUPT"));return;}
      if(value.regionId!==regionId){fail(new DraftError("WRONG_REGION"));return;}
      if(value.localVersion!==expectedVersion){fail(new DraftError("CONFLICT"));return;}
      try{const next=editSelection(value,action,new Date().toISOString());if(next!==value)store.put(next);done(next);}
      catch(e){fail(new DraftError(e instanceof SelectionError?e.code:"CORRUPT"));}
    };
  });
}

export function savePreferences(id:string,expectedVersion:number,preferences:Preferences):Promise<LocalDraft>{
  return transaction("readwrite",(store,done,fail)=>{
    const req=store.get(id);
    req.onsuccess=()=>{
      const value:unknown=req.result;
      if(!isDraft(value)){fail(new DraftError(value===undefined?"MISSING":"CORRUPT"));return;}
      if(value.localVersion!==expectedVersion){fail(new DraftError("CONFLICT"));return;}
      const parsed=preferencesSchema.safeParse(preferences);
      if(!parsed.success||!planInput({...value,preferences:parsed.data})){fail(new DraftError("INVALID_SETUP"));return;}
      if(JSON.stringify(value.preferences)===JSON.stringify(parsed.data)){done(value);return;}
      const next:LocalDraft={...value,preferences:parsed.data,localVersion:value.localVersion+1,updatedAt:new Date().toISOString()};
      if(!isDraft(next)){fail(new DraftError("CORRUPT"));return;}
      store.put(next);done(next);
    };
  });
}
