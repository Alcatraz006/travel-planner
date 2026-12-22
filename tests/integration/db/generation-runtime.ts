import assert from "node:assert/strict";
import {spawn,execFileSync,type ChildProcess} from "node:child_process";
import {randomBytes} from "node:crypto";
import {setTimeout as delay} from "node:timers/promises";
import {accountable,requestFor} from "../../../src/features/generation/client";
import {fixture} from "../../../src/server/jobs/fixture";
import {canonicalRequest,fingerprint,generationSchema} from "../../../src/server/jobs/contracts";
import {PostgresApiStore,PostgresWorkerStore,localSocket} from "../../../src/server/jobs/postgres";
import {initialDraft,makeEditRequest} from "../../../src/features/editor/model";
import {solveFixture} from "../../../src/server/jobs/solver";
import type {Actor} from "../../../src/server/security/identity";
import type {GenerationRequest,Generation} from "../../../src/shared/contracts/generated";
const config=localSocket(process.env.PGHOST??"",Number(process.env.PGPORT));
const request:GenerationRequest=canonicalRequest({intent:"generate",input:fixture().input,cloudContext:null,edit:null});
const ownerA:Extract<Actor,{scope:"account"}>={scope:"account",ownerId:"60000000-0000-4000-8000-000000000001"};
const ownerB:Actor={scope:"account",ownerId:"60000000-0000-4000-8000-000000000002"};
const store=new PostgresApiStore(config),worker=new PostgresWorkerStore(config);
const port=4319,origin="http://127.0.0.1:"+port,path=origin+"/api/v1/generations";
const env:NodeJS.ProcessEnv={...process.env,NODE_ENV:"development",NEXT_TELEMETRY_DISABLED:"1",AUTH_MODE:"local-mock",ROUTE_PROVIDER:"mock",APP_BASE_URL:origin,GENERATION_MODE:"local-fixture",
  GENERATION_DB_SOCKET:config.socket,GENERATION_DB_PORT:String(config.port),GENERATION_CSRF_KEY:randomBytes(32).toString("hex")};
