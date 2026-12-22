import {test,expect,type Page} from "@playwright/test";
import {readFile,writeFile,unlink} from "node:fs/promises";
import {randomUUID} from "node:crypto";
const region="/regions/4109bd10-491f-5206-bfd4-2cedc440d7dd";
const shellPaths=["/pwa/offline-v1.html","/pwa/offline-v1.css","/pwa/offline-v1.js","/pwa/icon-192-v1.png","/pwa/icon-512-v1.png","/pwa/icon-maskable-512-v1.png","/pwa/apple-touch-180-v1.png"].sort();
test.setTimeout(90000);
async function ready(page:Page){
  await page.goto("/");
  await expect(page.getByText("Pemulihan draf offline siap pada perangkat ini.")).toBeVisible();
  await expect.poll(()=>page.evaluate(()=>!!navigator.serviceWorker.controller)).toBe(true);
}
async function cachePaths(page:Page){
  return page.evaluate(async()=>{const names=await caches.keys(),shell=names.filter(n=>n.startsWith("travel-planner-shell-"));const paths=[];for(const name of shell)for(const key of await (await caches.open(name)).keys())paths.push(new URL(key.url).pathname);return {shell,paths:paths.sort()};});
}
test("WP-09.01 installability, offline cold recovery, network isolation and reconnect",async({page,context,request})=>{
  await ready(page);
  const manifest=await request.get("/manifest.webmanifest");expect(manifest.ok()).toBe(true);const m=await manifest.json();
  expect(m).toMatchObject({name:"Travel Planner",start_url:"/",scope:"/",display:"standalone",lang:"id"});
  expect(m.icons).toEqual(expect.arrayContaining([expect.objectContaining({sizes:"192x192",purpose:"any"}),expect.objectContaining({sizes:"512x512",purpose:"any"}),expect.objectContaining({sizes:"512x512",purpose:"maskable"})]));
  const cdp=await context.newCDPSession(page);
  const eligibility=await cdp.send("Page.getInstallabilityErrors");expect(eligibility.installabilityErrors).toEqual([]);
  await cdp.detach();
  expect(await cachePaths(page)).toEqual({shell:["travel-planner-shell-v1"],paths:shellPaths});
  await page.goto(region);
  await page.getByRole("button",{name:"Mulai atau lanjutkan draf"}).click();
  await expect(page).toHaveURL(/\/trips\/[0-9a-f-]+\/method$/);
  const methodUrl=page.url();
  await page.getByRole("radio",{name:/Pilih sendiri/}).click();
  await expect(page.getByText("Metode tersimpan di perangkat.")).toBeVisible();
  // Actual existing draft repo stores selection separately; seed only synthetic destination for coverage.
  const before=await page.evaluate(async()=>{
    const db=await new Promise<IDBDatabase>((resolve,reject)=>{const r=indexedDB.open("travel-planner-local",1);r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});
    return new Promise<unknown>((resolve,reject)=>{const tx=db.transaction("drafts","readwrite"),store=tx.objectStore("drafts"),get=store.getAll();let row:unknown;get.onsuccess=()=>{row={...get.result[0],selectedIds:["29bb84d7-007f-54ae-913a-3c4c35ba3920"]};store.put(row);};tx.oncomplete=()=>{db.close();resolve(row);};tx.onabort=()=>{db.close();reject(tx.error);};});
  });
  await context.setOffline(true);
  await expect(page.getByText(/Anda sedang offline/)).toBeVisible();
  await page.getByRole("radio",{name:/Buatkan untuk saya/}).click();
  await expect(page.getByText("Metode tersimpan di perangkat.")).toBeVisible();
  // Cold navigation, not just continued hydrated React state.
  await page.goto("/trips");
  await expect(page.getByRole("heading",{name:"Perjalanan offline"})).toBeVisible();
  await expect(page.getByText("Buatkan untuk saya · 1 destinasi dipilih")).toBeVisible();
  await expect(page.getByText("Lanjutkan saat online")).toHaveAttribute("aria-disabled","true");
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  expect(await page.evaluate(async()=>{try{await fetch("/api/v1/regions");return false;}catch{return true;}})).toBe(true);
  expect(await cachePaths(page)).toEqual({shell:["travel-planner-shell-v1"],paths:shellPaths});
  const second=await context.newPage();
  await second.goto("/share/"+"A".repeat(43));
  await expect(second.locator("body")).toContainText("Fitur ini memerlukan koneksi");
  await expect(second.getByRole("heading",{name:"Perjalanan offline"})).toHaveCount(0);
  await expect(second.locator("body")).not.toContainText("Buatkan untuk saya");
  await second.close();
  await context.setOffline(false);
  await expect(page.getByRole("link",{name:"Lanjutkan saat online"})).toHaveAttribute("href",new URL(methodUrl).pathname);
  await page.getByRole("link",{name:"Lanjutkan saat online"}).click();
  await expect(page.getByRole("radio",{name:/Buatkan untuk saya/})).toBeChecked();
  await expect(page.getByText("1 destinasi dipilih")).toBeVisible();
  const after=await page.evaluate(async()=>{const db=await new Promise<IDBDatabase>((resolve,reject)=>{const r=indexedDB.open("travel-planner-local",1);r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});return new Promise<unknown>((resolve,reject)=>{const tx=db.transaction("drafts","readonly"),r=tx.objectStore("drafts").getAll();tx.oncomplete=()=>{db.close();resolve(r.result[0]);};tx.onabort=()=>{db.close();reject(tx.error);};});});
  expect(after).toMatchObject({...before as Record<string,unknown>,mode:"auto",localVersion:Number((before as {localVersion:number}).localVersion)+1,updatedAt:expect.any(String)});
  // Online private endpoints and share page never enter the shell cache, either.
  await page.evaluate(async()=>{for(const url of ["/api/v1/regions","/api/v1/trips","/api/v1/shares/"+"A".repeat(43),"/share/"+"A".repeat(43)])await fetch(url,{cache:"no-store"});});
  expect(await cachePaths(page)).toEqual({shell:["travel-planner-shell-v1"],paths:shellPaths});
});
test("WP-09.01 worker update waits for old clients, preserves unrelated cache and local drafts",async({page,context},testInfo)=>{
  test.skip(testInfo.project.name!=="desktop-chromium","Lifecycle is browser-wide; cover once on desktop Chromium.");
  const file="sw-update-test-"+randomUUID()+".js",location="public/"+file;
  const script=await readFile("public/sw.js","utf8");
  await writeFile(location,script.replace('PREFIX+"v1"','PREFIX+"v2-test"'),{flag:"wx"});
  try{
    await ready(page);
    await page.goto(region);await page.getByRole("button",{name:"Mulai atau lanjutkan draf"}).click();
    await expect(page.getByText("Draf tersimpan di perangkat.",{exact:true})).toBeVisible();
    const method=page.url();
    await page.evaluate(async()=>{await caches.open("unrelated-test-cache");});
    const control=await page.evaluate(()=>navigator.serviceWorker.controller?.scriptURL);
    await page.evaluate(async file=>{await navigator.serviceWorker.register("/"+file,{scope:"/",updateViaCache:"none"});},file);
    await expect.poll(()=>page.evaluate(async()=>!!(await navigator.serviceWorker.getRegistration())?.waiting)).toBe(true);
    expect(await page.evaluate(()=>navigator.serviceWorker.controller?.scriptURL)).toBe(control);
    expect((await cachePaths(page)).shell.sort()).toEqual(["travel-planner-shell-v1","travel-planner-shell-v2-test"]);
    // Old client closes naturally, no skipWaiting or forced page reload.
    await page.close();
    // Activation is asynchronous. A probe that encounters the old worker must close,
    // otherwise it becomes another old controlled client and prevents activation.
    // Static shell avoids app registration of v1 again; no skipWaiting or reload.
    await expect.poll(async()=>{
      const probe=await context.newPage();
      try{
        await probe.goto("/pwa/offline-v1.html");
        return await probe.evaluate(()=>navigator.serviceWorker.controller?.scriptURL?.includes("sw-update-test-")??false);
      }finally{await probe.close();}
    },{timeout:20000,intervals:[500,1000,2000]}).toBe(true);
    const blank=await context.newPage();
    await blank.goto("/pwa/offline-v1.html");
    await expect.poll(()=>blank.evaluate(()=>navigator.serviceWorker.controller?.scriptURL?.includes("sw-update-test-")??false)).toBe(true);
    expect(await blank.evaluate(async()=>await caches.keys())).toEqual(expect.arrayContaining(["travel-planner-shell-v2-test","unrelated-test-cache"]));
    expect((await cachePaths(blank)).shell).toEqual(["travel-planner-shell-v2-test"]);
    await expect(blank.getByText("1 ringkasan draf tersedia.")).toBeVisible();
    await expect(blank.getByRole("link",{name:"Lanjutkan saat online"})).toHaveAttribute("href",new URL(method).pathname);
  }finally{await unlink(location);}
});
test("WP-09.01 empty and unrecognized local records are not created or migrated offline",async({page,context})=>{
  await ready(page);
  await context.setOffline(true);await page.goto("/trips");
  await expect(page.getByText("Belum ada ringkasan draf yang dapat dibuka.")).toBeVisible();
  expect(await page.evaluate(async()=> (await indexedDB.databases()).some(db=>db.name==="travel-planner-local"))).toBe(false);
  await context.setOffline(false);
  await page.goto(region);
  await page.getByRole("button",{name:"Mulai atau lanjutkan draf"}).click();
  await expect(page.getByText("Draf tersimpan di perangkat.",{exact:true})).toBeVisible();
  await page.evaluate(async()=>{const db=await new Promise<IDBDatabase>((resolve,reject)=>{const r=indexedDB.open("travel-planner-local",1);r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});await new Promise<void>((resolve,reject)=>{const tx=db.transaction("drafts","readwrite"),store=tx.objectStore("drafts"),g=store.getAll();g.onsuccess=()=>{store.put({...g.result[0],schemaVersion:99});};tx.oncomplete=()=>{db.close();resolve();};tx.onabort=()=>{db.close();reject(tx.error);};});});
  await context.setOffline(true);await page.goto("/trips");
  await expect(page.getByText(/1 draf perlu diperiksa saat online; data tidak diubah/)).toBeVisible();
  await expect(page.locator("article")).toHaveCount(0);
  const version=await page.evaluate(async()=>{const db=await new Promise<IDBDatabase>((resolve,reject)=>{const r=indexedDB.open("travel-planner-local",1);r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});return new Promise<number>((resolve,reject)=>{const tx=db.transaction("drafts","readonly"),g=tx.objectStore("drafts").getAll();tx.oncomplete=()=>{db.close();resolve(g.result[0].schemaVersion);};tx.onabort=()=>{db.close();reject(tx.error);};});});
  expect(version).toBe(99);
});
