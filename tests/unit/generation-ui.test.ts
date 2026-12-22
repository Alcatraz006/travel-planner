import {describe,it,expect,vi,afterEach} from "vitest";
import {fixture} from "../../src/server/jobs/fixture";
import {solveFixture} from "../../src/server/jobs/solver";
import {accountable,parseTracking,requestFor,submit,poll,cancel,pollDelay,generationMessage,GenerationError} from "../../src/features/generation/client";
import type {Generation,GenerationRequest} from "../../src/shared/contracts/generated";
const id="50000000-0000-4000-8000-000000000001",key="60000000-0000-4000-8000-000000000001";
const request:GenerationRequest={intent:"generate",input:fixture().input,cloudContext:null,edit:null};
const job:Generation={id,status:"running",stage:"schedule",createdAt:"2026-12-22T00:00:00Z",expiresAt:"2026-12-22T01:00:00Z",pollAfterMs:1500,cancelRequested:false,errorCode:null,result:null,cloudContext:null};
const track={id,key,scenario:"bali" as const};
afterEach(()=>vi.unstubAllGlobals());
describe("fixture UI client boundary",()=>{
  it("accepts real ready and partial solver results with exact accounting",()=>{
    for(const scenario of ["bali","unresolved"] as const){
      const r=requestFor(request,scenario),p=solveFixture(r).result!;
      expect(accountable(p,r)).toBe(true);expect(p.days).toHaveLength(3);
      expect(p.status).toBe(scenario==="bali"?"ready":"partial");expect(p.unplaced.length).toBe(scenario==="bali"?0:3);
      const missing=structuredClone(p);missing.candidates.pop();expect(accountable(missing,r)).toBe(false);
      const duplicate=structuredClone(p);duplicate.unplaced.push({destinationId:r.input.selections[0].destinationId,reasonCodes:["ROUTE_UNKNOWN"],suggestedActions:[]});expect(accountable(duplicate,r)).toBe(false);
    }
  });
  it("only retains fixture key and scoped job ID; rejects corrupted storage",()=>{
    expect(parseTracking(JSON.stringify(track))).toEqual(track);expect(parseTracking(null)).toBeNull();
    expect(()=>parseTracking(JSON.stringify({...track,csrf:"secret"}))).toThrow();
    expect(()=>parseTracking(JSON.stringify({...track,id:"/external"}))).toThrow();
  });
  it("only POST admission and cancel use guest bootstrap, CSRF and same key; polling is GET",async()=>{
    const send=vi.fn(async(url:string)=>Response.json(url.endsWith("guest-sessions")?{scope:"guest",expiresAt:"2026-12-22T12:00:00.000Z",csrfToken:"test-token"}:job));
    vi.stubGlobal("fetch",send);const signal=new AbortController().signal;
    await submit(track,request,signal);await poll(track,request,signal);await cancel(track,request,signal);
    expect(send.mock.calls.map(c=>c[0])).toEqual(["/api/v1/guest-sessions","/api/v1/generations","/api/v1/generations/"+id,"/api/v1/guest-sessions","/api/v1/generations/"+id+"/cancel"]);
    const calls=send.mock.calls as unknown as [string,RequestInit][];
    expect(calls[1][1].headers).toMatchObject({"Idempotency-Key":key,"X-CSRF-Token":"test-token"});expect(calls[2][1].method).toBe("GET");expect(calls[2][1].cache).toBe("no-store");expect(calls[4][1].headers).toMatchObject({"X-CSRF-Token":"test-token"});
  });
  it("rejects foreign job ID and maps expiry without leaking responses",async()=>{
    vi.stubGlobal("fetch",vi.fn(async()=>Response.json({...job,id:key})));
    await expect(poll(track,request,new AbortController().signal)).rejects.toThrow("INVALID_RESULT");
    expect(generationMessage(new GenerationError(410))).toContain("kedaluwarsa");
    expect(pollDelay({...job,pollAfterMs:1})).toBe(1000);
    expect(pollDelay({...job,pollAfterMs:99999})).toBe(30000);
  });
});
