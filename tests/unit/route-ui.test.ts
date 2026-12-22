import {describe,it,expect,vi,afterEach} from "vitest";
import {fixture} from "../../src/server/jobs/fixture";
import {solveFixture} from "../../src/server/jobs/solver";
import {projectPreview} from "../../src/server/routes/preview";
import {navigationLinks,type PublicNavigationStop} from "../../src/server/routes/navigation";
import {parseFixturePreview,loadPreview,PreviewError,previewMessage} from "../../src/features/routes/client";
const p=solveFixture({intent:"generate",input:fixture().input,cloudContext:null,edit:null}).result!;
const day=p.days.find(d=>d.items.length)!.dayIndex,r=projectPreview(p,day);
const publicStop=(sequenceNo:number,publicQuery:string):PublicNavigationStop=>({sequenceNo,kind:"visit",source:"approved_independent_public",publicQuery});
afterEach(()=>vi.unstubAllGlobals());
describe("WP-07.05 preview client",()=>{
  it("accepts canonical fixture and flexible preview; unknown ETA stays null",()=>{
    expect(parseFixturePreview(r,p,day)).toEqual(r);
    const partial=projectPreview(p,day,{dataMode:"fixture",edges:[]});
    expect(parseFixturePreview(partial,p,day).legs.some(l=>l.durationSeconds===null)).toBe(true);
    const empty=p.days.find(d=>!d.items.length)!;
    expect(parseFixturePreview(projectPreview(p,empty.dayIndex),p,empty.dayIndex).status).toBe("not_needed");
  });
  it("rejects wrong day, stop order, labels, foreign links, fake null/zero and live metadata",()=>{
    const changes=[{...r,dayIndex:7},{...r,stops:r.stops.toReversed()},{...r,stops:r.stops.map((s,i)=>i===1?{...s,label:"Foreign"}:s)},{...r,dayNavigationUrl:"https://www.google.com/maps/dir/?api=1"},{...r,legs:r.legs.map(l=>({...l,status:"unknown",durationSeconds:0}))},{...r,legs:r.legs.map(l=>({...l,encodedPolyline:"abc"}))},{...r,warnings:[]}];
    for(const raw of changes)expect(()=>parseFixturePreview(raw,p,day)).toThrow();
  });
  it("one explicit same-origin request, key and CSRF, no automatic retry on quota",async()=>{
    const send=vi.fn().mockResolvedValueOnce(Response.json({scope:"guest",expiresAt:"2026-12-22T12:00:00.000Z",csrfToken:"test-token"})).mockResolvedValueOnce(Response.json(r));
    vi.stubGlobal("fetch",send);
    const id="50000000-0000-4000-8000-000000000001",key="60000000-0000-4000-8000-000000000001",signal=new AbortController().signal;
    expect(await loadPreview(id,p,day,key,signal)).toEqual(r);
    expect(send.mock.calls.map(c=>c[0])).toEqual(["/api/v1/guest-sessions","/api/v1/routes/preview"]);
    expect(send.mock.calls[1][1]).toMatchObject({method:"POST",credentials:"same-origin",cache:"no-store",redirect:"error",headers:{"Idempotency-Key":key,"X-CSRF-Token":"test-token"},body:JSON.stringify({target:{kind:"proposal",generationId:id},dayIndex:day})});
    send.mockResolvedValueOnce(Response.json({scope:"guest",expiresAt:"2026-12-22T12:00:00.000Z",csrfToken:"test-token"})).mockResolvedValueOnce(Response.json({}, {status:429}));
    await expect(loadPreview(id,p,day,key,signal)).rejects.toMatchObject({status:429});expect(send).toHaveBeenCalledTimes(4);
    expect(previewMessage(new PreviewError(429))).toContain("Batas refresh");
  });
});
describe("Keyless Google Maps URLs, pure construction only",()=>{
  it("retains order and encoding of up to 3 intermediate approved public stops; no private anchors",()=>{
    const visits=["A & Bali","B, Indonesia","C #1","D / 2","E Bali"].map((v,i)=>publicStop(i+1,v));
    const links=navigationLinks([{sequenceNo:0,kind:"start",source:"private",publicQuery:"Private Hotel"},...visits,{sequenceNo:6,kind:"end",source:"private",publicQuery:"Private Home"}],"approved_independent_public");
    const u=new URL(links.dayNavigationUrl!);expect(u.origin).toBe("https://www.google.com");expect(u.pathname).toBe("/maps/dir/");expect(u.searchParams.get("api")).toBe("1");expect(u.searchParams.get("origin")).toBe(visits[0].publicQuery);expect(u.searchParams.get("destination")).toBe(visits[4].publicQuery);expect(u.searchParams.get("waypoints")).toBe(visits.slice(1,4).map(q=>q.publicQuery).join("|"));
    expect(links.stops[0].navigationUrl).toBeNull();expect(links.stops[6].navigationUrl).toBeNull();expect(links.dayNavigationUrl).not.toContain("Private");
    expect(new URL(links.stops[1].navigationUrl!).searchParams.get("query")).toBe(visits[0].publicQuery);
  });
  it("fallback per stop for mobile limit, unresolved, long URL and single visit without dropping a destination",()=>{
    const many=Array.from({length:6},(_,i)=>publicStop(i,"Public "+i));
    const long=Array.from({length:5},(_,i)=>publicStop(i,"é".repeat(450)));
    for(const list of [many,[many[0]],long,[many[0],{...many[1],source:"unresolved" as const},many[2]]]){
      const l=navigationLinks(list,"approved_independent_public");expect(l.dayNavigationUrl).toBeNull();expect(l.stops).toHaveLength(list.length);expect(l.stops.filter(s=>s.navigationUrl).every(s=>s.navigationUrl!.length<=2048)).toBe(true);
    }
    expect(navigationLinks(many,"approved_independent_public").stops.every(s=>s.navigationUrl)).toBe(true);
  });
  it("fixture, out-of-order, private and untrusted URLs fail closed",()=>{
    const list=[publicStop(0,"Public A"),publicStop(1,"Public B")];
    expect(navigationLinks(list,"fixture").stops.every(s=>s.navigationUrl===null)).toBe(true);
    expect(navigationLinks(list.toReversed(),"approved_independent_public").dayNavigationUrl).toBeNull();
    for(const v of ["https://evil.example","A|B","\n",""]){expect(navigationLinks([publicStop(0,v)],"approved_independent_public").stops[0].navigationUrl).toBeNull();}
  });
});
