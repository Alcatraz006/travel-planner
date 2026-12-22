import assert from "node:assert/strict";
import {spawn,execFile,execFileSync,type ChildProcess} from "node:child_process";
import {createHash,randomBytes} from "node:crypto";
import {promisify} from "node:util";
import {setTimeout as delay} from "node:timers/promises";
import {fixture} from "../../../src/server/jobs/fixture";
import {canonicalRequest,generationSchema} from "../../../src/server/jobs/contracts";
import {localSocket} from "../../../src/server/jobs/postgres";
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
import {publicShareSchema,shareCreatedSchema,sharePageSchema,previewShare} from "../../../src/shared/contracts/share-fixture";
import {tripSchema,revisionSchema,tripPageSchema,revisionPageSchema} from "../../../src/shared/contracts/trip-fixture";
import type {TripCreate,RevisionAccept} from "../../../src/shared/contracts/generated";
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
async function main(){
 await start();
 const a=await login("a"),b=await login("b"),guest=await bootstrap(),other=await bootstrap();
 assert.equal((await fetch(tripsPath)).status,401);
 const mixed={...a,authorization:"Bearer invalid"};
 assert.equal((await call(mixed,"")).status,401);
 assert.equal((await call(mixed,"","POST","mixed-auth-key-0001",{})).status,401);
 assert.equal((await fetch(origin+"/api/v1/mock-account",{headers:mixed})).status,401);
 assert.equal((await fetch(origin+"/api/v1/mock-account",{method:"DELETE",headers:mixed})).status,401);
 assert.equal((await fetch(origin+"/api/v1/generations/50000000-0000-4000-8000-000000000001",{headers:mixed})).status,401);
 // Invalid mixed credentials must not revoke the legitimate cookie.
 assert.equal((await fetch(origin+"/api/v1/mock-account",{headers:a})).status,200);
 assert.equal((await call({...a,"x-mock-account":"0"},"","POST","missing-csrf-000001",{})).status,403);
 const g=await dto(await post(guest,"trip-guest-job-00001"),202);assert.equal(runProcess(),"finished");const ready=await dto(await read(guest,g.id),200);assert.ok(ready.result);
 const input:TripCreate={clientDraftId:"91000000-0000-4000-8000-000000000001",draft:{title:"Bali fixture",input:ready.result.input},generationId:g.id,partialAcknowledged:false};
 assert.equal((await call(a,"","POST","import-trip-000001",input)).status,404);
 assert.equal((await call(a,"","POST","import-trip-000001",input,other)).status,404);
 assert.equal((await call(a,"","POST","import-trip-000001",input,{...guest,"x-csrf-token":"bad"})).status,403);
 assert.equal((await call(a,"","POST","import-trip-000001",{...input,draft:{...input.draft,input:{...input.draft.input,days:2}}},guest)).status,409);
 const created=await call(a,"","POST","import-trip-000001",input,guest);assert.equal(created.status,201);
 const trip=tripSchema.parse(await created.json());assert.equal(trip.rowVersion,2);assert.equal(trip.activeRevision?.version,1);assert.equal(trip.status,"saved");
 assert.equal((await call(b,"/"+trip.id)).status,404);
 assert.equal((await call(b,"/"+trip.id,"DELETE","foreign-delete-001")).status,404);
 assert.equal((await call(b,"/"+trip.id+"/revisions")).status,404);
 assert.equal((await call(b,"","POST","import-trip-000002",input,guest)).status,409);
 const replay=await call(a,"","POST","import-trip-000001",input,guest);assert.equal(replay.status,200);assert.equal(replay.headers.get("x-idempotent-replay"),"true");assert.deepEqual(tripSchema.parse(await replay.json()),trip);
 const dup=await call(a,"","POST","import-trip-000003",input,guest);assert.equal(dup.status,200);assert.equal(tripSchema.parse(await dup.json()).id,trip.id);
 assert.equal((await call(a,"","POST","import-trip-000004",{...input,draft:{...input.draft,title:"Tidak menimpa"}},guest)).status,409);
 const first=trip.activeRevision!;assert.deepEqual(revisionSchema.parse(await (await call(a,"/"+trip.id+"/revisions/"+first.id)).json()),first);
 const list=tripPageSchema.parse(await (await call(a,"")).json());assert.ok(list.items.some(t=>t.id===trip.id));assert.equal(tripPageSchema.parse(await (await call(b,"")).json()).items.length,0);
 console.log("API-13/14 explicit live guest proof and exact input, ownership and idempotent import passed");
 // Patch must keep old immutable revision; stale CAS and replay.
 const sharePath="/"+trip.id+"/shares",shareBody={revisionId:first.id,expiresAt:new Date(Date.now()+86400000).toISOString(),includeTimes:false};
 assert.equal((await fetch(tripsPath+sharePath)).status,401);
 assert.equal((await call(b,sharePath,"POST","share-foreign-0001",shareBody)).status,404);
 assert.equal((await call({...a,origin:"https://invalid.example"},sharePath,"POST","share-origin-00001",shareBody)).status,403);
 assert.equal((await call(a,sharePath,"POST","share-null-000001",{...shareBody,expiresAt:null})).status,422);
 assert.equal((await call(a,sharePath,"POST","share-too-long-001",{...shareBody,expiresAt:new Date(Date.now()+8*86400000).toISOString()})).status,422);
 const createdShare=await call(a,sharePath,"POST","share-create-00001",shareBody);assert.equal(createdShare.status,201);
 const issued=shareCreatedSchema.parse(await createdShare.json());assert.ok(issued.url);const token=new URL(issued.url).pathname.split("/").pop()!;assert.equal(token.length,43);
 const publicPath=origin+"/api/v1/shares/"+token;
 const readPublic=async()=>{const r=await fetch(publicPath);assert.equal(r.status,200);assert.equal(r.headers.get("cache-control"),"no-store");assert.equal(r.headers.get("x-robots-tag"),"noindex, nofollow");assert.equal(r.headers.get("referrer-policy"),"no-referrer");return publicShareSchema.parse(await r.json());};
 const originalShare=await readPublic();assert.deepEqual(originalShare,previewShare(first,false));
 const html=await fetch(issued.url);assert.equal(html.status,200);assert.equal(html.headers.get("cache-control"),"no-store");assert.equal(html.headers.get("referrer-policy"),"no-referrer");assert.equal((await html.text()).includes(token),false);
 const shareReplay=await call(a,sharePath,"POST","share-create-00001",shareBody);assert.equal(shareReplay.status,200);assert.equal(shareReplay.headers.get("x-idempotent-replay"),"true");assert.equal(shareCreatedSchema.parse(await shareReplay.json()).url,null);
 assert.equal((await call(a,sharePath,"POST","share-create-00001",{...shareBody,includeTimes:true})).status,409);
 assert.equal((await call(b,sharePath)).status,404);
 const secondShare=await call(a,sharePath,"POST","share-create-00002",{...shareBody,includeTimes:true});assert.equal(secondShare.status,201);
 const timed=shareCreatedSchema.parse(await secondShare.json());assert.ok(timed.url);
 const timedApi=origin+"/api/v1/shares/"+new URL(timed.url).pathname.split("/").pop();
 assert.deepEqual(publicShareSchema.parse(await (await fetch(timedApi)).json()),previewShare(first,true));
 const page1=sharePageSchema.parse(await (await call(a,sharePath+"?limit=1")).json());assert.equal(page1.items.length,1);assert.ok(page1.nextCursor);const page2=sharePageSchema.parse(await (await call(a,sharePath+"?limit=1&cursor="+page1.nextCursor)).json());assert.equal(page2.items.length,1);assert.ok(page1.items[0].id!==page2.items[0].id);
 assert.equal(sql("SELECT encode(token_hash,'hex') FROM private.share_links WHERE id='"+issued.share.id+"'"),createHash("sha256").update(token).digest("hex"));
 assert.equal(sql("SELECT has_table_privilege('travel_planner_api','private.share_links','SELECT')"),"f");
 assert.equal(sql("SELECT has_function_privilege('anon','private.fixture_share_read(bytea)','EXECUTE')"),"f");
 sql("UPDATE private.share_links SET created_at=clock_timestamp()-interval '2 days',expires_at=clock_timestamp()-interval '1 day' WHERE id='"+timed.share.id+"'");
 assert.equal((await fetch(timedApi)).status,404);
 assert.equal((await call(b,sharePath+"/"+issued.share.id,"DELETE","share-revoke-foreign")).status,404);
 console.log("DB-16/API-21/22 share digest, metadata-only replay, expiry, owner isolation and whitelist passed");
 const patch={expectedRowVersion:trip.rowVersion,title:"Bali revisi",input:{...trip.draft.input,days:4}};
 const patchedResponse=await call(a,"/"+trip.id,"PATCH","patch-trip-000001",patch);assert.equal(patchedResponse.status,200);const patched=tripSchema.parse(await patchedResponse.json());
 assert.equal(patched.rowVersion,3);assert.equal(patched.activeRevisionId,first.id);
 assert.equal((await call(a,"/"+trip.id,"PATCH","patch-trip-000002",patch)).status,409);
 assert.deepEqual(tripSchema.parse(await (await call(a,"/"+trip.id,"PATCH","patch-trip-000001",patch)).json()),patched);
 const q:GenerationRequest={intent:"generate",input:patched.draft.input,edit:null,cloudContext:{tripId:trip.id,expectedRowVersion:patched.rowVersion,baseRevisionId:patched.activeRevisionId}};
 const createCloud=(h:H,key:string,body=q)=>fetch(path,{method:"POST",headers:{...h,"idempotency-key":key,"content-type":"application/json"},body:JSON.stringify(body)});
 const cloudRead=(h:H,id:string)=>fetch(path+"/"+id,{headers:h});
 assert.equal((await createCloud(b,"cloud-foreign-0001")).status,404);
 assert.equal((await createCloud(a,"cloud-stale-000001",{...q,cloudContext:{...q.cloudContext!,expectedRowVersion:2}})).status,409);
 const one=await dto(await createCloud(a,"cloud-job-00000001"),202),two=await dto(await createCloud(a,"cloud-job-00000002"),202);
 assert.deepEqual(one.cloudContext,q.cloudContext);assert.equal(runProcess(),"finished");assert.equal(runProcess(),"finished");
 assert.equal((await dto(await cloudRead(a,one.id),200)).status,"ready");assert.equal((await cloudRead(b,one.id)).status,404);
 const accep=(generationId:string):RevisionAccept=>({generationId,expectedRowVersion:patched.rowVersion,baseRevisionId:patched.activeRevisionId,partialAcknowledged:false});
 assert.equal((await call(b,"/"+trip.id+"/revisions","POST","foreign-accept-0001",accep(one.id))).status,404);
 assert.equal((await call(a,"/"+trip.id+"/revisions","POST","wrong-job-00000001",accep(g.id))).status,404);
 const race=await Promise.all([call(a,"/"+trip.id+"/revisions","POST","accept-race-000001",accep(one.id)),call(a,"/"+trip.id+"/revisions","POST","accept-race-000002",accep(two.id))]);
 assert.deepEqual(race.map(r=>r.status).sort(),[201,409]);const win=race.findIndex(r=>r.status===201),accepted=revisionSchema.parse(await race[win].json());
 assert.equal(accepted.version,2);assert.equal(accepted.baseRevisionId,first.id);
 const current=tripSchema.parse(await (await call(a,"/"+trip.id)).json());assert.equal(current.rowVersion,4);assert.equal(current.activeRevisionId,accepted.id);
 const persisted=await call(a,"/"+trip.id+"/revisions","POST",win===0?"accept-race-000001":"accept-race-000002",accep(win===0?one.id:two.id));assert.equal(persisted.status,200);assert.deepEqual(revisionSchema.parse(await persisted.json()),accepted);
 assert.deepEqual(await readPublic(),originalShare);
 // Current source withdrawal disables all further recipient reads; restore only synthetic test source.
 sql("UPDATE private.data_sources SET review_status='withdrawn' WHERE id='10000000-0000-4000-8000-000000000001'");
 assert.equal((await fetch(publicPath)).status,404);
 sql("UPDATE private.data_sources SET review_status='pending' WHERE id='10000000-0000-4000-8000-000000000001'");
 assert.deepEqual(await readPublic(),originalShare);
 assert.equal((await call(a,sharePath+"/"+issued.share.id,"DELETE","share-revoke-00001")).status,204);
 assert.equal((await call(a,sharePath+"/"+issued.share.id,"DELETE","share-revoke-00001")).status,204);
 assert.equal((await fetch(publicPath)).status,404);assert.equal((await fetch(issued.url)).status,404);
 assert.equal(revisionPageSchema.parse(await (await call(a,"/"+trip.id+"/revisions?limit=1")).json()).items.length,1);
 assert.deepEqual(revisionSchema.parse(await (await call(a,"/"+trip.id+"/revisions/"+first.id)).json()),first);
 assert.equal(sql("SELECT count(*) FROM public.itinerary_revisions WHERE trip_id='"+trip.id+"'"),"2");
 // Forced direct malformed proposal (trusted worker simulation) cannot pass acceptance accounting.
 assert.equal(sql("SELECT has_function_privilege('travel_planner_worker','private.fixture_trip_command(uuid,uuid,text,uuid,uuid,text,bytea,jsonb,uuid,integer)','EXECUTE')"),"f");
 assert.equal(sql("SELECT has_function_privilege('anon','private.fixture_trip_command(uuid,uuid,text,uuid,uuid,text,bytea,jsonb,uuid,integer)','EXECUTE')"),"f");
 assert.equal(sql("SELECT has_table_privilege('travel_planner_api','private.fixture_revision_payloads','SELECT')"),"f");
 console.log("API-15/17 DB-08 ENG-28 cloud admission context and concurrent CAS, immutable revisions, replay, owner isolation passed");
 // Actual independent psql connections race on the next row version (not only HTTP event-loop concurrency).
 const q2={...q,input:current.draft.input,cloudContext:{tripId:trip.id,expectedRowVersion:current.rowVersion,baseRevisionId:current.activeRevisionId}};
 const exp=await dto(await createCloud(a,"cloud-expired-00001",q2),202);assert.equal(runProcess(),"finished");
 sql("UPDATE private.generation_jobs SET created_at=clock_timestamp()-interval '3 minutes',deadline_at=clock_timestamp()-interval '2 minutes',expires_at=clock_timestamp()-interval '1 minute' WHERE id='"+exp.id+"'");
 const contextAccept=(generationId:string)=>({generationId,expectedRowVersion:current.rowVersion,baseRevisionId:current.activeRevisionId,partialAcknowledged:false});
 assert.equal((await call(a,"/"+trip.id+"/revisions","POST","expired-accept-00001",contextAccept(exp.id))).status,410);
 const c1=await dto(await createCloud(a,"cloud-race-next-0001",q2),202),c2=await dto(await createCloud(a,"cloud-race-next-0002",q2),202);assert.equal(runProcess(),"finished");assert.equal(runProcess(),"finished");
 const raceSql=async(gid:string,key:string)=>{
   const body=JSON.stringify(contextAccept(gid)),hash=createHash("sha256").update(body).digest("hex");
   // All interpolated values are fixture UUIDs, constant safe key or generated hex.
   const q="SET ROLE travel_planner_api; SELECT private.fixture_trip_command('60000000-0000-4000-8000-000000000001',NULL,'accept','"+trip.id+"',NULL,'"+key+"',decode('"+hash+"','hex'),convert_from(decode('"+Buffer.from(body).toString("hex")+"','hex'),'UTF8')::jsonb,NULL,20)";
   const out=await promisify(execFile)("psql",["-X","-qAt","-v","ON_ERROR_STOP=1","-d","travel_planner_test","-c",q],{encoding:"utf8",timeout:15000});
   return JSON.parse(out.stdout.trim()).kind as string;
 };
 const independent=await Promise.all([raceSql(c1.id,"db-race-next-000001"),raceSql(c2.id,"db-race-next-000002")]);
 assert.deepEqual(independent.sort(),["conflict","created"]);
 assert.equal(sql("SELECT count(*) FROM public.itinerary_revisions WHERE trip_id='"+trip.id+"'"),"3");
 console.log("Independent PostgreSQL accept race exactly one winner; owned expired proposal 410 passed");

 // Partial and malformed proposal handling, no partial revision written on reject.
 const partialQ={...request,input:{...request.input,startPoint:null}};
 const pg=await dto(await post(guest,"partial-trip-000001",partialQ),202);assert.equal(runProcess(),"finished");const part=await dto(await read(guest,pg.id),200);assert.equal(part.status,"partial");assert.ok(part.result);
 const partialInput={...input,clientDraftId:"91000000-0000-4000-8000-000000000002",generationId:pg.id,draft:{title:"Partial",input:part.result.input}};
 assert.equal((await call(a,"","POST","partial-import-0001",partialInput,guest)).status,422);
 // A scheduled/unplaced duplicate and blocking warning are rejected in the database.
 sql("UPDATE private.generation_jobs SET result_proposal=jsonb_set(result_proposal,'{unplaced}',(result_proposal->'unplaced')||jsonb_build_array(result_proposal->'unplaced'->0)) WHERE id='"+pg.id+"'");
 assert.equal((await call(a,"","POST","partial-import-0002",{...partialInput,partialAcknowledged:true},guest)).status,422);
 sql("UPDATE private.generation_jobs SET result_proposal='"+JSON.stringify(part.result).replaceAll("'","''")+"'::jsonb WHERE id='"+pg.id+"'");
 sql("UPDATE private.generation_jobs SET result_proposal=jsonb_set(result_proposal,'{warnings}',result_proposal->'warnings'||jsonb_build_array(jsonb_build_object('severity','blocking'))) WHERE id='"+pg.id+"'");
 assert.equal((await call(a,"","POST","partial-import-0003",{...partialInput,partialAcknowledged:true},guest)).status,422);
 sql("UPDATE private.generation_jobs SET result_proposal='"+JSON.stringify(part.result).replaceAll("'","''")+"'::jsonb WHERE id='"+pg.id+"'");
 const partial=await call(a,"","POST","partial-import-0004",{...partialInput,partialAcknowledged:true},guest);assert.equal(partial.status,201);
 assert.equal(tripSchema.parse(await partial.json()).activeRevision?.partialAcknowledged,true);
 console.log("API-18 DB-06 partial acknowledgement, duplicate accounting and blocking warnings passed");
 const activeLink=await call(a,sharePath,"POST","share-create-00003",{...shareBody,revisionId:accepted.id});assert.equal(activeLink.status,201);const activeUrl=shareCreatedSchema.parse(await activeLink.json()).url!;
 assert.equal((await fetch(activeUrl)).status,200);
 // Deletion cascades revisions/jobs and removes replay snapshots, keeps minimal tombstone.
 assert.equal((await call(a,"/"+trip.id,"DELETE","delete-trip-000001")).status,204);
 assert.equal((await fetch(activeUrl)).status,404);
 const deleted=await call(a,"/"+trip.id,"DELETE","delete-trip-000001");assert.equal(deleted.status,204);assert.equal(deleted.headers.get("x-idempotent-replay"),"true");
 assert.equal((await call(a,"/"+trip.id)).status,404);
 assert.equal((await call(a,"","POST","import-trip-000001",input,guest)).status,404);
 assert.equal(sql("SELECT count(*) FROM public.itinerary_revisions WHERE trip_id='"+trip.id+"'"),"0");
 assert.equal(sql("SELECT count(*) FROM private.generation_jobs WHERE trip_id='"+trip.id+"'"),"0");
 assert.equal(sql("SELECT count(*) FROM private.fixture_trip_ops WHERE target_id='"+trip.id+"' AND response IS NOT NULL"),"0");
 console.log("Owner delete, cascaded immutable payloads and minimal tombstone passed");
}
main().catch(e=>{console.error(e);process.exitCode=1;}).finally(stop);
