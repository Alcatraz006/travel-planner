import {describe,expect,it} from "vitest";
import {createDraft,isDraft,migrateDraft,changeMode} from "../../src/features/drafts/schema";
import {editSelection,selectionReady} from "../../src/features/drafts/selection";
const uuid=(n:number)=>"00000000-0000-4000-8000-"+String(n).padStart(12,"0");
const now="2026-12-22T00:00:00.000Z";
const draft=()=>createDraft({id:uuid(1),name:"Bali"},uuid(2),now);
describe("selection and migration",()=>{
  it("migrates v1 preserving UUID, selected/required and mode, initializes priorities and increments version",()=>{
    const {priorities:_unused,...base}=draft();void _unused;
    const old={...base,schemaVersion:1,selectedIds:[uuid(3)],requiredIds:[uuid(3)],mode:"manual"};
    expect(migrateDraft(old)).toMatchObject({schemaVersion:2,draftId:old.draftId,localVersion:2,selectedIds:[uuid(3)],requiredIds:[uuid(3)],priorities:{},mode:"manual"});
    expect(migrateDraft({...old,schemaVersion:99})).toBeNull();
    expect(migrateDraft({...old,rawPayload:{}})).toBeNull();
  });
  it("adds/removes idempotently without duplicate or unnecessary version increment",()=>{
    const initial=draft(),added=editSelection(initial,{type:"add",id:uuid(3)},now);
    expect(added.selectedIds).toEqual([uuid(3)]);expect(added.localVersion).toBe(2);
    expect(editSelection(added,{type:"add",id:uuid(3)},now)).toBe(added);
    expect(editSelection(added,{type:"remove",id:uuid(4)},now)).toBe(added);
    expect(initial.selectedIds).toEqual([]);
  });
  it("enforces cap of 20 and allows removal at cap",()=>{
    let d=draft();for(let n=3;n<23;n++)d=editSelection(d,{type:"add",id:uuid(n)},now);
    expect(d.selectedIds).toHaveLength(20);
    expect(editSelection(d,{type:"add",id:uuid(3)},now)).toBe(d);
    expect(()=>editSelection(d,{type:"add",id:uuid(23)},now)).toThrow("LIMIT");
    expect(editSelection(d,{type:"remove",id:uuid(3)},now).selectedIds).toHaveLength(19);
  });
  it("retains priority and required across modes, removes metadata on removal",()=>{
    let d=editSelection(draft(),{type:"add",id:uuid(3)},now);
    d=editSelection(d,{type:"required",id:uuid(3),value:true},now);
    d=editSelection(d,{type:"priority",id:uuid(3),value:1},now);
    expect(changeMode(d,"auto",now)).toMatchObject({requiredIds:[uuid(3)],priorities:{[uuid(3)]:1}});
    expect(editSelection(d,{type:"remove",id:uuid(3)},now)).toMatchObject({selectedIds:[],requiredIds:[],priorities:{}});
  });
  it("rejects orphan metadata and invalid priority values",()=>{
    const d=editSelection(draft(),{type:"add",id:uuid(3)},now);
    expect(()=>editSelection(d,{type:"priority",id:uuid(3),value:21},now)).toThrow("INVALID_SELECTION");
    expect(()=>editSelection(d,{type:"required",id:uuid(4),value:true},now)).toThrow("INVALID_SELECTION");
    expect(isDraft({...d,priorities:{[uuid(4)]:1}})).toBe(false);
  });
  it("manual requires one, auto may be empty, unchosen mode cannot advance",()=>{
    const d=draft();expect(selectionReady(d)).toBe(false);
    expect(selectionReady(changeMode(d,"manual",now))).toBe(false);
    expect(selectionReady(changeMode(d,"auto",now))).toBe(true);
    expect(selectionReady(changeMode(editSelection(d,{type:"add",id:uuid(3)},now),"manual",now))).toBe(true);
  });
});
