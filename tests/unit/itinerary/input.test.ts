import {describe,it,expect} from "vitest";
import {fixture,destinationIds,fixtureIds} from "./fixture";
import {validateInput} from "../../../src/domain/itinerary/input";
import {normalizeContext} from "../../../src/domain/itinerary/normalize";
import type {PlanInput} from "../../../src/domain/itinerary/types";
const [T,U,K]=destinationIds;
const absent="99999999-0000-4000-8000-000000000001";
describe("WP-05.01 semantic input and normalization",()=>{
  it("reads actual fixture JSON and normalizes 3 explicit candidates, same venue but distinct IDs",()=>{
    const {input,catalog,caseSpecs,baseline}=fixture();
    expect(caseSpecs).toHaveLength(30);expect(baseline.api.ready.result.routeValidation).toBe("fixture_only");
    const validated=normalizeContext(input,catalog,"test");expect(validated.ok).toBe(true);
    if(!validated.ok)throw Error("fixture rejected");
    const c=validated.context;
    expect(c.explicit.map(x=>x.destinationId)).toEqual([T,U,K]);
    expect(c.explicit.map(x=>x.venue?.id)).toEqual([fixtureIds.TANAH,fixtureIds.ULU,fixtureIds.ULU]);
    expect(c.explicit.every(x=>x.required&&x.blockingReasons.length===0)).toBe(true);
    expect(c.start).toEqual({kind:"venue",id:fixtureIds.START});
    expect(c.reasons).toContain("FIXTURE_ONLY");
    expect(c.explicit.map(x=>x.visitMinutes)).toEqual([120,90,60]);
    expect(input).toEqual(baseline.api.request.input);
  });
  it("ENG-03 required/excluded overlap and orphan required are rejected; no mutation",()=>{
    const {input,catalog}=fixture();
    const bad={...input,requiredIds:[T],excludedIds:[T]},before=structuredClone(bad);
    expect(validateInput(bad,catalog,"test")).toMatchObject({ok:false,issues:expect.arrayContaining([{code:"INVALID_SELECTION",field:"requiredIds"}])});
    expect(bad).toEqual(before);
    expect(validateInput({...input,requiredIds:[absent]},catalog,"test")).toMatchObject({ok:false});
  });
  it("ENG-04 duplicate selection and case variant UUID rejected",()=>{
    const {input,catalog}=fixture();
    expect(validateInput({...input,selections:[...input.selections,input.selections[0]]},catalog,"test")).toMatchObject({ok:false,issues:expect.arrayContaining([{code:"INVALID_SELECTION",field:"selections"}])});
    const alpha="abcdefab-0000-4000-8000-000000000001";
    const revised={...catalog,destinations:[...catalog.destinations,{...catalog.destinations[0],destinationId:alpha}]};
    const choice={destinationId:alpha,required:false,priority:1};
    expect(validateInput({...input,selections:[choice,{...choice,destinationId:alpha.toUpperCase()}],requiredIds:[]},revised,"test")).toMatchObject({ok:false,issues:expect.arrayContaining([{code:"INVALID_SELECTION",field:"selections"}])});
  });
  it("API-07 invalid lock target, missing dimensions, duplicate, bounds and contradiction rejected",()=>{
    const {input,catalog}=fixture();
    for(const locks of [[{destinationId:absent,dayIndex:1}],[{destinationId:T}],[{destinationId:T,dayIndex:4}],
      [{destinationId:T,startMinute:1200}],[{destinationId:T,dayIndex:1},{destinationId:T,sequenceNo:1}],
      [{destinationId:T,dayIndex:1,sequenceNo:1},{destinationId:U,dayIndex:1,sequenceNo:1}],
      [{destinationId:T,dayIndex:1,startMinute:960},{destinationId:U,dayIndex:1,startMinute:960}]])
      expect(validateInput({...input,locks},catalog,"test")).toMatchObject({ok:false});
    expect(validateInput({...input,locks:[{destinationId:T,dayIndex:1,startMinute:960,sequenceNo:1}]},catalog,"test")).toMatchObject({ok:true});
    expect(validateInput({...input,selections:input.selections.slice(1),excludedIds:[T],locks:[{destinationId:T,dayIndex:1}]},catalog,"test")).toMatchObject({ok:false});
  });
  it("manual empty invalid; auto empty valid, manual never automatically adds candidates",()=>{
    const {input,catalog}=fixture();
    expect(validateInput({...input,selections:[]},catalog,"test")).toMatchObject({ok:false});
    expect(normalizeContext({...input,mode:"auto",selections:[]},catalog,"test")).toMatchObject({ok:true,context:{explicit:[]}});
    expect(normalizeContext({...input,selections:[input.selections[0]]},catalog,"test")).toMatchObject({ok:true,context:{explicit:[{destinationId:T}]}});
  });
  it("rejects invalid day/window/tz injection, missing fields, bounds, wrong region and category",()=>{
    const {input,catalog}=fixture();
    for(const patch of [{days:0},{days:8},{days:1.1},{dailyEndMinute:540},{dailyEndMinute:1441},{transport:"motorcycle"},{startDate:"2026-02-29"},{schemaVersion:2},{timeZone:"Asia/Jakarta"},{regionId:absent},{interests:[absent]}, {selections:[{...input.selections[0],priority:21}]}])
      expect(validateInput({...input,...patch},catalog,"test")).toMatchObject({ok:false});
    expect(validateInput(input,{...catalog,region:{...catalog.region,published:false}},"test")).toMatchObject({ok:false});
    const {days:_days,...missing}=input;void _days;
    expect(validateInput(missing,catalog,"test")).toMatchObject({ok:false});
  });
  it("API-07 invalid duration remains unknown, never makes up defaults; prior archived/rights-blocked safe label only",()=>{
    const {input,catalog}=fixture();
    const updated={...catalog,destinations:catalog.destinations.map(d=>d.destinationId===T?{...d,visitMinutes:0}:d)};
    expect(normalizeContext(input,updated,"test")).toMatchObject({ok:true,context:{explicit:expect.arrayContaining([expect.objectContaining({destinationId:T,visitMinutes:null,blockingReasons:["DURATION_UNKNOWN"]})])}});
    const withdrawn={...catalog,destinations:catalog.destinations.map(d=>d.destinationId===T?{...d,disposition:"rights_blocked" as const}:d)};
    expect(validateInput(input,withdrawn,"test")).toMatchObject({ok:false});
    const result=normalizeContext(input,withdrawn,"test",{previousSelectionIds:[T],editCandidateIds:[]});
    expect(result).toMatchObject({ok:true,context:{explicit:expect.arrayContaining([expect.objectContaining({destinationId:T,name:"Destinasi tidak tersedia",venue:null,windows:[],visitMinutes:null,blockingReasons:["DATA_RIGHTS_BLOCKED"]})])}});
  });
  it("ENG-12 unresolved origin never inferred from label, provider reference or coordinate",()=>{
    const {input,catalog}=fixture();
    for(const startPoint of [null,{kind:"area",label:"Kuta — fixture"},{kind:"venue",venueId:absent,label:"Kuta — fixture"},{kind:"provider_place",placeId:"fixture-unknown",label:"Kuta"},{kind:"user_coordinates",latitude:0,longitude:0,label:"Kuta"}] satisfies PlanInput["startPoint"][])
      expect(normalizeContext({...input,startPoint},catalog,"test")).toMatchObject({ok:true,context:{start:null,reasons:expect.arrayContaining(["ORIGIN_UNRESOLVED"])}});
  });
  it("verified prior lock can retain base target; unverified target cannot join explicit pool",()=>{
    const {input,catalog}=fixture();
    const edit={...input,selections:[input.selections[0]],locks:[{destinationId:K,sequenceNo:2}]};
    expect(normalizeContext(edit,catalog,"test")).toMatchObject({ok:false});
    expect(normalizeContext(edit,catalog,"test",{previousSelectionIds:[],editCandidateIds:[K]})).toMatchObject({ok:true,context:{explicit:[{destinationId:T},{destinationId:K,lock:{sequenceNo:2}}]}});
  });
  it("fixture data cannot enter production context",()=>{
    const {input,catalog}=fixture();
    expect(normalizeContext(input,catalog,"production")).toMatchObject({ok:false,issues:[{code:"DATA_RIGHTS_BLOCKED",field:"dataMode"}]});
  });
});
