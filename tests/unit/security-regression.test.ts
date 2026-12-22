import {describe,it,expect,vi} from "vitest";
import {BootstrapLimit,GuestIdentity,MemoryGuestStore} from "../../src/server/security/identity";
import {generationHandler} from "../../src/server/jobs/handler";
import {fixture} from "../../src/server/jobs/fixture";
import {previewHandler} from "../../src/server/routes/preview";
import {pointHandler} from "../../src/server/points/resolve";
import {shareHtml} from "../../src/server/shares/html";
import {previewShare} from "../../src/shared/contracts/share-fixture";
import {posterTrip} from "../fixtures/poster-trip";
import {localSocket} from "../../src/server/jobs/postgres";
import {BlockedGoogleProvider} from "../../src/server/providers/routes";

const origin="http://127.0.0.1:4319",id="50000000-0000-4000-8000-000000000001";
const marker="SYNTHETIC_PRIVATE_MARKER_WP0903";
function setup(){
 const identity=new GuestIdentity(new MemoryGuestStore(),new BootstrapLimit(),origin);
 const session=identity.bootstrap(new Headers({origin}));
 const headers={origin,cookie:session.cookie!.split(";")[0],"x-csrf-token":session.body.csrfToken,"content-type":"application/json","idempotency-key":"security-test-000001"};
 const req=(body:unknown,patch:Record<string,string>={})=>new Request(origin,{method:"POST",headers:{...headers,...patch},body:JSON.stringify(body)});
 return {identity,headers,req};
}
async function redacted(r:Response,expected:number){
 expect(r.status).toBe(expected);
 expect(r.headers.get("cache-control")).toBe("no-store");
 const raw=await r.text();
 expect(raw).not.toContain(marker);
 expect(JSON.parse(raw).error).toMatchObject({requestId:r.headers.get("x-request-id"),details:[]});
}
describe("WP-09.03 cross-cutting security regression",()=>{
 it("redacts upstream exception and rejects malformed credentials before storage",async()=>{
  const s=setup(),fail=vi.fn(()=>{throw Error(marker);});
  const handler=generationHandler({admit:fail,read:fail,cancel:fail},s.identity);
  const body={intent:"generate",input:fixture().input,cloudContext:null,edit:null};
  await redacted(await handler(s.req(body),"create"),503);
  expect(fail).toHaveBeenCalledTimes(1);
  await redacted(await handler(s.req(body,{authorization:"Bearer "+marker}),"create"),401);
  await redacted(await handler(s.req(body,{origin:"https://invalid.example"}),"create"),403);
  await redacted(await handler(s.req({...body,ownerId:id}),"create"),422);
  expect(fail).toHaveBeenCalledTimes(1);
 });
 it("invalid URL and oversized preview payload cannot reach repository",async()=>{
  const s=setup(),admitPreview=vi.fn(()=>{throw Error(marker);}),handle=previewHandler({admitPreview},s.identity);
  const target={kind:"proposal",generationId:id};
  await redacted(await handle(s.req({target:{...target,url:"https://invalid.example/"+marker},dayIndex:1})),422);
  await redacted(await handle(s.req({target,dayIndex:1,extra:"x".repeat(4096)})),413);
  expect(admitPreview).not.toHaveBeenCalled();
  await redacted(await handle(s.req({target,dayIndex:1})),503);
  expect(admitPreview).toHaveBeenCalledTimes(1);
 });
 it("point URL remains search text, not a fetch or arbitrary provider target",async()=>{
  const s=setup(),region={id,slug:"bali",name:"Bali",parentId:null,timeZone:"Asia/Makassar",countryCode:"ID" as const,supported:true,disambiguation:"fixture"};
  const repo={regions:()=>[region],venues:vi.fn(()=>[])};
  const network=vi.spyOn(globalThis,"fetch").mockRejectedValue(Error(marker));
  try{
   const r=await pointHandler(repo,s.identity)(s.req({regionId:id,query:"http://127.0.0.1/"+marker,allowLiveLookup:true}));
   expect(r.status).toBe(200);const raw=await r.text();expect(raw).not.toContain(marker);expect(raw).toContain("LIVE_LOOKUP_DISABLED");
   expect(repo.venues).toHaveBeenCalledWith(id);expect(network).not.toHaveBeenCalled();
   expect(new BlockedGoogleProvider().acquire()).toEqual({kind:"blocked",attempts:0});
  }finally{network.mockRestore();}
 });
 it("rejects non-disposable remote or relative database targets before invocation",()=>{
  for(const target of ["postgres://invalid.example/db","/tmp","relative/travel-planner-db.test","/tmp/travel-planner-db.nonexistent"]){
    expect(()=>localSocket(target,5432)).toThrow();
  }
 });
 it("recipient HTML escapes every user-facing text field and excludes private markers",()=>{
  const p=previewShare(posterTrip().activeRevision!,false)!;
  const injected='</strong><script>fixture</script>&"';
  p.title=injected;p.regionName=injected;p.notice=injected;p.days[0].items[0].name=injected;
  const html=shareHtml(p);
  expect(html).not.toContain("<script>");expect(html.match(/&lt;script&gt;/g)).toHaveLength(4);
  expect(html).not.toContain("PRIVATE_HOTEL_ADDRESS");expect(html).not.toContain("RAW_PROVIDER_SECRET");
 });
});
