import {test,expect,type Page} from "@playwright/test";
import {fixture} from "../../src/server/jobs/fixture";
import {projectPreview} from "../../src/server/routes/preview";
import {solveFixture,solveFixtureEdit} from "../../src/server/jobs/solver";
import type {Generation,GenerationRequest} from "../../src/shared/contracts/generated";
import {requestFor} from "../../src/features/generation/client";
const region="/regions/4109bd10-491f-5206-bfd4-2cedc440d7dd";
const id="50000000-0000-4000-8000-000000000001";
const base:Generation={id,status:"queued",stage:null,createdAt:"2026-12-22T00:00:00Z",expiresAt:"2026-12-22T01:00:00Z",pollAfterMs:1000,cancelRequested:false,errorCode:null,result:null,cloudContext:null};
test.setTimeout(90_000);
async function open(page:Page){
  await page.goto(region);
  await page.getByRole("button",{name:"Mulai atau lanjutkan draf"}).click();
  await page.getByRole("radio",{name:/Pilih sendiri/}).click();
  await page.getByRole("link",{name:"Pilih destinasi"}).click();
  await page.getByRole("button",{name:"Simpan Tanah Lot",exact:true}).click();
  await page.getByRole("link",{name:"Tinjau pilihan"}).click();
  await page.getByRole("link",{name:"Lanjut ke preferensi"}).click();
  await page.getByLabel("Jumlah hari (1–7)").fill("2");
  await page.getByRole("button",{name:"Simpan preferensi"}).click();
  await expect(page.getByText("Preferensi tersimpan di perangkat.")).toBeVisible();
  await page.getByRole("link",{name:"Buka demo itinerary Bali"}).click();
  await expect(page.getByRole("heading",{name:"Pilih skenario pengujian"})).toBeVisible();
}
async function mocked(page:Page,mode:"ready"|"partial"|"retry"){
  let result:Generation|null=null,posts=0,polls=0,cancelled=false;
  const keys:string[]=[];
  await page.route("**/api/v1/guest-sessions",r=>r.fulfill({json:{scope:"guest",expiresAt:"2026-12-22T12:00:00.000Z",csrfToken:"test-token"}}));
  await page.route("**/api/v1/generations",async r=>{
    posts++;keys.push(r.request().headers()["idempotency-key"]);
    expect(r.request().headers()["x-csrf-token"]).toBe("test-token");
    const req=r.request().postDataJSON() as GenerationRequest;
    expect(req.input.selections).toEqual(fixture().input.selections);
    expect(req.input.days).toBe(3);
    if(mode==="retry"&&posts===1){await r.abort();return;}
    const p=solveFixture(req).result!;
    result={...base,status:p.status,pollAfterMs:null,result:p};
    await r.fulfill({status:202,json:base});
  });
  await page.route("**/api/v1/generations/"+id,async r=>{
    polls++;expect(r.request().method()).toBe("GET");
    await r.fulfill({json:cancelled?{...base,status:"cancelled",pollAfterMs:null}:mode==="retry"?{...base,status:"running",stage:"schedule"}:result});
  });
  await page.route("**/api/v1/generations/"+id+"/cancel",async r=>{
    expect(r.request().headers()["x-csrf-token"]).toBe("test-token");cancelled=true;
    await r.fulfill({json:{...base,status:"cancelled",pollAfterMs:null}});
  });
  return {keys,posts:()=>posts,polls:()=>polls};
}
test("Bali fixture summary, timeline, reload and original draft remain independent",async({page})=>{
  await open(page);const api=await mocked(page,"ready");
  await page.getByRole("button",{name:"Jalankan demo fixture"}).click();
  await expect(page.getByRole("heading",{name:"Itinerary Bali · 3 hari"})).toBeVisible();
  await expect(page.getByText("3 / 3")).toBeVisible();
  await expect(page.getByText("Belum diketahui",{exact:true})).toBeVisible();
  await page.getByRole("button",{name:"Jadwal harian",exact:true}).click();
  await expect(page.getByRole("heading",{name:"Hari 3"})).toBeVisible();
  await expect(page.getByText("Hari fleksibel — tidak ada aktivitas terjadwal.")).toBeVisible();
  for(const name of ["Tanah Lot","Pura Uluwatu","Tari Kecak Uluwatu"])await expect(page.getByText(new RegExp("· "+name+"$"))).toBeVisible();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  await page.reload();await expect(page.getByRole("heading",{name:"Itinerary Bali · 3 hari"})).toBeVisible();expect(api.posts()).toBe(1);expect(api.polls()).toBeGreaterThan(1);
  await page.getByRole("link",{name:"Kembali ke draf"}).click();await expect(page.getByLabel("Jumlah hari (1–7)")).toHaveValue("2");
});
test("partial correctly accounts unplaced and warns without claiming ETA",async({page})=>{
  await open(page);await mocked(page,"partial");
  await page.getByRole("radio",{name:/Titik awal tidak diketahui/}).click();
  await page.getByRole("button",{name:"Jalankan demo fixture"}).click();
  await expect(page.getByText(/Hasil demo sebagian/)).toBeVisible();
  await expect(page.getByRole("heading",{name:"Destinasi belum terjadwal (3)"})).toBeVisible();
  await expect(page.getByText("0 / 3")).toBeVisible();
});
test("ambiguous admission retries same key, cancellation confirmed and explicit retry creates new key",async({page})=>{
  await open(page);const api=await mocked(page,"retry");
  await page.getByRole("button",{name:"Jalankan demo fixture"}).click();
  await expect(page.getByRole("main").getByRole("alert")).toContainText("tidak dapat diverifikasi");
  await page.getByRole("button",{name:"Coba lagi permintaan yang sama"}).click();
  await expect(page.getByRole("heading",{name:"Proses generasi"})).toBeVisible();
  expect(api.keys[1]).toBe(api.keys[0]);
  await page.getByRole("button",{name:"Batalkan generasi"}).click();
  await expect(page.getByText("Generasi dibatalkan. Draf tetap tersimpan.")).toBeVisible();
  await page.getByRole("button",{name:"Jalankan ulang demo"}).click();
  await expect(page.getByRole("heading",{name:"Proses generasi"})).toBeVisible();
  expect(api.keys[2]).not.toBe(api.keys[1]);
});
test("failed and expired jobs do not auto-submit",async({page})=>{
  await open(page);
  let count=0;
  await page.route("**/api/v1/guest-sessions",r=>r.fulfill({json:{scope:"guest",expiresAt:"2026-12-22T12:00:00.000Z",csrfToken:"test-token"}}));
  await page.route("**/api/v1/generations",r=>{count++;return r.fulfill({json:base,status:202});});
  await page.route("**/api/v1/generations/"+id,r=>r.fulfill({json:{...base,status:"failed",pollAfterMs:null,errorCode:"WORKER_FAILURE"}}));
  await page.getByRole("button",{name:"Jalankan demo fixture"}).click();
  await expect(page.getByRole("main").getByRole("alert")).toContainText("Worker tidak dapat");
  await page.unroute("**/api/v1/generations/"+id);
  await page.route("**/api/v1/generations/"+id,r=>r.fulfill({status:410,json:{}}));
  await page.reload();
  await expect(page.getByRole("main").getByRole("alert")).toContainText("kedaluwarsa");
  expect(count).toBe(1);
});