let server:ChildProcess|undefined;
async function start(){
  const processHandle=spawn("node_modules/.bin/next",["dev","--hostname","127.0.0.1","--port",String(port)],{env,stdio:"ignore",detached:true});
  server=processHandle;
  for(let i=0;i<120;i++){
    if(processHandle.exitCode!==null)throw Error("HTTP process exited");
    try{const r=await fetch(path+"/50000000-0000-4000-8000-000000000001",{signal:AbortSignal.timeout(1500)});if(r.status===401)return;}catch{}
    await delay(500);
  }
  throw Error("HTTP fixture server did not become ready");
}
async function stop(){
  if(!server)return;const p=server;server=undefined;
  if(p.pid&&p.exitCode===null){try{process.kill(-p.pid,"SIGTERM");}catch{}}
  await Promise.race([new Promise<void>(r=>{if(p.exitCode!==null)r();else p.once("exit",()=>r());}),delay(4000)]);
  if(p.pid&&p.exitCode===null){try{process.kill(-p.pid,"SIGKILL");}catch{}}
}
function sql(q:string){return execFileSync("psql",["-X","-qAt","-v","ON_ERROR_STOP=1","-d","travel_planner_test","-c",q],{encoding:"utf8",timeout:10000}).trim();}
async function bootstrap(){
  const r=await fetch(origin+"/api/v1/guest-sessions",{method:"POST",headers:{origin}});
  assert.equal(r.status,201);const s=await r.json();const cookie=r.headers.get("set-cookie")?.split(";")[0];assert.ok(cookie);
  return {cookie,origin,"x-csrf-token":s.csrfToken as string};
}
type HeadersLocal=Awaited<ReturnType<typeof bootstrap>>;
async function post(h:HeadersLocal,key:string,body=request){return fetch(path,{method:"POST",headers:{...h,"content-type":"application/json","idempotency-key":key},body:JSON.stringify(body)});}
const read=(h:HeadersLocal,id:string)=>fetch(path+"/"+id,{headers:{cookie:h.cookie}});
const cancel=(h:HeadersLocal,id:string)=>fetch(path+"/"+id+"/cancel",{method:"POST",headers:h});
async function dto(response:Response,status:number):Promise<Generation>{
  assert.equal(response.status,status);assert.equal(response.headers.get("cache-control"),"no-store");return generationSchema.parse(await response.json());
}
function runProcess(){
  return execFileSync("node_modules/.bin/jiti",["src/worker/local.ts","--once"],{env,encoding:"utf8",timeout:35000,stdio:["ignore","pipe","pipe"]}).trim();
}
function checkId(id:string){assert.match(id,/^[0-9a-f-]{36}$/);return id;}
async function main(){
 await start();
 const a=await bootstrap(),b=await bootstrap();
 const key="http-queue-key-000001",created=await post(a,key),queued=await dto(created,202),id=checkId(queued.id);
 assert.equal(created.headers.get("location"),"/api/v1/generations/"+id);
 const replay=await post(a,key);assert.equal(replay.headers.get("x-idempotent-replay"),"true");assert.equal((await dto(replay,200)).id,id);
 assert.equal((await post(a,key,{...request,input:{...request.input,pace:"packed"}})).status,409);
 assert.equal((await read(b,id)).status,404);assert.equal((await cancel(b,id)).status,404);
 assert.equal((await fetch(path+"/"+id)).status,401);
 assert.equal((await cancel({...a,"x-csrf-token":"bad"},id)).status,403);
 for(let i=0;i<100;i++)assert.equal((await dto(await read(a,id),200)).status,"queued");
 assert.equal(sql("SELECT attempt_count FROM private.generation_jobs WHERE id='"+id+"'"),"0");
 assert.equal(sql("SELECT count(*) FROM private.generation_jobs WHERE id='"+id+"'"),"1");
 // Worker runs in an independent OS process while no API process/browser is running.
 await stop();assert.equal(runProcess(),"finished");
 await start();const ready=await dto(await read(a,id),200);assert.ok(ready.result);assert.equal(ready.result.dataMode,"fixture");
 assert.equal(ready.result.days.length,3);assert.equal(ready.status,"ready");assert.ok(accountable(ready.result,request));
 assert.equal(ready.result.days.flatMap(d=>d.items).length+ready.result.unplaced.length,3);
 assert.deepEqual(await dto(await cancel(a,id),200),ready);
 assert.equal((await dto(await post(a,key),200)).id,id);
 const preview=(h:HeadersLocal,key:string,day:number,job=id)=>fetch(origin+"/api/v1/routes/preview",{method:"POST",headers:{...h,"content-type":"application/json","idempotency-key":key},body:JSON.stringify({target:{kind:"proposal",generationId:job},dayIndex:day})});
 const planned=ready.result.days.find(d=>d.items.length)!;
 const pv=await preview(a,"preview-http-key-0001",planned.dayIndex);assert.equal(pv.status,200);assert.equal(pv.headers.get("cache-control"),"no-store");
 const route=await pv.json();assert.equal(route.status,"fixture_only");assert.equal(route.dayNavigationUrl,null);assert.ok(route.legs.length>0);assert.ok(route.stops.every((s:{navigationUrl:unknown})=>s.navigationUrl===null));
 assert.equal((await preview(a,"preview-http-key-0001",planned.dayIndex)).status,409);
 assert.equal((await preview(b,"preview-http-key-0002",planned.dayIndex)).status,404);
 assert.equal((await preview(b,"preview-http-key-0002",planned.dayIndex,"40000000-0000-4000-8000-000000000001")).status,404);
 assert.equal(sql("SELECT has_table_privilege('travel_planner_api','private.fixture_preview_admissions','SELECT')"),"f");
 assert.equal(sql("SELECT has_function_privilege('anon','private.admit_fixture_preview(uuid,uuid,text,uuid,integer)','EXECUTE')"),"f");
 assert.equal(sql("SELECT has_function_privilege('travel_planner_worker','private.admit_fixture_preview(uuid,uuid,text,uuid,integer)','EXECUTE')"),"f");
 assert.equal((await preview({...a,"x-csrf-token":"bad"},"preview-http-key-0002",planned.dayIndex)).status,403);
 assert.equal((await preview(a,"preview-http-key-0002",7)).status,422);
 const raced=await Promise.all([preview(a,"preview-http-race-0001",planned.dayIndex),preview(a,"preview-http-race-0001",planned.dayIndex)]);
 assert.deepEqual(raced.map(r=>r.status).sort(),[200,409]);
 for(let i=0;i<6;i++)assert.equal((await preview(a,"preview-http-rate-"+i+"0001",planned.dayIndex)).status,200);
 assert.equal((await preview(a,"preview-http-limit-0001",planned.dayIndex)).status,429);
 assert.equal(sql("SELECT count(*) FROM private.fixture_preview_admissions WHERE job_id='"+id+"'"),"8");
 assert.deepEqual(await dto(await read(a,id),200),ready);
 console.log("API-19 scoped explicit preview, atomic replay, no-store and refresh cap passed");
 const catalog=fixture().catalog.destinations.map(d=>({destinationId:d.destinationId,name:d.name,kind:d.kind,visitMinutes:d.visitMinutes!}));
 const draft=initialDraft(ready.result),row=draft.rows.find(r=>catalog.find(c=>c.destinationId===r.destinationId)?.kind==="attraction")!;
 row.visitMinutes=15;row.locked=true;
 const edit=makeEditRequest(id,ready.result,draft,catalog),editKey="http-edit-key-000001";
 assert.equal((await post(b,editKey,edit)).status,404);
 assert.equal((await post(a,editKey,{...edit,edit:{...edit.edit!,baseGenerationId:"40000000-0000-4000-8000-000000000001"}})).status,404);
 const editJob=await dto(await post(a,editKey,edit),202);
 assert.notEqual(editJob.id,id);assert.equal((await dto(await post(a,editKey,edit),200)).id,editJob.id);
 assert.equal((await post(a,editKey,request)).status,409);assert.equal((await read(b,editJob.id)).status,404);
 assert.equal(runProcess(),"finished");
 const edited=await dto(await read(a,editJob.id),200);assert.ok(edited.result);assert.ok(accountable(edited.result,edit));
 assert.equal(edited.result.days.flatMap(d=>d.items).find(i=>i.destinationId===row.destinationId)?.visitMinutes,15);
 assert.deepEqual(await dto(await read(a,id),200),ready);
 const reedit=makeEditRequest(edited.id,edited.result,initialDraft(edited.result),catalog);
 const cancelled=await dto(await post(a,"http-edit-cancel-0001",reedit),202);
 assert.equal((await dto(await cancel(a,cancelled.id),200)).status,"cancelled");assert.deepEqual(await dto(await read(a,id),200),ready);
 const conflict={...edit,edit:{...edit.edit!,desiredItems:edit.edit!.desiredItems.map(i=>i.destinationId===row.destinationId?{...i,startMinute:i.startMinute+10}:i)}};
 const badEdit=await dto(await post(a,"http-edit-conflict-01",conflict),202);assert.equal(runProcess(),"finished");
 const rejected=await dto(await read(a,badEdit.id),200);assert.equal(rejected.status,"failed");assert.equal(rejected.errorCode,"CONFLICT_REQUIRES_REVIEW");assert.deepEqual(await dto(await read(a,id),200),ready);
 assert.equal(sql("SELECT has_function_privilege('travel_planner_api','private.fixture_edit_base(uuid,bigint)','EXECUTE')"),"f");
 assert.equal(sql("SELECT has_function_privilege('anon','private.fixture_edit_base(uuid,bigint)','EXECUTE')"),"f");
 assert.equal(sql("SET ROLE travel_planner_worker; SELECT private.fixture_edit_base('"+editJob.id+"',1)"),"");
 console.log("API-16 scoped independent edit, required lock/duration, replay, cancellation, conflict, fence and immutable base passed");
 console.log("HTTP 202/replay/conflict/100 read-only polls/guest IDOR/CSRF/process restart/worker/result/terminal cancel passed");
 const partialRequest=requestFor(request,"unresolved");
 const partialJob=await dto(await post(a,"http-partial-key-0001",partialRequest),202);
 assert.equal(runProcess(),"finished");const partial=await dto(await read(a,partialJob.id),200);
 assert.equal(partial.status,"partial");assert.ok(partial.result);assert.equal(partial.result.unplaced.length,3);assert.ok(accountable(partial.result,partialRequest));
 console.log("API-05 exact client accounting and actual partial fixture worker passed");
 for(const scenario of ["auto-interest","auto-required","auto-no-match"] as const){
   const body=requestFor(request,scenario),k="http-auto-"+scenario+"-0001",created=await dto(await post(a,k,body),202);
   assert.equal((await dto(await post(a,k,body),200)).id,created.id);
   assert.equal((await post(a,k,request)).status,409);
   assert.equal((await read(b,created.id)).status,404);
   assert.equal(runProcess(),"finished");
   const auto=await dto(await read(a,created.id),200);assert.ok(auto.result);assert.ok(accountable(auto.result,body));
   assert.equal(auto.result.input.mode,"auto");
   if(scenario==="auto-no-match"){assert.equal(auto.status,"partial");assert.equal(auto.result.candidates.length,0);}
   else {assert.equal(auto.result.candidates.length,3);assert.ok(auto.result.candidates.some(c=>c.origin==="recommended"&&c.reasonCodes.includes("INTEREST_MATCH")));}
   if(scenario==="auto-required"){assert.equal(auto.result.candidates.filter(c=>c.required&&c.origin==="explicit").length,1);
     const excluded=auto.result.candidates.find(c=>c.origin==="recommended")!.destinationId,regen=requestFor(request,scenario,[excluded]);
     const next=await dto(await post(a,"http-auto-exclusion-0001",regen),202);assert.notEqual(next.id,created.id);
     assert.equal(runProcess(),"finished");const revised=await dto(await read(a,next.id),200);assert.ok(revised.result);assert.ok(accountable(revised.result,regen));assert.ok(!revised.result.candidates.some(c=>c.destinationId===excluded));assert.deepEqual(await dto(await read(a,created.id),200),auto);
   }
 }
 console.log("API-06 auto interest/no-match/required/review-exclusion real worker passed");
 const q=await dto(await post(a,"http-cancel-key-00001"),202);
 assert.equal((await dto(await cancel(a,q.id),200)).status,"cancelled");assert.equal(worker.claim(),null);
 const pending=await dto(await post(a,"http-running-key-0001"),202),claim=worker.claim();assert.ok(claim);assert.equal(claim.id,pending.id);assert.equal(worker.stage(claim,"schedule"),true);
 const requested=await dto(await cancel(a,pending.id),200);assert.equal(requested.status,"running");assert.equal(requested.cancelRequested,true);
 const result=solveFixture(request);assert.ok(result.result);
 assert.equal(worker.finish(claim,result.result,null),false);assert.equal(worker.renew(claim),false);
 worker.reap();assert.equal((await dto(await read(a,pending.id),200)).status,"cancelled");
 const rec=await dto(await post(a,"http-recover-key-0001"),202),old=worker.claim();assert.ok(old);assert.equal(old.id,rec.id);
 sql("UPDATE private.generation_jobs SET lease_until=clock_timestamp()-interval '1 second' WHERE id='"+checkId(rec.id)+"'");
 assert.equal(worker.reap(),1);await delay(1200);const fresh=worker.claim();assert.ok(fresh);assert.equal(fresh.id,rec.id);assert.notEqual(fresh.fence,old.fence);
 assert.equal(worker.finish(old,result.result,null),false);assert.equal(worker.stage(old,"schedule"),false);assert.equal(worker.renew(old),false);
 assert.equal(worker.finish(fresh,result.result,null),true);assert.equal(worker.finish(fresh,result.result,null),false);
 const retry=await dto(await post(a,"http-bounded-retry-01"),202),attempt=worker.claim();assert.ok(attempt);assert.equal(attempt.id,retry.id);
 assert.equal(worker.retry(attempt),true);await delay(1200);const attempt2=worker.claim();assert.ok(attempt2);assert.equal(attempt2.id,retry.id);
 assert.equal(worker.retry(attempt2),false);assert.equal(worker.finish(attempt2,null,"WORKER_FAILURE"),true);
 const failed=await dto(await read(a,retry.id),200);assert.equal(failed.status,"failed");assert.equal(failed.errorCode,"WORKER_FAILURE");
 // Owned expiry only; foreign actor sees generic 404.
 sql("UPDATE private.generation_jobs SET created_at=clock_timestamp()-interval '2 hour',deadline_at=clock_timestamp()-interval '1 hour',expires_at=clock_timestamp()-interval '1 second' WHERE id='"+id+"'");
 assert.equal((await read(a,id)).status,410);assert.equal((await read(b,id)).status,404);
 assert.equal((await preview(a,"preview-expired-key-01",planned.dayIndex)).status,410);assert.equal((await preview(b,"preview-expired-key-01",planned.dayIndex)).status,404);
 assert.equal((await post(a,key)).status,410);
 assert.equal((await post(a,"http-edit-expired-001",edit)).status,410);assert.equal((await post(b,"http-edit-expired-001",edit)).status,404);
 const account=store.admit(ownerA,"account-job-key-00001",fingerprint("account:"+ownerA.ownerId,request),request);
 assert.equal(account.kind,"created");if(!("generation" in account))throw Error("account missing");
 assert.equal(store.read(ownerB,account.generation.id).kind,"missing");assert.equal(store.cancel(ownerB,account.generation.id).kind,"missing");
 assert.equal(store.cancel(ownerA,account.generation.id).kind,"found");
 assert.equal(sql("SELECT count(*) FROM private.generation_jobs WHERE engine_version='fixture-v0.1' AND trip_id IS NOT NULL"),"0");
 assert.equal(sql("SELECT count(*) FROM public.itinerary_revisions"),"2");
 assert.equal(sql("SELECT count(*) FROM private.quota_reservations WHERE job_id IN (SELECT id FROM private.generation_jobs WHERE engine_version='fixture-v0.1')"),"0");
 // Four pending jobs maximum per actor (replays still work).
 const cap=[] as string[];
 for(let i=0;i<4;i++)cap.push((await dto(await post(b,"http-cap-key-00000"+i),202)).id);
 assert.equal((await post(b,"http-cap-key-000009")).status,429);
 assert.equal((await post(b,"http-cap-key-000000")).status,200);
 for(const cid of cap)await cancel(b,cid);
 console.log("Queued/running/terminal cancel, reclaim fence, bounded retry, account isolation, owned expiry/cap, no revision/ledger write passed");
}
main().catch(error=>{console.error(error instanceof Error?error.message:"Integration check failed");process.exitCode=1;}).finally(stop);
