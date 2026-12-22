import {test,expect,type Page,type Locator} from "@playwright/test";
import {readFile} from "node:fs/promises";
import {fixture} from "../../src/server/jobs/fixture";
import {solveFixture} from "../../src/server/jobs/solver";
import {projectPreview} from "../../src/server/routes/preview";
import {previewShare} from "../../src/shared/contracts/share-fixture";
import {shareHtml} from "../../src/server/shares/html";
import type {Generation,GenerationRequest,Revision,ShareSummary,Trip} from "../../src/shared/contracts/generated";

const origin="http://127.0.0.1:4319",gid="95000000-0000-4000-8000-000000000001",tid="95000000-0000-4000-8000-000000000002",rid="95000000-0000-4000-8000-000000000003",sid="95000000-0000-4000-8000-000000000004";
const stamp="2026-12-22T00:00:00Z";
const token="Q".repeat(43);
const names=["Tanah Lot","Pura Uluwatu","Tari Kecak Uluwatu"];
const base:Generation={id:gid,status:"queued",stage:null,createdAt:stamp,expiresAt:"2026-12-22T01:00:00Z",pollAfterMs:1000,cancelRequested:false,errorCode:null,result:null,cloudContext:null};
test.use({trace:"off",reducedMotion:"reduce"});
test.setTimeout(120000);
const key=async(locator:Locator)=>{await expect(locator).toBeEnabled();await locator.press("Enter");};

/** Real browser layout and accessibility tree, not an assertion of manual screen-reader audio. */
async function audit(page:Page,label:string){
  await expect(page.getByRole("main")).toBeVisible();
  await expect(page.getByRole("heading",{level:1})).toHaveCount(1);
  const tree=await page.getByRole("main").ariaSnapshot();
  expect(tree,label).toContain("heading");
  const state=await page.evaluate(()=>{
    const main=document.querySelector("main")!;
    const visible=(el:Element)=>el.getClientRects().length>0&&getComputedStyle(el).visibility!=="hidden";
    const controls=[...main.querySelectorAll("button,input:not([type=hidden]),select,textarea,a[href]")].filter(visible);
    const unnamed=controls.filter(el=>!el.getAttribute("aria-label")&&!el.getAttribute("aria-labelledby")&&!el.textContent?.trim()&&!("labels" in el&&((el as HTMLInputElement).labels?.length??0)>0));
    return {lang:document.documentElement.lang,overflow:document.documentElement.scrollWidth-innerWidth,unnamed:unnamed.map(e=>e.tagName)};
  });
  expect(state,label).toEqual({lang:"id",overflow:expect.any(Number),unnamed:[]});
  expect(state.overflow,label).toBeLessThanOrEqual(1);
}