async function openAuto(page:Page){
  await page.goto(region);
  await page.getByRole("button",{name:"Mulai atau lanjutkan draf"}).click();
  await page.getByRole("radio",{name:/Buatkan untuk saya/}).click();
  await page.getByRole("link",{name:"Pilih destinasi"}).click();
  await page.getByRole("link",{name:"Tinjau pilihan"}).click();
  await page.getByRole("link",{name:"Lanjut ke preferensi"}).click();
  await page.getByLabel("Jumlah hari (1–7)").fill("2");
  await page.getByRole("checkbox",{name:"Budaya"}).check();
  await page.getByRole("button",{name:"Simpan preferensi"}).click();
  await expect(page.getByText("Preferensi tersimpan di perangkat.")).toBeVisible();
  await page.getByRole("link",{name:"Buka demo Plan for Me"}).click();
  await expect(page.getByRole("heading",{name:"Pilih skenario pengujian"})).toBeVisible();
}
async function autoMock(page:Page){
  const jobs=new Map<string,Generation>(),requests:GenerationRequest[]=[],keys:string[]=[];
  await page.route("**/api/v1/guest-sessions",r=>r.fulfill({json:{scope:"guest",expiresAt:"2026-12-22T12:00:00.000Z",csrfToken:"test-token"}}));
  await page.route("**/api/v1/generations",async r=>{
    const q=r.request().postDataJSON() as GenerationRequest;requests.push(q);keys.push(r.request().headers()["idempotency-key"]);
    const p=solveFixture(q).result!;const jobId="50000000-0000-4000-8000-"+String(requests.length).padStart(12,"0");
    jobs.set(jobId,{...base,id:jobId,status:p.status,result:p,pollAfterMs:null});
    await r.fulfill({status:202,json:{...base,id:jobId}});
  });
  await page.route(/\/api\/v1\/generations\/[0-9a-f-]+$/,async r=>{
    expect(r.request().method()).toBe("GET");const job=jobs.get(r.request().url().split("/").at(-1)!);expect(job).toBeDefined();await r.fulfill({json:job});
  });
  return {requests,keys};
}
test("Plan for Me independent review, optional removal/regeneration, reload and method switch",async({page})=>{
  await openAuto(page);const api=await autoMock(page);
  await page.getByRole("radio",{name:/Tanah Lot wajib/}).click();
  await page.getByRole("button",{name:"Jalankan demo fixture"}).click();
  const review=page.locator("section.card").filter({has:page.getByRole("heading",{name:"Review rekomendasi"})});
  await expect(review.getByText("Tanah Lot · Wajib",{exact:true})).toBeVisible();
  await expect(review.getByText(/Sesuai minat fixture/)).toHaveCount(2);
  await expect(review.getByRole("button",{name:/Hapus Tanah Lot/})).toHaveCount(0);
  await review.getByRole("button",{name:"Hapus Pura Uluwatu dan buat ulang",exact:true}).click();
  await expect(review).toBeVisible();
  await expect(review.getByRole("button",{name:"Hapus Pura Uluwatu dan buat ulang",exact:true})).toHaveCount(0);
  await expect(review.getByText("Tanah Lot · Wajib",{exact:true})).toBeVisible();
  expect(api.requests).toHaveLength(2);expect(api.requests[0].input.mode).toBe("auto");
  expect(api.requests[0].input.selections).toHaveLength(1);expect(api.requests[1].input.excludedIds).toEqual([fixture().input.selections[1].destinationId]);expect(api.keys[0]).not.toBe(api.keys[1]);
  await page.reload();await expect(review).toBeVisible();expect(api.requests).toHaveLength(2);
  await page.getByRole("link",{name:"Kembali ke draf"}).click();
  await expect(page.getByLabel("Jumlah hari (1–7)")).toHaveValue("2");await expect(page.getByRole("checkbox",{name:"Budaya"})).toBeChecked();
  const method=page.url().replace(/\/setup$/,"/method");await page.goto(method);
  await page.getByRole("radio",{name:/Pilih sendiri/}).click();await expect(page.getByRole("radio",{name:/Pilih sendiri/})).toBeChecked();
  await page.goto(method.replace(/\/method$/,"/generating"));await expect(page.getByRole("radio",{name:"Bali tiga hari"})).toBeVisible();
  await page.goto(method);await page.getByRole("radio",{name:/Buatkan untuk saya/}).click();await expect(page.getByRole("radio",{name:/Buatkan untuk saya/})).toBeChecked();
  await page.goto(method.replace(/\/method$/,"/generating"));await expect(review).toBeVisible();expect(api.requests).toHaveLength(2);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
});
test("Plan for Me no match shows honest partial without selection or auto retry",async({page})=>{
  await openAuto(page);const api=await autoMock(page);
  await page.getByRole("radio",{name:"Minat tanpa destinasi cocok"}).click();
  await page.getByRole("button",{name:"Jalankan demo fixture"}).click();
  await expect(page.getByText("Tidak ada kandidat yang sesuai.")).toBeVisible();
  await expect(page.getByText("Perlu perhatian: Kandidat sesuai belum mencukupi",{exact:true})).toBeVisible();
  await expect(page.getByText(/Hasil demo sebagian/)).toBeVisible();
  expect(api.requests[0].input.selections).toEqual([]);
  expect(api.requests).toHaveLength(1);
});

