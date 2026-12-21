import { describe,expect,it } from "vitest";
import { changeMode,createDraft,isDraft } from "../../src/features/drafts/schema";
const region={id:"4109bd10-491f-5206-bfd4-2cedc440d7dd",name:"Bali"};
const id="29bb84d7-007f-54ae-913a-3c4c35ba3920";
const choice="21f3f1f7-4a48-558d-b751-74b6d1bb6bf9";
const now="2026-12-22T00:00:00.000Z";
describe("versioned local draft DTO",()=>{
  it("creates a new schema v3 with stable ID, no implicit method or selections",()=>{
    expect(createDraft(region,id,now)).toEqual({schemaVersion:3,localVersion:1,draftId:id,regionId:region.id,regionName:"Bali",mode:null,selectedIds:[],requiredIds:[],priorities:{},preferences:null,locks:[],updatedAt:now,dirty:true});
  });
  it("switches methods preserving all selection intent and identity",()=>{
    const draft={...createDraft(region,id,now),selectedIds:[choice],requiredIds:[choice]};
    const manual=changeMode(draft,"manual",now);
    const auto=changeMode(manual,"auto",now);
    expect(auto).toMatchObject({draftId:id,selectedIds:[choice],requiredIds:[choice],localVersion:3,mode:"auto"});
    expect(changeMode(auto,"auto",now)).toBe(auto);
    expect(draft.mode).toBeNull();
  });
  it("rejects duplicate, invalid and inconsistent IDs",()=>{
    const d=createDraft(region,id,now);
    expect(isDraft({...d,selectedIds:[choice,choice]})).toBe(false);
    expect(isDraft({...d,requiredIds:[choice]})).toBe(false);
    expect(isDraft({...d,draftId:"not-uuid"})).toBe(false);
  });
  it("fails closed on corrupt, unsupported version, future fields or raw provider data",()=>{
    const d=createDraft(region,id,now);
    for(const v of [null,{...d,schemaVersion:99},{...d,localVersion:0},{...d,updatedAt:"invalid"},{...d,rawProvider:{a:1}},{...d,preferences:{key:"value"}}])expect(isDraft(v)).toBe(false);
  });
  it("rejects invalid create inputs",()=>expect(()=>createDraft(region,"wrong",now)).toThrow("INVALID_DRAFT"));
});
