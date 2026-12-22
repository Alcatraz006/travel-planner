import assert from "node:assert/strict";
import {spawn,execFile,execFileSync,type ChildProcess} from "node:child_process";
import {createHash,randomBytes} from "node:crypto";
import {promisify} from "node:util";
import {setTimeout as delay} from "node:timers/promises";
import {fixture} from "../../../src/server/jobs/fixture";
import {canonicalRequest,generationSchema} from "../../../src/server/jobs/contracts";
import {localSocket,PostgresWorkerStore,PostgresMockQuotaLedger} from "../../../src/server/jobs/postgres";
import type {GenerationRequest,Generation} from "../../../src/shared/contracts/generated";
const config=localSocket(process.env.PGHOST??"",Number(process.env.PGPORT));
const request:GenerationRequest=canonicalRequest({intent:"generate",input:fixture().input,cloudContext:null,edit:null});
const port=4320,origin="http://127.0.0.1:"+port,path=origin+"/api/v1/generations";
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
async function dto(response:Response,status:number):Promise<Generation>{
  assert.equal(response.status,status);assert.equal(response.headers.get("cache-control"),"no-store");return generationSchema.parse(await response.json());
}
function runProcess(){
  return execFileSync("node_modules/.bin/jiti",["src/worker/local.ts","--once"],{env,encoding:"utf8",timeout:35000,stdio:["ignore","pipe","pipe"]}).trim();
}
import {tripSchema} from "../../../src/shared/contracts/trip-fixture";
import type {TripCreate} from "../../../src/shared/contracts/generated";
const tripsPath=origin+"/api/v1/trips";
async function login(account:"a"|"b"){
 const res=await fetch(origin+"/api/v1/mock-account",{method:"POST",headers:{origin,"x-mock-account":"1","content-type":"application/json"},body:JSON.stringify({account,code:"123456"})});
 assert.equal(res.status,200);const cookie=res.headers.get("set-cookie")?.split(";")[0];assert.ok(cookie);
 assert.match(res.headers.get("set-cookie")??"",/HttpOnly; Secure; SameSite=Strict/);
 return {cookie,origin,"x-mock-account":"1"};
}
type H=Awaited<ReturnType<typeof login>>;
async function call(h:H,pathSuffix:string,method="GET",key?:string,body?:unknown,guest?:HeadersLocal){
 const headers:Record<string,string>={...h};if(key)headers["idempotency-key"]=key;
 if(body!==undefined)headers["content-type"]="application/json";
 if(guest){headers.cookie+="; "+guest.cookie;headers["x-csrf-token"]=guest["x-csrf-token"];}
 return fetch(tripsPath+pathSuffix,{method,headers,body:body===undefined?undefined:JSON.stringify(body)});
}
const ownerA="60000000-0000-4000-8000-000000000001",ownerB="60000000-0000-4000-8000-000000000002";
const digest=(h:H)=>createHash("sha256").update(h.cookie.slice("tp_mock_account=".length)).digest("hex");
const api=(h:H,suffix:string,method="GET",body?:unknown)=>fetch(origin+"/api/v1/"+suffix,{method,headers:{...h,...(body===undefined?{}:{"content-type":"application/json"})},body:body===undefined?undefined:JSON.stringify(body)});
const reauth=(h:H,code="123456")=>api(h,"mock-account/reauth","POST",{code});
const erase=(h:H,confirm=true)=>api(h,"account","DELETE",{confirm});
const begin=(h:H,o:string)=>"SET ROLE travel_planner_api; SELECT private.fixture_erase_account('"+o+"',decode('"+digest(h)+"','hex'),'begin')";
const count=(table:string,col:string,owner:string)=>sql("SELECT count(*) FROM "+table+" WHERE "+col+"='"+owner+"'");
async function main(){
 await start();
 const a=await login("a"),other=await login("a"),b=await login("b"),logout=await login("a");
 assert.equal((await api(logout,"mock-account","DELETE")).status,204);
 assert.equal((await api(logout,"mock-account")).status,401);
 assert.equal((await api(a,"mock-account")).status,200);
 assert.equal((await erase({...a,origin:"https://invalid.example"})).status,403);
 assert.equal((await erase({...a,"x-mock-account":"0"})).status,403);
 assert.equal((await erase(a,false)).status,422);
 assert.equal((await erase(a)).status,403);
 assert.equal((await reauth(a,"000000")).status,403);
 assert.equal((await reauth(a)).status,204);
 assert.equal((await erase(other)).status,403);
 sql("UPDATE private.fixture_account_sessions SET reauth_until=clock_timestamp()-interval '1 second' WHERE token_hash=decode('"+digest(a)+"','hex')");
 assert.equal((await erase(a)).status,403);
 assert.equal((await reauth(a)).status,204);
 console.log("API-23 logout replay, explicit confirmation, session-bound reauth, expiry and CSRF passed");
 const guest=await bootstrap(),g=await dto(await post(guest,"erase-guest-job-0001"),202);
 assert.equal(runProcess(),"finished");
 const ready=await dto(await read(guest,g.id),200);assert.ok(ready.result);
 const input:TripCreate={clientDraftId:"92000000-0000-4000-8000-000000000001",draft:{title:"Erase fixture",input:ready.result.input},generationId:g.id,partialAcknowledged:false};
 const created=await call(a,"","POST","erase-import-000001",input,guest);assert.equal(created.status,201);
 const trip=tripSchema.parse(await created.json());
 const bCreated=await call(b,"","POST","erase-import-000002",{...input,clientDraftId:"92000000-0000-4000-8000-000000000002",generationId:null});
 assert.equal(bCreated.status,201);const bTrip=tripSchema.parse(await bCreated.json());
 const shareResponse=await call(a,"/"+trip.id+"/shares","POST","erase-share-000001",{revisionId:trip.activeRevisionId,expiresAt:new Date(Date.now()+86400000).toISOString(),includeTimes:false});
 assert.equal(shareResponse.status,201);
 const shareResult=await shareResponse.json() as {share:{id:string};url:string};
 const share=shareResult.share.id;assert.equal((await fetch(shareResult.url)).status,200);
 const cloud={...request,input:trip.draft.input,cloudContext:{tripId:trip.id,expectedRowVersion:trip.rowVersion,baseRevisionId:trip.activeRevisionId}};
 const pending=await dto(await apiGeneration(a,cloud),202);
 const worker=new PostgresWorkerStore(config),claim=worker.claim();assert.ok(claim);assert.equal(claim.id,pending.id);
 // Earlier quota tests deliberately exhaust the synthetic daily limit. Reset only the test metric after they pass.
 sql("DELETE FROM private.quota_reservation_allocations x USING private.quota_reservations q WHERE x.reservation_id=q.id AND q.metric='mock_matrix_v1'; DELETE FROM private.quota_reservations WHERE metric='mock_matrix_v1'; DELETE FROM private.quota_buckets WHERE metric='mock_matrix_v1'");
 const ledger=new PostgresMockQuotaLedger(config,"a".repeat(64)),batch={jobId:claim.id,fence:claim.fence,batch:1,origins:1,destinations:1};
 const reserve=ledger.reserve(batch,0);assert.equal(reserve.kind,"reserved");
 const dispatched=ledger.reserve({...batch,batch:2},0);assert.equal(dispatched.kind,"reserved");
 if(dispatched.kind!=="reserved")throw Error("missing reservation");
 assert.equal(ledger.dispatch({...batch,batch:2},dispatched.id),true);
 // Two independent connections: mutation can happen before the fence or be rejected, never resurrect afterward.
 const patch={expectedRowVersion:trip.rowVersion,title:"Race",input:trip.draft.input};
 const raw=JSON.stringify(patch),hash=createHash("sha256").update(raw).digest("hex");
 const race="SET ROLE travel_planner_api; SELECT private.fixture_trip_command('"+ownerA+"',NULL,'patch','"+trip.id+"',NULL,'erase-race-00000001',decode('"+hash+"','hex'),convert_from(decode('"+Buffer.from(raw).toString("hex")+"','hex'),'UTF8')::jsonb,NULL,20)";
 const run=async(q:string)=>(await promisify(execFile)("psql",["-X","-qAt","-v","ON_ERROR_STOP=1","-d","travel_planner_test","-c",q],{encoding:"utf8",timeout:15000})).stdout.trim();
 const [begun,mutated]=await Promise.all([run(begin(a,ownerA)),run(race)]);
 assert.equal(begun,"pending");assert.ok(["ok","missing"].includes(JSON.parse(mutated).kind),mutated);
 assert.equal((await api(a,"mock-account")).status,401);assert.equal((await api(other,"mock-account")).status,401);
 assert.equal((await call(a,"")).status,401);assert.equal((await erase(other)).status,401);
 assert.equal((await call(b,"/"+bTrip.id)).status,200);
 assert.equal((await api(a,"mock-account/erase-status")).status,200);
 assert.equal(sql("SELECT revoked_at IS NOT NULL FROM private.share_links WHERE id='"+share+"'"),"t");
 assert.equal((await fetch(shareResult.url)).status,404);
 assert.equal(worker.renew(claim),false);assert.equal(worker.finish(claim,null,"WORKER_FAILURE"),false);
 assert.equal((await api(a,"mock-account","POST",{account:"a",code:"123456"})).status,409);
 // Force a real second-transaction rollback; the already committed fence must remain.
 sql("CREATE FUNCTION public.fixture_erase_test_fault() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'synthetic test fault'; END $$; CREATE TRIGGER fixture_erase_test_fault BEFORE DELETE ON auth.users FOR EACH ROW WHEN (OLD.id='"+ownerA+"') EXECUTE FUNCTION public.fixture_erase_test_fault()");
 try {
   assert.equal((await erase(a)).status,503);
   assert.equal((await call(a,"")).status,401);
   assert.equal((await api(a,"mock-account/erase-status")).status,200);
 }finally{sql("DROP TRIGGER fixture_erase_test_fault ON auth.users; DROP FUNCTION public.fixture_erase_test_fault()");}
 const done=await erase(a);assert.equal(done.status,204);assert.equal(done.headers.get("cache-control"),"no-store");assert.ok(done.headers.get("set-cookie")?.includes("Max-Age=0"));
 assert.equal((await erase(a)).status,204);
 for(const table of ["public.trips","private.generation_jobs","private.share_links","private.fixture_trip_ops","private.operation_keys","private.fixture_account_sessions"])assert.equal(count(table,"owner_id",ownerA),"0",table);
 assert.equal(count("private.quota_reservations","actor_key","account:"+ownerA),"0");
 assert.equal(count("auth.users","id",ownerA),"0");
 assert.equal(sql("SELECT reserved_units::text||':'||consumed_units::text FROM private.quota_buckets WHERE metric='mock_matrix_v1' AND scope_type='global'"),"0:1");
 assert.equal(sql("SET ROLE authenticated; SET request.jwt.claim.sub='"+ownerA+"'; SELECT count(*) FROM public.trips"),"0");
 assert.equal((await call(b,"/"+bTrip.id)).status,200);assert.equal((await read(guest,g.id)).status,200);
 assert.equal((await api(a,"mock-account","POST",{account:"a",code:"123456"})).status,401);
 console.log("DB-18/API-24 independent mutation race, worker fence, share revoke, rollback, resumable deletion, isolation and no resurrection passed");
 assert.equal((await reauth(b)).status,204);assert.equal(sql(begin(b,ownerB)),"pending");
 assert.equal(worker.sweepErase(),1);assert.equal(count("auth.users","id",ownerB),"0");
 assert.equal((await erase(b)).status,204);
 sql("UPDATE private.fixture_account_erase SET expires_at=clock_timestamp()-interval '1 second'");
 assert.equal(worker.sweepErase(),0);assert.equal(sql("SELECT count(*) FROM private.fixture_account_erase"),"0");
 assert.equal((await erase(a)).status,401);
 console.log("Explicit recovery sweep and 24-hour tombstone expiry passed");
}
async function apiGeneration(h:H,q:GenerationRequest){return fetch(path,{method:"POST",headers:{...h,"content-type":"application/json","idempotency-key":"erase-cloud-job-0001"},body:JSON.stringify(q)});}
main().catch(e=>{console.error(e);process.exitCode=1;}).finally(stop);