test("WP-07.05 schematic order, explicit refresh, flexible day, offline and no provider requests",async({page,context})=>{
  await open(page);await mocked(page,"ready");
  const p=solveFixture({intent:"generate",input:fixture().input,cloudContext:null,edit:null}).result!;
  const day=p.days.find(d=>d.items.length)!,flex=p.days.find(d=>!d.items.length)!;
  const requests:string[]=[],external:string[]=[];
  page.on("request",r=>{if(!r.url().startsWith("http://127.0.0.1:4319/"))external.push(r.url());});
  await page.route("**/api/v1/routes/preview",async route=>{
    requests.push(route.request().headers()["idempotency-key"]);
    expect(route.request().headers()["x-csrf-token"]).toBe("test-token");
    expect(route.request().postDataJSON()).toEqual({target:{kind:"proposal",generationId:id},dayIndex:day.dayIndex});
    if(requests.length===3){await route.fulfill({status:429,json:{}});return;}
    await route.fulfill({json:projectPreview(p,day.dayIndex,requests.length===2?{dataMode:"fixture",edges:[]}:undefined)});
  });
  await page.getByRole("button",{name:"Jalankan demo fixture"}).click();
  await expect(page.getByRole("heading",{name:"Itinerary Bali · 3 hari"})).toBeVisible();
  await page.getByRole("button",{name:"Rute",exact:true}).click();
  const days=page.getByRole("navigation",{name:"Pilih hari rute"});
  await days.getByRole("button",{name:"Hari "+day.dayIndex,exact:true}).click();
  expect(requests).toHaveLength(0);
  await page.getByRole("button",{name:"Muat pratinjau rute"}).click();
  const list=page.getByRole("list",{name:"Urutan titik rute"});
  await expect(list.getByRole("listitem")).toHaveCount(day.items.length+2);
  const rendered=await list.locator("strong").allTextContents();
  expect(rendered.slice(1,-1)).toEqual(day.items.map(i=>p.candidates.find(c=>c.destinationId===i.destinationId)!.name));
  await expect(page.getByText("Navigasi Google Maps tidak tersedia untuk data fixture.",{exact:false})).toBeVisible();
  await expect(page.locator("a[href*='google.com/maps']")).toHaveCount(0);
  await expect(page.getByText(/Total durasi perjalanan fixture:/)).toBeVisible();
  await page.getByRole("button",{name:"Refresh rute"}).click();
  await expect(page.getByText("Total waktu tempuh belum diketahui.")).toBeVisible();
  expect(new Set(requests).size).toBe(2);
  await page.getByRole("button",{name:"Refresh rute"}).click();
  await expect(page.locator(".route-panel").getByRole("alert")).toContainText("Batas refresh");
  expect(requests).toHaveLength(3);
  await days.getByRole("button",{name:"Hari "+flex.dayIndex,exact:true}).click();
  await expect(page.getByText("Hari fleksibel — tidak perlu rute.")).toBeVisible();
  await expect(page.getByRole("button",{name:"Muat pratinjau rute"})).toHaveCount(0);
  await days.getByRole("button",{name:"Hari "+day.dayIndex,exact:true}).click();
  await context.setOffline(true);
  await expect(page.getByText(/Sedang offline/)).toBeVisible();
  await expect(page.getByRole("button",{name:"Muat pratinjau rute"})).toBeDisabled();
  await context.setOffline(false);
  await expect(page.getByRole("button",{name:"Muat pratinjau rute"})).toBeEnabled();
  expect(requests).toHaveLength(3);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  await page.reload();await expect(page.getByRole("heading",{name:"Itinerary Bali · 3 hari"})).toBeVisible();expect(requests).toHaveLength(3);
  expect(external).toEqual([]);
});

