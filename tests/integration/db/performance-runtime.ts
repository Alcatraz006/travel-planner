import assert from "node:assert/strict";
import {spawn,execFile,execFileSync,type ChildProcess} from "node:child_process";
import {randomBytes,randomUUID} from "node:crypto";
import {promisify} from "node:util";
import {setTimeout as delay} from "node:timers/promises";
import {fixture} from "../../../src/server/jobs/fixture";
import {canonicalRequest,generationSchema} from "../../../src/server/jobs/contracts";
import {localSocket} from "../../../src/server/jobs/postgres";
import type {GenerationRequest,Generation} from "../../../src/shared/contracts/generated";
const config=localSocket(process.env.PGHOST??"",Number(process.env.PGPORT));
const request:GenerationRequest=canonicalRequest({intent:"generate",input:fixture().input,cloudContext:null,edit:null});
const port=4322,origin="http://127.0.0.1:"+port,path=origin+"/api/v1/generations";
const env:NodeJS.ProcessEnv={...process.env,NODE_ENV:"development",NEXT_TELEMETRY_DISABLED:"1",AUTH_MODE:"local-mock",ROUTE_PROVIDER:"mock",APP_BASE_URL:origin,GENERATION_MODE:"local-fixture",CATALOG_MODE:"local-review",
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
async function runProcess(){
  return (await promisify(execFile)("node_modules/.bin/jiti",["src/worker/local.ts","--once"],{env,encoding:"utf8",timeout:35000,})).stdout.trim();
}
import {publicShareSchema} from "../../../src/shared/contracts/share-fixture";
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
import {accountable,requestFor} from "../../../src/features/generation/client";
import {join} from "node:path";
import {p95,passes,lanes} from "./performance-metrics";
const ownerA="60000000-0000-4000-8000-000000000001",ownerB="60000000-0000-4000-8000-000000000002";
const api=(h:H,suffix:string,method="GET",body?:unknown)=>fetch(origin+"/api/v1/"+suffix,{method,headers:{...h,...(body===undefined?{}:{"content-type":"application/json"})},body:body===undefined?undefined:JSON.stringify(body)});
async function search(){
 const r=await fetch(origin+"/api/v1/regions?q=bali",{signal:AbortSignal.timeout(10000)});
 assert.equal(r.status,200);
 const data=await r.json();assert.equal(data.items.length,1);assert.equal(data.items[0].name.toLowerCase(),"bali");assert.match(data.items[0].id,/^[a-f0-9-]{36}$/);
}
async function measure(count:number,concurrency:number,limit:number,action:(i:number)=>Promise<void>){
 const results=await lanes(count,concurrency,async i=>{
   const t=performance.now();try{await action(i);return {ms:performance.now()-t,ok:true};}catch(error){console.error("Load sample failed",i,error instanceof Error?error.stack?.split("\n").find(line=>line.includes("performance-runtime.ts"))?.trim():"unknown");return {ms:performance.now()-t,ok:false};}
 });
 console.log(JSON.stringify({count,concurrency,success:results.filter(r=>r.ok).length,p95Ms:Math.ceil(p95(results.map(r=>r.ms))),limitMs:limit}));
 // Result validation is included in each timed action. Fail hard on any integrity failure.
 assert.ok(passes(results,limit));assert.ok(results.every(r=>r.ok),"Technical success or integrity failure");
}
type Ready={guest:HeadersLocal; job:Generation};
const prepared:Ready[]=[];
async function generate(i:number){
 const guest=await bootstrap();
 const body=i%2===0?request:requestFor(request,"auto-interest");
 const queued=await dto(await post(guest,"performance-"+randomUUID(),body),202);
 assert.equal(queued.status,"queued");
 await runProcess();
 let job:Generation|undefined;
 for(let j=0;j<120;j++){job=await dto(await read(guest,queued.id),200);if(!["queued","running"].includes(job.status))break;await delay(100);}
 assert.ok(job?.result);assert.equal(job.status,"ready");assert.ok(accountable(job.result,body));assert.equal(job.result.dataMode,"fixture");assert.equal(job.result.input.mode,body.input.mode);
 prepared[i]={guest,job};
}
async function importTrip(h:H,x:Ready){
 assert.ok(x.job.result);
 const input:TripCreate={clientDraftId:randomUUID(),draft:{title:"Recovery fixture",input:x.job.result.input},generationId:x.job.id,partialAcknowledged:false};
 const r=await call(h,"","POST",randomUUID(),input,x.guest);assert.equal(r.status,201);return tripSchema.parse(await r.json());
}
async function share(h:H,trip:Awaited<ReturnType<typeof importTrip>>){
 const r=await call(h,"/"+trip.id+"/shares","POST",randomUUID(),{revisionId:trip.activeRevisionId,expiresAt:new Date(Date.now()+86400000).toISOString(),includeTimes:false});
 assert.equal(r.status,201);const s=await r.json() as {url:string;share:{id:string}};assert.equal((await fetch(s.url)).status,200);return s;
}
function inventory(){
 const tables=sql("SELECT format('%I.%I',schemaname,tablename) FROM pg_tables WHERE schemaname IN ('public','private','auth') ORDER BY 1").split("\n");
 assert.ok(tables.length>10);return tables.map(table=>[table,sql("SELECT count(*)::text || ':' || coalesce(md5(string_agg(md5(row_to_json(t)::text),'' ORDER BY md5(row_to_json(t)::text))),md5('')) FROM "+table+" t")]);
}
async function main(){
 await start();
 // Warm discovery separately; latency samples include HTTP and complete response validation.
 await search();
 await measure(30,1,3000,search);await measure(100,5,3000,search);
 assert.equal(prepared.length,0);
 await measure(10,2,30000,generate);
 assert.equal(new Set(prepared.map(x=>x.job.id)).size,10);
 const a=await login("a"),b=await login("b"),at=await importTrip(a,prepared[0]),bt=await importTrip(b,prepared[2]);
 const erased=await share(a,at),active=await share(b,bt),revoked=await share(b,bt);
 assert.equal((await call(b,"/"+bt.id+"/shares/"+revoked.share.id,"DELETE",randomUUID())).status,204);
 assert.equal((await api(a,"mock-account/reauth","POST",{code:"123456"})).status,204);
 assert.equal((await api(a,"account","DELETE",{confirm:true})).status,204);
 const publicPath=origin+"/api/v1/shares/"+new URL(active.url).pathname.split("/").pop();
 const check=async()=>{
   assert.equal((await fetch(revoked.url)).status,404);assert.equal((await fetch(erased.url)).status,404);
   assert.equal((await api(a,"mock-account","POST",{account:"a",code:"123456"})).status,401);
   assert.equal((await api(a,"mock-account")).status,401);
   assert.equal(sql("SELECT count(*) FROM auth.users WHERE id='"+ownerA+"'"),"0");
   assert.equal(sql("SELECT state FROM private.fixture_account_erase WHERE owner_id='"+ownerA+"'"),"done");
   assert.equal(sql("SELECT count(*) FROM auth.users WHERE id='"+ownerB+"'"),"1");
   const res=await call(b,"/"+bt.id);assert.equal(res.status,200);assert.deepEqual(tripSchema.parse(await res.json()),bt);
   const r=await fetch(publicPath);assert.equal(r.status,200);return publicShareSchema.parse(await r.json());
 };
 const projection=await check();await stop();
 // Ensure all fixture writers are stopped; no application or worker runs during this snapshot.
 assert.equal(sql("SELECT count(*) FROM pg_stat_activity WHERE datname=current_database() AND pid<>pg_backend_pid()"),"0");
 const before=inventory();
 const dump=join(config.socket,"recovery.dump");
 execFileSync("pg_dump",["--format=custom","--file",dump,"--dbname=travel_planner_test"],{timeout:60000});
 const t=performance.now();
 execFileSync("psql",["-X","-v","ON_ERROR_STOP=1","-d","postgres","-c","ALTER DATABASE travel_planner_test RENAME TO travel_planner_source_test"],{timeout:10000,stdio:"ignore"});
 execFileSync("createdb",["travel_planner_test"],{timeout:10000});
 execFileSync("pg_restore",["--exit-on-error","--dbname=travel_planner_test",dump],{timeout:120000,stdio:"ignore"});
 assert.deepEqual(inventory(),before);
 await start();assert.deepEqual(await check(),projection);await stop();
 assert.ok(performance.now()-t<=600000,"RTO breached");
 console.log(JSON.stringify({rpoLostRows:0,verifiedTables:before.length,rtoMs:Math.ceil(performance.now()-t),revokedAndErasedDenied:true,survivorVerified:true}));
}
main().catch(error=>{console.error("WP-09.04 performance or restore assertion failed",error instanceof Error?error.stack?.split("\n").find(line=>line.includes("performance-runtime.ts"))?.trim():"unknown");process.exitCode=1;}).finally(stop);
