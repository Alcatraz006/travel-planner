import {test,expect} from "@playwright/test";
import {fixture} from "../../src/server/jobs/fixture";
import {solveFixture} from "../../src/server/jobs/solver";
import type {Generation,GenerationRequest,Trip,Revision} from "../../src/shared/contracts/generated";
const input=fixture().input,id="91000000-0000-4000-8000-000000000001",rid="91000000-0000-4000-8000-000000000002",gid="91000000-0000-4000-8000-000000000003",stamp="2026-12-22T00:00:00Z";
test.setTimeout(90_000);
test("WP-08.02 mock account trip creation, CAS acceptance, reload and own deletion",async({page})=>{
 let account=false,trip:Trip|null=null,revision:Revision|null=null,job:Generation|null=null,accepts=0;
 await page.route("**/api/v1/mock-account",async r=>{const method=r.request().method();if(method==="POST"){account=true;return r.fulfill({json:{account:"a"}});}if(method==="DELETE"){account=false;return r.fulfill({status:204});}return account?r.fulfill({json:{account:"a"}}):r.fulfill({status:401,json:{}});});
 await page.route("**/api/v1/trips",async r=>{
   if(r.request().method()==="POST"){const b=r.request().postDataJSON();expect(b.generationId).toBeNull();trip={id,title:b.draft.title,regionId:input.regionId,status:"draft",rowVersion:1,activeRevisionId:null,updatedAt:stamp,draft:b.draft,activeRevision:null};return r.fulfill({status:201,json:trip});}
   return r.fulfill({json:{items:trip?[{id,title:trip.title,regionId:trip.regionId,status:trip.status,rowVersion:trip.rowVersion,activeRevisionId:trip.activeRevisionId,updatedAt:stamp}]:[],nextCursor:null}});
 });
 await page.route("**/api/v1/trips/"+id,async r=>{
   const method=r.request().method();if(method==="DELETE"){trip=null;revision=null;return r.fulfill({status:204});}
   if(method==="PATCH"){const b=r.request().postDataJSON();expect(b.expectedRowVersion).toBe(trip!.rowVersion);trip={...trip!,title:b.title,rowVersion:trip!.rowVersion+1,draft:{title:b.title,input:b.input}};}
   return r.fulfill({json:trip});
 });
 await page.route("**/api/v1/trips/"+id+"/revisions",async r=>{
   if(r.request().method()==="POST"){const b=r.request().postDataJSON();expect(b.expectedRowVersion).toBe(trip!.rowVersion);expect(b.generationId).toBe(gid);accepts++;revision={id:rid,tripId:id,version:1,baseRevisionId:null,acceptedAt:stamp,status:"ready",titleSnapshot:trip!.title,proposal:job!.result!,partialAcknowledged:false};trip={...trip!,status:"saved",activeRevisionId:rid,activeRevision:revision,rowVersion:trip!.rowVersion+1};return r.fulfill({status:201,json:revision});}
   return r.fulfill({json:{items:revision?[{id:rid,tripId:id,version:1,baseRevisionId:null,acceptedAt:stamp,status:"ready"}]:[],nextCursor:null}});
 });
 await page.route("**/api/v1/trips/"+id+"/revisions/"+rid,r=>r.fulfill({json:revision}));
 await page.route("**/api/v1/generations",r=>{
   const q=r.request().postDataJSON() as GenerationRequest;expect(q.cloudContext).toMatchObject({tripId:id,expectedRowVersion:2,baseRevisionId:null});
   const p=solveFixture({...q,cloudContext:null}).result!;job={id:gid,status:p.status,stage:null,createdAt:stamp,expiresAt:stamp,pollAfterMs:null,cancelRequested:false,result:p,errorCode:null,cloudContext:q.cloudContext};
   return r.fulfill({status:202,json:{...job,status:"queued",result:null,pollAfterMs:1000}});
 });
 await page.route("**/api/v1/generations/"+gid,r=>r.fulfill({json:job}));
 await page.goto("/trips");
 await page.getByLabel("Kode OTP fixture (123456)").fill("123456");
 await page.getByRole("button",{name:"Masuk akun fixture",exact:true}).click();
 await page.getByRole("button",{name:"Buat draf akun fixture"}).click();
 await expect(page.getByRole("heading",{name:"Kelola Bali — draf fixture"})).toBeVisible();
 await page.getByLabel("Judul perjalanan akun").fill("Bali test");
 await page.getByRole("button",{name:"Simpan perubahan draf akun"}).click();
 await expect(page.getByRole("heading",{name:"Kelola Bali test"})).toBeVisible();
 await page.getByRole("button",{name:"Buat proposal akun"}).click();
 await page.getByRole("button",{name:"Terima dan simpan revisi"}).click();
 await expect(page.getByText("Versi draf 3; revisi aktif 1")).toBeVisible();
 expect(accepts).toBe(1);
 await expect(page.getByRole("link",{name:"Buka visual revisi aktif"})).toHaveAttribute("href","/trips/"+id+"/visual");
 await page.reload();
 await page.getByRole("button",{name:"Buka Bali test"}).click();
 await page.getByRole("button",{name:"Buka revisi 1"}).click();
 await expect(page.getByRole("heading",{name:"Revisi 1 — Bali test"})).toBeVisible();
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 await page.getByRole("button",{name:"Hapus perjalanan akun",exact:true}).click();
 await page.getByRole("button",{name:"Ya, hapus perjalanan akun"}).click();
 await expect(page.getByText("Belum ada perjalanan akun fixture.")).toBeVisible();
});
