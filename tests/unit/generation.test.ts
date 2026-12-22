import {describe,expect,it,vi} from "vitest";
import {fixture} from "../../src/server/jobs/fixture";
import {canonicalRequest,fingerprint,generationRequestSchema,generationSchema} from "../../src/server/jobs/contracts";
import {solveFixture} from "../../src/server/jobs/solver";
import {generationHandler} from "../../src/server/jobs/handler";
import {BootstrapLimit,GuestIdentity,MemoryGuestStore} from "../../src/server/security/identity";
import {runOne} from "../../src/worker/runner";
import {solveChild} from "../../src/worker/child";
import type {GenerationStore,WorkerStore} from "../../src/server/jobs/store";
import type {Generation,GenerationRequest} from "../../src/shared/contracts/generated";
const f=fixture(),origin="http://127.0.0.1:3000",request:GenerationRequest={intent:"generate",input:f.input,cloudContext:null,edit:null};
const id="50000000-0000-4000-8000-000000000001";
const job:Generation={id,status:"queued",stage:null,createdAt:"2026-12-22T00:00:00Z",expiresAt:"2026-12-22T01:00:00Z",pollAfterMs:1500,cancelRequested:false,result:null,errorCode:null,cloudContext:null};
function identity(){
  const identity=new GuestIdentity(new MemoryGuestStore(),new BootstrapLimit(),origin);
  const s=identity.bootstrap(new Headers({origin}));const cookie=s.cookie!.split(";")[0];
  const headers={origin,cookie,"x-csrf-token":s.body.csrfToken,"content-type":"application/json","idempotency-key":"fixture-key-0000001"};
  return {identity,headers};
}
function apiStore():GenerationStore{
  return {admit:vi.fn(()=>({kind:"created" as const,generation:job})),read:vi.fn(()=>({kind:"found" as const,generation:job})),cancel:vi.fn(()=>({kind:"found" as const,generation:job}))};
}
function worker():WorkerStore{
  return {claim:vi.fn(()=>({id,fence:"1",request})),reap:vi.fn(()=>0),purge:vi.fn(()=>0),renew:vi.fn(()=>true),stage:vi.fn(()=>true),finish:vi.fn(()=>true),retry:vi.fn(()=>true)};
}
describe("WP-05.05 local generation runtime",()=>{
  it("canonicalizes unordered ID arrays and JSON key order but preserves selection order",()=>{
    const a=canonicalRequest({...request,input:{...f.input,requiredIds:[...f.input.selections.map(s=>s.destinationId)].reverse()}});
    const b=canonicalRequest({...request,input:{...a.input,requiredIds:[...a.input.requiredIds].reverse()}});
    expect(fingerprint("guest:a",a)).toBe(fingerprint("guest:a",b));
    expect(fingerprint("guest:a",a)).not.toBe(fingerprint("guest:b",a));
    expect(fingerprint("guest:a",a)).not.toBe(fingerprint("guest:a",{...a,input:{...a.input,selections:[...a.input.selections].reverse()}}));
    expect(generationRequestSchema.safeParse({...request,ownerId:id}).success).toBe(false);
  });
  it("maps actual bounded solver to honest fixture proposal and accounts for each explicit selection",()=>{
    const r=solveFixture(request);expect(r.error).toBeNull();
    const p=r.result!;expect(p.dataMode).toBe("fixture");expect(p.routeValidation).toBe("fixture_only");
    expect(p.days).toHaveLength(3);expect(new Set([...p.days.flatMap(d=>d.items.map(i=>i.destinationId)),...p.unplaced.map(u=>u.destinationId)])).toEqual(new Set(f.input.selections.map(s=>s.destinationId)));
    expect(p.warnings.some(w=>w.code==="FIXTURE_ONLY")).toBe(true);
    expect(generationSchema.safeParse({...job,status:p.status,pollAfterMs:null,result:p}).success).toBe(true);
  });
  it("returns partial for unresolved start, and fails closed on cloud/edit/provider coordinates",()=>{
    const r=solveFixture({...request,input:{...f.input,startPoint:null}});expect(r.result?.status).toBe("partial");
    expect(r.result?.unplaced).toHaveLength(3);
    expect(solveFixture({...request,input:{...f.input,mode:"auto"}}).result?.input.mode).toBe("auto");
    expect(solveFixture({...request,cloudContext:{tripId:id,baseRevisionId:null,expectedRowVersion:1}}).result).toBeNull();
    expect(solveFixture({...request,intent:"edit",edit:{baseGenerationId:id,desiredItems:[],removeIds:[],allowReschedule:false}}).result).toBeNull();
    expect(solveFixture({...request,input:{...f.input,startPoint:{kind:"provider_place",placeId:"raw",label:"test"}}}).error).toBe("DATA_RIGHTS_BLOCKED");
  });
  it("returns 202/Location/no-store; invalid CSRF/Bearer/body/key never admit",async()=>{
    const x=identity(),store=apiStore(),handler=generationHandler(store,x.identity);
    const post=(headers:HeadersInit,body=JSON.stringify(request))=>handler(new Request(origin+"/api/v1/generations",{method:"POST",headers,body}),"create");
    const ok=await post(x.headers);expect(ok.status).toBe(202);expect(ok.headers.get("location")).toBe("/api/v1/generations/"+id);expect(ok.headers.get("cache-control")).toBe("no-store");
    expect((await post({...x.headers,"x-csrf-token":"bad"})).status).toBe(403);
    expect((await post({...x.headers,authorization:"Bearer invalid"})).status).toBe(401);
    expect((await post({...x.headers,"idempotency-key":"short"})).status).toBe(400);
    expect((await post(x.headers,"{bad")).status).toBe(400);
    expect((await post(x.headers,JSON.stringify({...request,ownerId:id}))).status).toBe(422);
    expect((await post(x.headers," ".repeat(32769))).status).toBe(413);
    expect(store.admit).toHaveBeenCalledTimes(1);
  });
  it("read only polls 100 times and cancellation is a distinct authorized mutation",async()=>{
    const x=identity(),store=apiStore(),handler=generationHandler(store,x.identity);
    for(let i=0;i<100;i++)expect((await handler(new Request(origin,{headers:{cookie:x.headers.cookie}}),"read",id)).status).toBe(200);
    expect(store.read).toHaveBeenCalledTimes(100);expect(store.admit).not.toHaveBeenCalled();expect(store.cancel).not.toHaveBeenCalled();
    expect((await handler(new Request(origin,{method:"POST",headers:x.headers}),"cancel",id)).status).toBe(200);
    expect(store.cancel).toHaveBeenCalledTimes(1);
    expect((await handler(new Request(origin),"read",id)).status).toBe(401);
    expect((await generationHandler(null,x.identity)(new Request(origin),"read",id)).status).toBe(503);
  });
  it("replay, conflict, missing, expired and rate cap preserve contract",async()=>{
    const x=identity(),store=apiStore(),handler=generationHandler(store,x.identity);
    const post=()=>handler(new Request(origin,{method:"POST",headers:x.headers,body:JSON.stringify(request)}),"create");
    vi.mocked(store.admit).mockReturnValueOnce({kind:"replay",generation:job});const replay=await post();
    expect(replay.status).toBe(200);expect(replay.headers.get("x-idempotent-replay")).toBe("true");
    for(const [kind,status] of [["conflict",409],["expired",410],["limited",429],["missing",404]] as const){vi.mocked(store.admit).mockReturnValueOnce({kind});expect((await post()).status).toBe(status);}
  });
  it("worker solves separately from lifecycle and never finalizes lost lease",async()=>{
    const s=worker();expect(await runOne(s,async r=>solveFixture(r))).toBe("finished");
    expect(s.finish).toHaveBeenCalledTimes(1);expect(s.renew).toHaveBeenCalledTimes(2);
    vi.mocked(s.renew).mockReturnValueOnce(true).mockReturnValueOnce(false);vi.mocked(s.finish).mockClear();
    expect(await runOne(s,async r=>solveFixture(r))).toBe("lost");expect(s.finish).not.toHaveBeenCalled();
  });
  it("retry unexpected solver error once via store; exhaustion records generic error",async()=>{
    const s=worker(),solve=async()=>{throw Error("private content");};
    expect(await runOne(s,solve)).toBe("retry");expect(s.finish).not.toHaveBeenCalled();
    vi.mocked(s.retry).mockReturnValueOnce(false);expect(await runOne(s,solve)).toBe("finished");
    expect(s.finish).toHaveBeenCalledWith(expect.anything(),null,"WORKER_FAILURE");
  });
  it("child actually computes a fixture without DB or browser",async()=>{
    const result=await solveChild(request,new AbortController().signal);expect(result.result?.dataMode).toBe("fixture");
  },20000);
});