async function editMock(page:Page,source:NonNullable<Generation["result"]>,hold=false){
  const editId="50000000-0000-4000-8000-000000000099",requests:GenerationRequest[]=[];
  let response:Generation={...base,id:editId},cancellations=0;
  await page.route("**/api/v1/generations",async r=>{
    const q=r.request().postDataJSON() as GenerationRequest;
    if(q.intent!=="edit"){await r.fallback();return;}
    requests.push(q);expect(q.edit?.baseGenerationId).toBe(id);
    const solved=solveFixtureEdit(q,source);
    if(!hold)response={...base,id:editId,status:solved.result?.status??"failed",pollAfterMs:null,result:solved.result,errorCode:solved.error};
    await r.fulfill({status:202,json:{...base,id:editId}});
  });
  await page.route("**/api/v1/generations/"+editId,r=>r.fulfill({json:response}));
  await page.route("**/api/v1/generations/"+editId+"/cancel",r=>{
    cancellations++;response={...base,id:editId,status:"cancelled",pollAfterMs:null};return r.fulfill({json:response});
  });
  return {requests,cancellations:()=>cancellations};
}
const baselineRequest:GenerationRequest={intent:"generate",input:fixture().input,cloudContext:null,edit:null};
test("WP-08.01 exact duration and lock review, session acceptance and reload",async({page})=>{
  await open(page);await mocked(page,"ready");const api=await editMock(page,solveFixture(baselineRequest).result!);
  await page.getByRole("button",{name:"Jalankan demo fixture"}).click();
  await expect(page.getByRole("heading",{name:"Itinerary Bali · 3 hari"})).toBeVisible();
  await page.getByRole("button",{name:"Edit itinerary"}).press("Enter");
  const panel=page.locator(".editor-panel");
  await panel.getByLabel("Durasi Tanah Lot (menit)",{exact:true}).fill("15");
  await panel.getByRole("checkbox",{name:"Kunci Tanah Lot",exact:true}).check();
  await expect(panel.getByLabel("Mulai Tanah Lot",{exact:true})).toBeDisabled();
  await panel.getByRole("button",{name:"Buat pratinjau perubahan"}).click();
  await expect(panel.getByRole("heading",{name:"Review perubahan"})).toBeVisible();
  await expect(panel.getByText(/Tanah Lot: Durasi 120 → 15 menit/)).toBeVisible();
  await expect(page.getByText("270 menit",{exact:true})).toBeVisible();
  expect(api.requests).toHaveLength(1);
  await panel.getByRole("button",{name:"Gunakan pratinjau"}).click();
  await expect(page.getByText("165 menit",{exact:true})).toBeVisible();
  await expect(page.locator("p.status-label").filter({hasText:/Pratinjau digunakan pada sesi demo/})).toBeVisible();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  await page.reload();
  await expect(page.getByText("270 menit",{exact:true})).toBeVisible();
  expect(api.requests).toHaveLength(1);
});
test("WP-08.01 explicit required removal, auto candidate conversion and cancellation",async({page})=>{
  await openAuto(page);await autoMock(page);const api=await editMock(page,solveFixture(requestFor(baselineRequest,"auto-required")).result!,true);
  await page.getByRole("radio",{name:/Tanah Lot wajib/}).click();
  await page.getByRole("button",{name:"Jalankan demo fixture"}).click();
  await page.getByRole("button",{name:"Edit itinerary"}).click();
  const panel=page.locator(".editor-panel");
  await panel.getByRole("button",{name:"Hapus Tanah Lot",exact:true}).press("Enter");
  await panel.getByRole("button",{name:"Pertahankan"}).click();
  await expect(panel.getByRole("heading",{name:"Tanah Lot · Wajib"})).toBeVisible();
  await panel.getByRole("button",{name:"Hapus Tanah Lot",exact:true}).click();
  await panel.getByRole("button",{name:"Konfirmasi hapus Tanah Lot"}).click();
  await panel.getByRole("checkbox",{name:/Izinkan pengaturan ulang/}).check();
  await panel.getByRole("button",{name:"Buat pratinjau perubahan"}).click();
  await expect(panel.getByRole("button",{name:"Batalkan proses edit"})).toBeVisible();
  expect(api.requests[0].input.mode).toBe("manual");
  expect(api.requests[0].edit?.removeIds).toEqual([fixture().input.selections[0].destinationId]);
  await panel.getByRole("button",{name:"Batalkan proses edit"}).click();
  await expect(panel.getByText("Pratinjau dibatalkan. Jadwal awal tetap.")).toBeVisible();
  expect(api.cancellations()).toBe(1);
  await panel.getByRole("button",{name:"Batalkan edit",exact:true}).click();
  await expect(page.getByRole("heading",{name:"Review rekomendasi"})).toBeVisible();
  await expect(page.getByText("Tanah Lot · Wajib",{exact:true})).toBeVisible();
});
test("WP-08.01 incompatible exact time cannot be accepted",async({page})=>{
  await open(page);await mocked(page,"ready");await editMock(page,solveFixture(baselineRequest).result!);
  await page.getByRole("button",{name:"Jalankan demo fixture"}).click();
  await page.getByRole("button",{name:"Edit itinerary"}).click();
  const panel=page.locator(".editor-panel");
  await panel.getByLabel("Mulai Tanah Lot",{exact:true}).fill("09:00");
  await panel.getByRole("button",{name:"Buat pratinjau perubahan"}).click();
  await expect(panel.getByText(/Pratinjau ditolak — Konflik waktu atau kunci/)).toBeVisible();
  await expect(panel.getByRole("button",{name:"Gunakan pratinjau"})).toHaveCount(0);
  await panel.getByRole("button",{name:"Batalkan edit",exact:true}).click();
  await expect(page.getByText("270 menit",{exact:true})).toBeVisible();
});

