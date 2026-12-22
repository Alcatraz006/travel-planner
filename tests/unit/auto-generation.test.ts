import {describe,it,expect} from "vitest";
import {fixture} from "../../src/server/jobs/fixture";
import {solveFixture} from "../../src/server/jobs/solver";
import {accountable,requestFor,parseTracking} from "../../src/features/generation/client";
import {solveAutoPool,solveManual} from "../../src/domain/itinerary/scheduler";
import {recommend} from "../../src/domain/recommendation/rank";
import {createTravelGraph} from "../../src/domain/itinerary/graph";
import {PACE_CONFIG} from "../../src/domain/itinerary/types";
import {objective} from "../../src/domain/itinerary/objective";
import type {GenerationRequest} from "../../src/shared/contracts/generated";
const f=fixture(),req:GenerationRequest={intent:"generate",input:f.input,cloudContext:null,edit:null};
describe("WP-06.02 auto fixture integration",()=>{
  it("API-06 no initial selections: actual shared solver, stable known catalog and reasons",()=>{
    const q=requestFor(req,"auto-interest"),out=solveFixture(q),p=out.result!;
    expect(out.error).toBeNull();expect(p.input.selections).toEqual([]);expect(p.candidates).toHaveLength(3);
    expect(p.candidates.every(c=>c.origin==="recommended"&&c.reasonCodes.includes("INTEREST_MATCH"))).toBe(true);
    expect(p.days.flatMap(d=>d.items)).toHaveLength(3);expect(accountable(p,q)).toBe(true);
    expect(solveFixture(q)).toEqual(out);expect(solveFixture(req).result?.candidates.every(c=>c.origin==="explicit")).toBe(true);
  });
  it("required precedence, optional removal and immutable original",()=>{
    const q=requestFor(req,"auto-required"),before=solveFixture(q).result!;
    expect(before.candidates.filter(c=>c.required&&c.origin==="explicit")).toHaveLength(1);
    const remove=before.candidates.find(c=>c.origin==="recommended")!.destinationId;
    const next=requestFor(req,"auto-required",[remove]),after=solveFixture(next).result!;
    expect(accountable(after,next)).toBe(true);expect(after.candidates).toHaveLength(2);
    expect(after.candidates.some(c=>c.destinationId===remove)).toBe(false);
    expect(before.candidates).toHaveLength(3);
    expect(()=>requestFor(req,"auto-required",[q.input.selections[0].destinationId])).toThrow();
    expect(accountable(before,next)).toBe(false);
  });
  it("empty optional match returns partial with explicit shortage, no fabricated visits",()=>{
    const q=requestFor(req,"auto-no-match"),p=solveFixture(q).result!;
    expect(p.status).toBe("partial");expect(p.candidates).toEqual([]);expect(p.unplaced).toEqual([]);
    expect(p.days.every(d=>d.status==="flexible"&&!d.items.length)).toBe(true);
    expect(p.warnings.map(w=>w.code)).toEqual(expect.arrayContaining(["INSUFFICIENT_CANDIDATES","NO_FEASIBLE_ACTIVITIES"]));expect(accountable(p,q)).toBe(true);
  });
  it("auto unresolved start retains every recommended candidate unplaced",()=>{
    const q=requestFor(req,"auto-interest");q.input.startPoint=null;
    const p=solveFixture(q).result!;expect(p.status).toBe("partial");expect(p.unplaced).toHaveLength(3);expect(accountable(p,q)).toBe(true);
  });
  it("strict auto pool rejects excluded and forged recommended metadata, manual entry remains independent",()=>{
    const q=requestFor(req,"auto-interest"),r=recommend(q.input,f.catalog,"local");if(!r.ok)throw Error("fixture");
    const c={...r.context,explicit:r.pool,reasons:r.warnings},graph=createTravelGraph(f.catalog.venues.map(v=>v.id),f.snapshot),o={environment:"test" as const,asOfEpochMs:0,pace:PACE_CONFIG.relaxed};
    expect(solveManual(c,graph,o).status).toBe("failed");
    expect(solveAutoPool({...c,input:{...c.input,excludedIds:[r.pool[0].destinationId]}},graph,o).status).toBe("failed");
    expect(solveAutoPool({...c,explicit:[{...r.pool[0],required:true},...r.pool.slice(1)]},graph,o).status).toBe("failed");
    const solved=solveAutoPool(c,graph,o);if(solved.status==="failed")throw Error("solver");
    const full=objective(c,solved.days,3),empty=objective(c,[],3);expect(full.vector[23]).toBeLessThan(empty.vector[23]);
  });
  it("rejects noncatalog recommended IDs, duplicate accounting, missing required and corrupted review tracking",()=>{
    const q=requestFor(req,"auto-required"),p=solveFixture(q).result!;
    const tampered=structuredClone(p);tampered.candidates[1].destinationId="50000000-0000-4000-8000-000000000001";expect(accountable(tampered,q)).toBe(false);
    const missing=structuredClone(p);missing.candidates.shift();expect(accountable(missing,q)).toBe(false);
    const track={key:"50000000-0000-4000-8000-000000000001",id:null,scenario:"auto-required",excludedIds:[p.candidates[1].destinationId]};
    expect(parseTracking(JSON.stringify(track))).toEqual(track);expect(()=>parseTracking(JSON.stringify({...track,excludedIds:[q.input.selections[0].destinationId]}))).toThrow();
    expect(()=>parseTracking(JSON.stringify({...track,scenario:["auto-required"]}))).toThrow();
  });
});
