import {test,expect,type Page} from "@playwright/test";
import {fixture} from "../../src/server/jobs/fixture";
import {solveFixture} from "../../src/server/jobs/solver";
import type {Generation,GenerationRequest} from "../../src/shared/contracts/generated";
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