async function mockJourney(page:Page,mode:"manual"|"auto"){
  let job:Generation|null=null,trip:Trip|null=null,account=false,share:ShareSummary|null=null,imports=0,posts=0;
  await page.route("**/api/v1/guest-sessions",r=>r.fulfill({json:{scope:"guest",expiresAt:"2026-12-22T12:00:00.000Z",csrfToken:"synthetic-qa-csrf"}}));
  await page.route("**/api/v1/generations",async r=>{
    posts++;const req=r.request().postDataJSON() as GenerationRequest;
    expect(req.input.mode).toBe(mode);
    expect(req.input.selections).toEqual(mode==="manual"?fixture().input.selections:fixture().input.selections.slice(0,1));
    const solved=solveFixture(req);
    expect(solved.result).not.toBeNull();
    job={...base,status:solved.result!.status,result:solved.result,pollAfterMs:null};
    await r.fulfill({status:202,json:base});
  });
  await page.route("**/api/v1/generations/"+gid,r=>r.fulfill({json:job}));
  await page.route("**/api/v1/routes/preview",async r=>{
    const body=r.request().postDataJSON();expect(body.target).toEqual({kind:"proposal",generationId:gid});
    await r.fulfill({json:projectPreview(job!.result!,body.dayIndex)});
  });
  await page.route("**/api/v1/mock-account",r=>{
    if(r.request().method()==="POST"){account=true;return r.fulfill({json:{account:"a"}});}
    return account?r.fulfill({json:{account:"a"}}):r.fulfill({status:401,json:{}});
  });
  await page.route("**/api/v1/trips",r=>{
    if(r.request().method()==="POST"){
      expect(account).toBe(true);imports++;
      expect(r.request().headers()["x-csrf-token"]).toBe("synthetic-qa-csrf");
      const b=r.request().postDataJSON();expect(b.generationId).toBe(gid);expect(b.draft.input).toEqual(job!.result!.input);
      const p=job!.result!,draft=b.draft;
      const revision:Revision={id:rid,tripId:tid,version:1,baseRevisionId:null,acceptedAt:stamp,status:p.status,titleSnapshot:draft.title,proposal:p,partialAcknowledged:b.partialAcknowledged};
      trip={id:tid,title:draft.title,regionId:p.input.regionId,status:"saved",rowVersion:2,activeRevisionId:rid,updatedAt:stamp,draft,activeRevision:revision};
      return r.fulfill({status:201,json:trip});
    }
    return r.fulfill({json:{items:trip?[{id:tid,title:trip.title,regionId:trip.regionId,status:trip.status,rowVersion:trip.rowVersion,activeRevisionId:rid,updatedAt:stamp}]:[],nextCursor:null}});
  });
  await page.route("**/api/v1/trips/"+tid,r=>r.fulfill({json:trip}));
  await page.route("**/api/v1/trips/"+tid+"/revisions",r=>r.fulfill({json:{items:[{id:rid,tripId:tid,version:1,baseRevisionId:null,acceptedAt:stamp,status:trip!.activeRevision!.status}],nextCursor:null}}));
  await page.route("**/api/v1/trips/"+tid+"/shares",r=>{
    if(r.request().method()==="GET")return r.fulfill({json:{items:share?[share]:[],nextCursor:null}});
    const b=r.request().postDataJSON();expect(b.revisionId).toBe(rid);expect(b.includeTimes).toBe(false);
    share={id:sid,revisionId:rid,status:"active",createdAt:new Date().toISOString(),expiresAt:b.expiresAt};
    return r.fulfill({status:201,json:{share,url:origin+"/share/"+token,replayed:false}});
  });
  await page.route("**/api/v1/trips/"+tid+"/shares/"+sid,r=>{expect(r.request().method()).toBe("DELETE");share!.status="revoked";return r.fulfill({status:204});});
  return {job:()=>job!,trip:()=>trip!,share:()=>share,imports:()=>imports,posts:()=>posts};
}

