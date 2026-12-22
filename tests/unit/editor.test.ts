import {describe,it,expect} from "vitest";
import {fixture} from "../../src/server/jobs/fixture";
import {solveFixture,solveFixtureEdit} from "../../src/server/jobs/solver";
import {solveChild} from "../../src/worker/child";
import {initialDraft,makeEditRequest,canAcceptEdit} from "../../src/features/editor/model";
import {requestFor,accountable} from "../../src/features/generation/client";
import type {GenerationRequest,Proposal} from "../../src/shared/contracts/generated";
const f=fixture(),baseId="50000000-0000-4000-8000-000000000001",original:GenerationRequest={intent:"generate",input:f.input,cloudContext:null,edit:null},base=solveFixture(original).result!;
const catalog=f.catalog.destinations.map(d=>({destinationId:d.destinationId,name:d.name,kind:d.kind,visitMinutes:d.visitMinutes!}));
const create=(p:Proposal,draft=initialDraft(p))=>makeEditRequest(baseId,p,draft,catalog);
describe("WP-08.01 scoped fixture edit",()=>{
  it("replays exact before/after with no base mutation and no fabricated new candidate",()=>{
    const before=structuredClone(base),q=create(base),r=solveFixtureEdit(q,base);
    expect(r.error).toBeNull();expect(r.result?.days).toEqual(base.days);expect(base).toEqual(before);expect(accountable(r.result!,q)).toBe(true);
    expect(canAcceptEdit(r.result!,q,false)).toBe(true);
  });
  it("preserves exact edited duration, explicitly locks and rejects impossible time",()=>{
    const d=initialDraft(base),row=d.rows.find(r=>catalog.find(c=>c.destinationId===r.destinationId)?.kind==="attraction")!;
    row.visitMinutes=15;row.locked=true;
    const q=create(base,d),r=solveFixtureEdit(q,base);expect(r.error).toBeNull();
    const item=r.result!.days.flatMap(day=>day.items).find(i=>i.destinationId===row.destinationId)!;
    expect(item).toMatchObject({visitMinutes:15,startMinute:row.startMinute,locked:true});expect(r.result!.input.locks).toHaveLength(1);expect(accountable(r.result!,q)).toBe(true);
    const bad={...q,edit:{...q.edit!,desiredItems:q.edit!.desiredItems.map(i=>i.destinationId===row.destinationId?{...i,startMinute:i.startMinute+10}:i)}};
    expect(solveFixtureEdit(bad,base).error).toBe("CONFLICT_REQUIRES_REVIEW");
  });
  it("removes a required candidate explicitly, adds back only a fixture choice, and preserves remaining candidates",()=>{
    const target=base.candidates.find(c=>c.required)??base.candidates[0],d=initialDraft(base);d.rows=d.rows.filter(r=>r.destinationId!==target.destinationId);d.allowReschedule=true;
    const q=create(base,d),r=solveFixtureEdit(q,base);expect(r.error).toBeNull();expect(r.result!.candidates.map(c=>c.destinationId)).not.toContain(target.destinationId);expect(q.edit?.removeIds).toEqual([target.destinationId]);expect(q.input.excludedIds).toContain(target.destinationId);
    const next=initialDraft(r.result!);next.rows.push({destinationId:target.destinationId,dayIndex:1,startMinute:base.input.dailyStartMinute,visitMinutes:target.visitMinutes!,locked:false});next.allowReschedule=true;
    const again=create(r.result!,next),added=solveFixtureEdit(again,r.result!);expect(added.error).toBeNull();expect(added.result!.candidates).toHaveLength(3);
    expect(solveFixtureEdit({...q,edit:{...q.edit!,removeIds:[]}},base).error).toBe("VALIDATION_FAILED");
  });
  it("auto edits retain reviewed candidates without reranking; empty auto pool allows explicit add",()=>{
    for(const scenario of ["auto-interest","auto-no-match"] as const){
      const auto=solveFixture(requestFor(original,scenario)).result!,d=initialDraft(auto);
      if(!d.rows.length){d.rows.push({destinationId:catalog[0].destinationId,dayIndex:1,startMinute:auto.input.dailyStartMinute,visitMinutes:catalog[0].visitMinutes,locked:false});d.allowReschedule=true;}
      const q=create(auto,d),r=solveFixtureEdit(q,auto);expect(r.error).toBeNull();expect(r.result!.input.mode).toBe("manual");expect(r.result!.candidates.map(c=>c.destinationId)).toEqual(d.rows.map(c=>c.destinationId));
    }
  });
  it("rejects cloud, forged base, altered settings, event duration, inconsistent requirement and no base",()=>{
    const q=create(base);expect(solveFixtureEdit(q,null).error).toBe("VALIDATION_FAILED");expect(solveFixtureEdit({...q,input:{...q.input,pace:"packed"}},base).error).toBe("VALIDATION_FAILED");
    const event=catalog.find(c=>c.kind==="event")!;
    const fake={...q,edit:{...q.edit!,desiredItems:q.edit!.desiredItems.map(i=>i.destinationId===event.destinationId?{...i,visitMinutes:i.visitMinutes+5}:i)}};
    expect(solveFixtureEdit(fake,base).error).toBe("VALIDATION_FAILED");
    expect(solveFixtureEdit({...q,cloudContext:{tripId:baseId,baseRevisionId:null,expectedRowVersion:1}},base).error).toBe("VALIDATION_FAILED");
    expect(solveFixtureEdit({...q,input:{...q.input,requiredIds:[],selections:q.input.selections.map(s=>({...s,required:false}))}},base).error).toBe("VALIDATION_FAILED");
  });
  it("blocks conflict/partial without acknowledgement and stale or reordered exact result",()=>{
    const q=create(base),r=solveFixtureEdit(q,base).result!;
    expect(canAcceptEdit({...r,status:"partial"},q,false)).toBe(false);
    expect(canAcceptEdit({...r,status:"partial"},q,true)).toBe(true);
    expect(canAcceptEdit({...r,warnings:[{code:"LOCK_CONFLICT",severity:"blocking",affectedIds:[],message:"Conflict",suggestedAction:null}]},q,true)).toBe(false);
    const tampered=structuredClone(r);tampered.days.find(d=>d.items.length)!.items[0].startMinute++;
    expect(canAcceptEdit(tampered,q,true)).toBe(false);
  });
  it("separate solver child reads the trusted base envelope",async()=>{
    const r=await solveChild(create(base),new AbortController().signal,base);expect(r.error).toBeNull();expect(r.result?.days).toEqual(base.days);
  },20000);
});
