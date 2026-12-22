import assert from "node:assert/strict";
import {spawn,execFile,type ChildProcess} from "node:child_process";
import {randomBytes,randomUUID} from "node:crypto";
import {readFileSync} from "node:fs";
import {join} from "node:path";
import {createServer,request as tlsRequest} from "node:https";
import {request as upstream} from "node:http";
import {promisify} from "node:util";
import {setTimeout as delay} from "node:timers/promises";
import {localSocket} from "../../../src/server/jobs/postgres";
import {fixture} from "../../../src/server/jobs/fixture";
import {canonicalRequest,generationSchema} from "../../../src/server/jobs/contracts";
import {rehearsal} from "./release-plan";
const a=localSocket(process.env.RELEASE_SOCKET_A??"",rehearsal.environments[0].port);
const b=localSocket(process.env.RELEASE_SOCKET_B??"",rehearsal.environments[1].port);
assert.notEqual(a.socket,b.socket);
const keyA=randomBytes(32).toString("hex"),keyB=randomBytes(32).toString("hex");
assert.notEqual(keyA,keyB);
const port=rehearsal.upstreamPort,origin=rehearsal.origin,tlsPort=Number(new URL(origin).port);
const cert=readFileSync(join(a.socket,"tls.crt")),privateKey=readFileSync(join(a.socket,"tls.key"));
// Disposable loopback front door. This is not a deployable proxy configuration.
const proxy=createServer({cert,key:privateKey,minVersion:"TLSv1.2"},(req,res)=>{
 const out=upstream({hostname:"127.0.0.1",port,path:req.url,method:req.method,headers:req.headers},reply=>{
   res.writeHead(reply.statusCode??502,reply.headers);reply.pipe(res);
 });
 out.on("error",()=>{if(!res.headersSent)res.writeHead(502);res.end();});req.pipe(out);
});
type H=Record<string,string>;
function call(path:string,method="GET",headers:H={},payload?:unknown){
 return new Promise<{status:number;headers:import("node:http").IncomingHttpHeaders;body:unknown}>((resolve,reject)=>{
   const body=payload===undefined?undefined:JSON.stringify(payload);
   const r=tlsRequest(origin+path,{ca:cert,rejectUnauthorized:true,method,headers:{...headers,...(body?{"content-type":"application/json","content-length":String(Buffer.byteLength(body))}:{})},timeout:15000},response=>{
     const chunks:Buffer[]=[];response.on("data",chunk=>chunks.push(chunk));response.on("error",reject);response.on("end",()=>{
       const raw=Buffer.concat(chunks).toString();let parsed:unknown=raw;try{parsed=JSON.parse(raw);}catch{}resolve({status:response.statusCode??0,headers:response.headers,body:parsed});
     });
   });
   r.on("timeout",()=>r.destroy(Error("Loopback timeout")));r.on("error",reject);r.end(body);
 });
}
let server:ChildProcess|undefined;
function config(socket:typeof a,key:string,enabled:boolean,production=false):NodeJS.ProcessEnv{
 return {...process.env,NODE_ENV:production?"production":"development",NEXT_TELEMETRY_DISABLED:"1",APP_BASE_URL:origin,
   ...(enabled?{AUTH_MODE:"local-mock",GENERATION_MODE:"local-fixture",CATALOG_MODE:"local-review",PWA_MODE:"local-mock",ROUTE_PROVIDER:"mock"}:rehearsal.productionLikeFlags),
   GENERATION_DB_SOCKET:socket.socket,GENERATION_DB_PORT:String(socket.port),GENERATION_CSRF_KEY:key};
}
async function start(env:NodeJS.ProcessEnv,expected:number){
 server=spawn("node_modules/.bin/next",[env.NODE_ENV==="production"?"start":"dev","--hostname","127.0.0.1","--port",String(port)],{env,stdio:"ignore",detached:true});
 for(let i=0;i<120;i++){
   if(server.exitCode!==null)throw Error("Loopback app exited");
   try{if((await call("/api/v1/regions?q=bali")).status===expected)return;}catch{}
   await delay(500);
 }
 throw Error("Loopback app did not become ready");
}
async function stop(){
 const p=server;server=undefined;if(!p)return;
 if(p.pid&&p.exitCode===null){try{process.kill(-p.pid,"SIGTERM");}catch{}}
 await Promise.race([new Promise<void>(resolve=>{if(p.exitCode!==null)resolve();else p.once("exit",()=>resolve());}),delay(4000)]);
 if(p.pid&&p.exitCode===null){try{process.kill(-p.pid,"SIGKILL");}catch{} await new Promise<void>(resolve=>p.once("exit",()=>resolve()));}
}
async function guest():Promise<H>{
 const r=await call("/api/v1/guest-sessions","POST",{origin});
 assert.equal(r.status,201);const cookie=r.headers["set-cookie"]?.[0]?.split(";")[0];assert.ok(cookie);
 const dto=r.body as {csrfToken:string};assert.equal(typeof dto.csrfToken,"string");
 return {origin,cookie,"x-csrf-token":dto.csrfToken};
}
const req=canonicalRequest({intent:"generate",input:fixture().input,cloudContext:null,edit:null});
const gen="/api/v1/generations";
const submit=(h:H)=>call(gen,"POST",{...h,"idempotency-key":randomUUID()},req);
async function closed(h:H,id:string){
 const cases:[string,string,unknown?][]=[["GET","/api/v1/regions?q=bali"],["POST","/api/v1/guest-sessions"],["POST",gen,req],["GET",gen+"/"+id],
   ["POST",gen+"/"+id+"/cancel"],["POST","/api/v1/mock-account",{account:"a",code:"123456"}],["GET","/api/v1/trips"],["DELETE","/api/v1/account",{confirm:true}],
   ["POST","/api/v1/routes/preview",{}],["POST","/api/v1/points/resolve",{}]];
 for(const [method,path,body] of cases){const r=await call(path,method,{...h,"x-mock-account":"1","idempotency-key":randomUUID()},body);
   assert.equal(r.status,503,path);assert.equal(r.headers["cache-control"],"no-store");assert.equal(r.headers["set-cookie"],undefined);
 }
 const shared=await call("/api/v1/shares/"+"A".repeat(43));assert.equal(shared.status,404);assert.equal(shared.headers["cache-control"],"no-store");
}
async function main(){
 await new Promise<void>((resolve,reject)=>{proxy.once("error",reject);proxy.listen(tlsPort,"127.0.0.1",resolve);});
 const activeA=config(a,keyA,true),activeB=config(b,keyB,true),disabled=config(a,keyA,false);
 await start(activeA,200);
 const guestA=await guest(),admitted=await submit(guestA);assert.equal(admitted.status,202);
 const id=generationSchema.parse(admitted.body).id;
 assert.equal(generationSchema.parse((await call(gen+"/"+id,"GET",guestA)).body).status,"queued");
 await stop();
 await start(activeB,200);
 const foreign=await call(gen+"/"+id,"GET",guestA);assert.ok([401,404].includes(foreign.status));const guestB=await guest();
 assert.equal((await submit({...guestB,"x-csrf-token":guestA["x-csrf-token"]})).status,403);
 assert.equal((await call(gen+"/"+id,"GET",guestB)).status,404);
 await stop();
 console.log("Two independent socket clusters and distinct in-memory synthetic CSRF keys: foreign session/job and mismatched CSRF denied; trusted loopback HTTPS passed.");
 await start(disabled,503);await closed(guestA,id);
 await assert.rejects(promisify(execFile)("node_modules/.bin/jiti",["src/worker/local.ts","--once"],{env:disabled,timeout:10000}),"Disabled fixture worker must refuse startup");
 await stop();await start(activeA,200);
 assert.equal(generationSchema.parse((await call(gen+"/"+id,"GET",guestA)).body).status,"queued");
 const cancelled=await call(gen+"/"+id+"/cancel","POST",guestA);assert.equal(cancelled.status,200);assert.equal(generationSchema.parse(cancelled.body).status,"cancelled");
 await stop();
 console.log("Mock kill switch: 10 API operations, share and worker fail closed; re-enable preserves queued state; explicit cancellation succeeds.");
 await start(config(a,keyA,true,true),503);await closed(guestA,id);
 await assert.rejects(promisify(execFile)("node_modules/.bin/jiti",["src/worker/local.ts","--once"],{env:config(a,keyA,true,true),timeout:10000}));
 await stop();
 console.log("Production-mode guard (local build, deliberately enabled mock flags and valid disposable socket): 10 API operations, share and worker remain disabled.");
}
main().catch(e=>{const stack=e instanceof Error?e.stack?.split("\n").find(line=>line.includes("release-runtime.ts")):undefined;console.error("Mock release runtime assertion failed",stack);process.exitCode=1;}).finally(async()=>{await stop();proxy.closeAllConnections();proxy.close();});