for(const mode of ["manual","auto"] as const){
  test("WP-09.02 independent "+mode+" journey: search, local draft, mock proposal, route, import, PNG and recipient",async({page,context},testInfo)=>{
    const external:string[]=[];
    // Block unexpected remote HTTP requests even if a regression attempts one.
    await context.route(/https?:\/\//,r=>{if(new URL(r.request().url()).origin===origin)return r.fallback();external.push(new URL(r.request().url()).origin);return r.abort();});
    const api=await mockJourney(page,mode);
    await page.goto("/");
    await page.keyboard.press("Tab");
    await expect(page.getByRole("link",{name:"Lewati ke konten"})).toBeFocused();
    expect(await page.getByRole("link",{name:"Lewati ke konten"}).evaluate(el=>getComputedStyle(el).outlineStyle)).not.toBe("none");
    await page.keyboard.press("Enter");await expect(page.getByRole("main")).toBeFocused();
    await audit(page,"IA-01");
    await page.getByRole("textbox",{name:"Ke mana kamu ingin pergi?"}).fill("Bali");
    await key(page.getByRole("button",{name:"Cari wilayah"}));
    await expect(page.getByRole("link",{name:"Jelajahi Bali"})).toBeVisible();await audit(page,"IA-02");
    await key(page.getByRole("link",{name:"Jelajahi Bali"}));
    await expect(page.locator(".catalog-tile")).toHaveCount(6);await audit(page,"IA-03");
    await key(page.getByRole("link",{name:"Detail Tanah Lot"}));await expect(page.getByRole("heading",{name:"Tanah Lot",level:1})).toBeVisible();await audit(page,"IA-06");
    await key(page.getByRole("link",{name:"Kembali ke destinasi"}));
    await key(page.getByRole("button",{name:"Mulai atau lanjutkan draf"}));
    const method=page.getByRole("radio",{name:mode==="manual"?/Pilih sendiri/:/Buatkan untuk saya/});
    await method.focus();await page.keyboard.press("Space");await expect(method).toBeChecked();await audit(page,"IA-04");
    await key(page.getByRole("link",{name:"Pilih destinasi"}));
    await expect(page.getByRole("button",{name:"Simpan Tanah Lot",exact:true})).toBeVisible();await audit(page,"IA-05");
    if(mode==="manual"){
      for(const name of names){await key(page.getByRole("button",{name:"Simpan "+name,exact:true}));await expect(page.getByRole("button",{name:"Hapus "+name,exact:true})).toHaveAttribute("aria-pressed","true");}
    }
    await key(page.getByRole("link",{name:"Tinjau pilihan"}));await expect(page.getByRole("heading",{name:"Pilihan destinasi"})).toBeVisible();await audit(page,"IA-07");
    await key(page.getByRole("link",{name:"Lanjut ke preferensi"}));
    await page.getByLabel("Jumlah hari (1–7)").fill("3");
    if(mode==="auto")await page.getByRole("checkbox",{name:"Budaya"}).check();
    await key(page.getByRole("button",{name:"Simpan preferensi"}));await expect(page.getByText("Preferensi tersimpan di perangkat.")).toBeVisible();await audit(page,"IA-08");
    await expect(page.getByRole("button",{name:"Buat itinerary"})).toBeDisabled();
    await key(page.getByRole("link",{name:mode==="manual"?"Buka demo itinerary Bali":"Buka demo Plan for Me"}));
    await expect(page.getByRole("heading",{name:"Pilih skenario pengujian"})).toBeVisible();await audit(page,"IA-09");
    if(mode==="auto")await page.getByRole("radio",{name:/Tanah Lot wajib/}).check();
    await key(page.getByRole("button",{name:"Jalankan demo fixture"}));
    const heading=page.getByRole("heading",{name:"Itinerary Bali · 3 hari"});
    await expect(heading).toBeVisible({timeout:15000});await expect(heading).toBeFocused();await audit(page,"IA-10");
    const p=api.job().result!;expect(p.candidates.map(c=>c.destinationId).sort()).toEqual(fixture().input.selections.map(s=>s.destinationId).sort());
    expect(new Set([...p.days.flatMap(d=>d.items.map(i=>i.destinationId)),...p.unplaced.map(u=>u.destinationId)]).size).toBe(3);
    if(mode==="auto")await expect(page.getByRole("heading",{name:"Review rekomendasi"})).toBeVisible();
    await key(page.getByRole("button",{name:"Jadwal harian",exact:true}));
    for(const name of names)await expect(page.getByText(new RegExp("· "+name+"$"))).toBeVisible();
    await audit(page,"IA-11");
    await key(page.getByRole("button",{name:"Rute",exact:true}));
    const day=p.days.find(d=>d.items.length)!;
    await key(page.getByRole("navigation",{name:"Pilih hari rute"}).getByRole("button",{name:"Hari "+day.dayIndex,exact:true}));
    await key(page.getByRole("button",{name:"Muat pratinjau rute"}));
    await expect(page.getByRole("list",{name:"Urutan titik rute"}).getByRole("listitem")).toHaveCount(day.items.length+2);
    await expect(page.getByText(/Navigasi Google Maps tidak tersedia untuk data fixture/)).toBeVisible();
    await expect(page.locator("a[href*='google.com/maps']")).toHaveCount(0);await audit(page,"IA-12");
    await key(page.getByRole("button",{name:"Edit itinerary"}));
    await expect(page.locator(".editor-panel").getByLabel("Durasi Tanah Lot (menit)")).toBeVisible();await audit(page,"IA-13");
    await key(page.getByRole("button",{name:"Batalkan edit",exact:true}));
    await key(page.getByRole("button",{name:"Tinjau penyimpanan akun"}));
    await page.getByLabel("Kode OTP fixture (123456)").fill("123456");
    await key(page.getByRole("button",{name:"Masuk akun fixture",exact:true}));
    await expect(page.getByText("Masuk akun demo A")).toBeVisible();expect(api.imports()).toBe(0);
    if(p.status==="partial")await page.getByRole("checkbox",{name:/memahami hasil sebagian/i}).check();
    await key(page.getByRole("button",{name:"Konfirmasi impor fixture"}));
    await expect(page.getByText("Itinerary tersimpan pada akun fixture.")).toBeVisible();expect(api.imports()).toBe(1);
    await key(page.getByRole("link",{name:"Buka Perjalanan Saya"}));
    await key(page.getByRole("button",{name:"Buka "+api.trip().title,exact:true}));
    await expect(page.getByRole("heading",{name:"Revisi 1 — "+api.trip().title})).toBeVisible();await audit(page,"IA-15");
    await key(page.getByRole("link",{name:"Buka visual revisi aktif"}));
    const download=page.getByRole("button",{name:"Unduh PNG",exact:true});await expect(download).toBeEnabled();
    await expect(page.getByRole("img",{name:/Poster journal revisi 1/})).toBeVisible();await audit(page,"IA-14");
    const pending=page.waitForEvent("download");await key(download);const png=await readFile((await (await pending).path())!);
    expect(png.readUInt32BE(16)).toBe(1080);
    await page.locator("canvas").screenshot({path:testInfo.outputPath("fixture-"+mode+".png")});
    await page.goto("/trips");await key(page.getByRole("button",{name:"Buka "+api.trip().title,exact:true}));
    await key(page.getByRole("button",{name:"Kelola tautan berbagi"}));
    await expect(page.getByRole("button",{name:"Buat tautan fixture"})).toBeDisabled();
    await page.getByLabel("Saya telah memeriksa pratinjau").check();
    await key(page.getByRole("button",{name:"Buat tautan fixture"}));
    await expect(page.getByLabel("Tautan sekali tampil")).toBeVisible();await audit(page,"IA-19");
    const url=await page.getByLabel("Tautan sekali tampil").inputValue();
    const recipient=await context.newPage();
    // Actual production HTML renderer + client preview projection; API/DB behavior remains covered separately by Database #20.
    await recipient.route("**/share/"+token,r=>{const active=api.share()?.status==="active";return r.fulfill({status:active?200:404,contentType:"text/html",body:shareHtml(active?previewShare(api.trip().activeRevision!,false):null)});});
    await recipient.goto(url);await expect(recipient.getByRole("heading",{name:api.trip().title,level:1})).toBeVisible();await audit(recipient,"IA-18");
    for(const name of names)await expect(recipient.getByText(name,{exact:true})).toBeVisible();
    await expect(recipient.locator("script")).toHaveCount(0);
    await expect(recipient.getByRole("link",{name:"Buat perjalanan sendiri"})).toHaveAttribute("href","/explore");
    await key(page.getByRole("button",{name:"Cabut tautan",exact:true}));await key(page.getByRole("button",{name:"Ya, cabut tautan"}));
    await expect(page.getByText("Revisi 1 · Dicabut")).toBeVisible();
    await recipient.reload();await expect(recipient.getByRole("heading",{name:"Tautan tidak tersedia"})).toBeVisible();
    await recipient.close();
    expect(api.posts()).toBe(1);expect(external).toEqual([]);
  });
}

test("WP-09.02 auth and account accessibility, keyboard errors, contrast tokens",async({page})=>{
  await page.goto("/auth");
  await key(page.getByRole("button",{name:"Coba kirim kode demo"}));await audit(page,"IA-16");
  await page.getByLabel("Kode demo").fill("000000");await key(page.getByRole("button",{name:"Verifikasi kode demo"}));
  await expect(page.getByLabel("Kode demo")).toHaveAttribute("aria-invalid","true");
  await expect(page.getByText("Kode demo tidak cocok.")).toBeVisible();
  const ratios=await page.evaluate(()=>{
    // Tailwind may shorten hex or normalize colors. Resolve actual rendered sRGB
    // using the browser, rather than assuming the custom property is six-digit hex.
    const css=getComputedStyle(document.documentElement);
    const canvas=document.createElement("canvas");canvas.width=canvas.height=1;const ctx=canvas.getContext("2d")!;
    const luminance=(name:string)=>{
      const color=css.getPropertyValue("--color-"+name).trim();
      if(!CSS.supports("color",color))throw Error("Unsupported token "+name);
      ctx.clearRect(0,0,1,1);ctx.fillStyle=color;ctx.fillRect(0,0,1,1);
      const rgba=ctx.getImageData(0,0,1,1).data;
      if(rgba[3]!==255)throw Error("Nonopaque token "+name);
      const values=Array.from(rgba.slice(0,3),v=>v/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4);
      return .2126*values[0]+.7152*values[1]+.0722*values[2];
    };
    const ratio=(f:string,b:string)=>{const values=[luminance(f),luminance(b)].sort((a,b)=>b-a);return (values[0]+.05)/(values[1]+.05);};
    return Object.fromEntries(["ink","muted","primary","success","warning","error"].flatMap(f=>["surface","background","selected"].map(b=>[f+"/"+b,ratio(f,b)])));
  });
  for(const [pair,ratio] of Object.entries(ratios))expect(ratio,pair).toBeGreaterThanOrEqual(4.5);
  await page.route("**/api/v1/mock-account/erase-status",r=>r.fulfill({status:404,json:{}}));
  await page.route("**/api/v1/mock-account",r=>r.fulfill({json:{account:"a"}}));
  await page.goto("/account");await expect(page.getByRole("heading",{name:"Hapus akun fixture"})).toBeVisible();
  await audit(page,"IA-17");
  await expect(page.getByLabel("Kode verifikasi ulang fixture (123456)")).toBeVisible();
  await expect(page.getByRole("button",{name:"Hapus akun permanen"})).toHaveCount(0);
});