test("WP-08.02 guest result explicit account import and login return",async({page})=>{
  await open(page);await mocked(page,"ready");
  let logged=false,imports=0;
  await page.route("**/api/v1/mock-account",async r=>{
    if(r.request().method()==="POST"){logged=true;return r.fulfill({json:{account:"a"}});}
    return logged?r.fulfill({json:{account:"a"}}):r.fulfill({status:401,json:{}});
  });
  await page.route("**/api/v1/trips",async r=>{
    expect(r.request().method()).toBe("POST");expect(r.request().headers()["x-csrf-token"]).toBe("test-token");expect(r.request().headers()["x-mock-account"]).toBe("1");
    imports++;const b=r.request().postDataJSON();expect(b.generationId).toBe(id);expect(b.draft.input).toEqual(fixture().input);
    const p=solveFixture(baselineRequest).result!,tripId="91000000-0000-4000-8000-000000000010",rid="91000000-0000-4000-8000-000000000011";
    const revision={id:rid,tripId,version:1,baseRevisionId:null,acceptedAt:base.createdAt,status:p.status,titleSnapshot:b.draft.title,proposal:p,partialAcknowledged:false};
    return r.fulfill({status:201,json:{id:tripId,title:b.draft.title,regionId:p.input.regionId,status:"saved",rowVersion:2,activeRevisionId:rid,updatedAt:base.createdAt,draft:b.draft,activeRevision:revision}});
  });
  await page.getByRole("button",{name:"Jalankan demo fixture"}).click();
  await page.getByRole("button",{name:"Tinjau penyimpanan akun"}).click();
  await page.getByLabel("Kode OTP fixture (123456)").fill("123456");
  await page.getByRole("button",{name:"Masuk akun fixture",exact:true}).click();
  await expect(page.getByText("Masuk akun demo A")).toBeVisible();
  expect(imports).toBe(0);
  await page.getByRole("button",{name:"Konfirmasi impor fixture"}).click();
  await expect(page.getByText("Itinerary tersimpan pada akun fixture.")).toBeVisible();
  expect(imports).toBe(1);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
});
