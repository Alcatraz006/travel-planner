import { expect,test,type Page } from "@playwright/test";
const region="/regions/4109bd10-491f-5206-bfd4-2cedc440d7dd";
const selectedId="29bb84d7-007f-54ae-913a-3c4c35ba3920";
test.setTimeout(60_000);
async function start(page:Page){
  await page.goto(region);
  await page.getByRole("button",{name:"Mulai atau lanjutkan draf"}).click();
  await expect(page).toHaveURL(/\/trips\/[0-9a-f-]+\/method$/);
  await expect(page.getByRole("main").getByText("Draf tersimpan di perangkat.",{exact:true})).toBeVisible();
  return page.url();
}
async function seedSelection(page:Page,valid=true){
  // Test-only local test context; synthetic seed for regression coverage.
  return page.evaluate(async({selectedId,valid})=>{
    const db=await new Promise<IDBDatabase>((resolve,reject)=>{const r=indexedDB.open("travel-planner-local",1);r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});
    return new Promise<void>((resolve,reject)=>{
      const tx=db.transaction("drafts","readwrite");const store=tx.objectStore("drafts");const req=store.getAll();
      req.onsuccess=()=>{const row=req.result[0];store.put({...row,selectedIds:[selectedId],requiredIds:[selectedId],schemaVersion:valid?3:99});};
      tx.oncomplete=()=>{db.close();resolve();};tx.onabort=()=>{db.close();reject(tx.error);};
    });
  },{selectedId,valid});
}
test("stable UUID, refresh, offline switch, resume and explicit single clear",async({page,context})=>{
  const url=await start(page);
  await seedSelection(page);
  await page.reload();
  await expect(page.getByText("1 destinasi dipilih")).toBeVisible();
  await page.getByRole("radio",{name:/Pilih sendiri/}).click();
  await expect(page.getByText("Metode tersimpan di perangkat.")).toBeVisible();
  await context.setOffline(true);
  await page.getByRole("radio",{name:/Buatkan untuk saya/}).click();
  await expect(page.getByRole("radio",{name:/Buatkan untuk saya/})).toBeChecked();
  await expect(page.getByText("Metode tersimpan di perangkat.")).toBeVisible();
  await expect(page.getByText("1 destinasi dipilih")).toBeVisible();
  await context.setOffline(false);
  await page.reload();
  await expect(page.getByRole("radio",{name:/Buatkan untuk saya/})).toBeChecked();
  await expect(page.getByText("1 destinasi dipilih")).toBeVisible();
  await page.goto(region);
  await page.getByRole("button",{name:"Mulai atau lanjutkan draf"}).click();
  await expect(page).toHaveURL(url);
  await expect(page.getByRole("radio",{name:/Buatkan untuk saya/})).toBeChecked();
  await page.getByRole("link",{name:"Perjalanan Saya",exact:true}).click();
  await expect(page.getByRole("link",{name:"Lanjutkan draf"})).toHaveCount(1);
  await page.getByRole("button",{name:"Hapus draf",exact:true}).click();
  await page.getByRole("button",{name:"Batal",exact:true}).click();
  await expect(page.getByRole("link",{name:"Lanjutkan draf"})).toHaveCount(1);
  await page.getByRole("button",{name:"Hapus draf",exact:true}).click();
  await page.getByRole("button",{name:"Ya, hapus draf",exact:true}).click();
  await expect(page.getByRole("heading",{name:"Belum ada draf"})).toBeVisible();
  await page.goto(url);
  await expect(page.getByText("Draf tidak ditemukan pada perangkat ini.")).toBeVisible();
});
test("conflict between tabs and corrupt version retained until explicit clear",async({page,context})=>{
  const url=await start(page);
  const second=await context.newPage();
  await second.goto(url);
  await expect(second.getByText("Draf tersimpan di perangkat.",{exact:true})).toBeVisible();
  await page.getByRole("radio",{name:/Pilih sendiri/}).click();
  await expect(page.getByText("Metode tersimpan di perangkat.")).toBeVisible();
  await second.getByRole("radio",{name:/Buatkan untuk saya/}).click();
  await expect(second.getByRole("main").getByRole("alert")).toContainText("Draf berubah di tab lain");
  await second.getByRole("button",{name:"Muat ulang draf"}).click();
  await expect(second.getByRole("radio",{name:/Pilih sendiri/})).toBeChecked();
  await second.close();
  await seedSelection(page,false);
  await page.goto("/trips");
  await expect(page.getByRole("main").getByRole("alert")).toContainText("1 draf tidak dapat dibaca");
  await page.reload();
  await expect(page.getByRole("main").getByRole("alert")).toContainText("1 draf tidak dapat dibaca");
  await page.getByRole("button",{name:"Hapus semua draf lokal"}).click();
  await page.getByRole("button",{name:"Ya, hapus semua"}).click();
  await expect(page.getByRole("heading",{name:"Belum ada draf"})).toBeVisible();
});
test("blocked storage shows error rather than pretending saved",async({page})=>{
  await page.addInitScript(()=>Object.defineProperty(window,"indexedDB",{value:undefined}));
  await page.goto(region);
  await page.getByRole("button",{name:"Mulai atau lanjutkan draf"}).click();
  await expect(page.getByRole("main").getByRole("alert").filter({hasText:"Penyimpanan perangkat tidak tersedia"})).toBeVisible();
  await expect(page).toHaveURL(new RegExp(region+"$"));
});
