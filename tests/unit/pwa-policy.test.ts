import {describe,it,expect} from "vitest";
import {readFileSync} from "node:fs";
import {runInNewContext} from "node:vm";
import manifest from "../../src/app/manifest";
const origin="http://localhost",script=readFileSync("public/sw.js","utf8");
function harness(){
  const handlers=new Map<string,(event:Record<string,unknown>)=>void>(),stores=new Map<string,Map<string,Response>>(),network:Request[]=[];
  let offline=false,claims=0,skips=0;
  const caches={keys:async()=>[...stores.keys()],delete:async(key:string)=>stores.delete(key),open:async(key:string)=>{
    if(!stores.has(key))stores.set(key,new Map());const map=stores.get(key)!;
    return {put:async(request:Request,response:Response)=>{map.set(request.url,response);},match:async(url:string)=>map.get(url)?.clone()};
  }};
  const self={location:{origin},addEventListener:(name:string,cb:(e:Record<string,unknown>)=>void)=>handlers.set(name,cb),clients:{claim:async()=>{claims++;}},skipWaiting:()=>{skips++;}};
  async function fetchMock(request:Request){
    network.push(request);if(offline)throw Error("offline");
    const pathname=new URL(request.url).pathname;
    const mime=pathname.endsWith(".html")?"text/html":pathname.endsWith(".css")?"text/css":pathname.endsWith(".js")?"application/javascript":pathname.endsWith(".png")?"image/png":"application/json";
    // Native Response URL is read-only; fixture represents the exact response URL.
    const response=new Response(pathname,{headers:{"content-type":mime}});Object.defineProperty(response,"url",{value:request.url});return response;
  }
  runInNewContext(script,{self,caches,fetch:fetchMock,Request,Response,URL,Map,Promise,Error});
  async function lifecycle(name:string){let promise:Promise<unknown>|undefined;handlers.get(name)!({waitUntil:(p:Promise<unknown>)=>{promise=p;}});await promise;}
  async function request(path:string,mode="cors",method="GET"){
    const r=new Request(new URL(path,origin),{method});Object.defineProperty(r,"mode",{value:mode});let promise:Promise<Response>|undefined;handlers.get("fetch")!({request:r,respondWith:(p:Promise<Response>)=>{promise=p;}});return promise?await promise:null;
  }
  return {stores,network,caches,lifecycle,request,offline:()=>{offline=true;},metrics:()=>({claims,skips})};
}
describe("WP-09.01 offline shell policy",()=>{
  it("declares supported-size app and maskable PNG icons",()=>{
    const m=manifest();expect(m).toMatchObject({lang:"id",start_url:"/",scope:"/",display:"standalone"});
    for(const i of m.icons!){const bytes=readFileSync("public"+i.src);expect(bytes.subarray(0,8)).toEqual(Buffer.from([137,80,78,71,13,10,26,10]));expect(bytes.readUInt32BE(16)+"x"+bytes.readUInt32BE(20)).toBe(i.sizes);}
    expect(m.icons?.some(i=>i.purpose==="maskable"&&i.sizes==="512x512")).toBe(true);
  });
  it("precaches exact anonymous assets without forced update; activation deletes only own stale versions",async()=>{
    const h=harness();await h.caches.open("unrelated");await h.caches.open("travel-planner-shell-old");
    await h.lifecycle("install");expect(h.stores.get("travel-planner-shell-v1")?.size).toBe(7);
    expect(h.network.every(r=>r.credentials==="omit"&&r.redirect==="error")).toBe(true);
    expect(h.metrics()).toEqual({claims:0,skips:0});expect(h.stores.has("travel-planner-shell-old")).toBe(true);
    await h.lifecycle("activate");expect(h.stores.has("travel-planner-shell-old")).toBe(false);expect(h.stores.has("unrelated")).toBe(true);expect(h.metrics()).toEqual({claims:1,skips:0});
  });
  it("never writes dynamic responses, API, mutation, query variants, account, share or token paths into cache",async()=>{
    const h=harness();await h.lifecycle("install");
    const keys=Array.from(h.stores.get("travel-planner-shell-v1")!.keys());
    for(const path of ["/","/trips","/account","/auth","/share/"+"A".repeat(43),"/api/v1/trips","/api/v1/shares/"+"A".repeat(43),"/pwa/offline-v1.html?token=fixture","/trips?_rsc=fixture"])await h.request(path,"navigate");
    expect(await h.request("/api/v1/trips","cors","POST")).toBeNull();
    expect(await h.request("https://example.invalid/pwa/offline-v1.html")).toBeNull();
    expect(Array.from(h.stores.get("travel-planner-shell-v1")!.keys())).toEqual(keys);
    h.offline();expect(await (await h.request("/trips","navigate"))?.text()).toBe("/pwa/offline-v1.html");
    const privateResult=await h.request("/share/"+"A".repeat(43),"navigate");expect(privateResult?.status).toBe(503);expect(await privateResult?.text()).not.toContain("AAAA");
    await expect(h.request("/api/v1/trips")).rejects.toThrow("offline");
    expect(await (await h.request("/pwa/offline-v1.css"))?.text()).toBe("/pwa/offline-v1.css");
  });
});
