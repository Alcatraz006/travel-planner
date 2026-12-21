import { expect,test } from "@playwright/test";

const bali="4109bd10-491f-5206-bfd4-2cedc440d7dd";
const tanah="29bb84d7-007f-54ae-913a-3c4c35ba3920";
const unknownRegion="537ce5cb-8a6a-5b64-8248-51b36f8be597"; // not used as a real catalog ID
const regionUrl="/regions/"+bali;
const placeUrl=regionUrl+"/places/"+tanah;

test("home search, regional listing, filter, details and return context use real review API",async({page})=>{
  await page.goto("/");
  await expect(page.getByRole("link",{name:"Jelajahi Bali"})).toBeVisible();
  await page.getByRole("textbox",{name:"Ke mana kamu ingin pergi?"}).fill(" Bali ");
  await page.getByRole("button",{name:"Cari wilayah"}).click();
  await expect(page.getByRole("heading",{name:"Jelajahi",exact:true,level:1})).toBeVisible();
  await page.getByRole("link",{name:"Jelajahi Bali"}).click();
  await expect(page.getByRole("heading",{name:"Bali",level:1})).toBeVisible();
  await expect(page.locator(".catalog-tile")).toHaveCount(6);
  await expect(page.getByRole("navigation",{name:"Navigasi utama"}).getByRole("link",{name:"Jelajahi"})).toHaveAttribute("aria-current","page");
  await page.getByLabel("Kategori").selectOption({label:"Pertunjukan"});
  await page.getByRole("textbox",{name:"Cari destinasi"}).fill("Kecak");
  await page.getByRole("button",{name:"Cari",exact:true}).click();
  await expect(page.locator(".catalog-tile")).toHaveCount(1);
  const filterUrl=page.url();
  await page.getByRole("link",{name:"Detail Tari Kecak Uluwatu"}).click();
  await expect(page.getByRole("heading",{name:"Tari Kecak Uluwatu",level:1})).toBeVisible();
  await expect(page.getByText("Katalog kurasi — jadwal belum terverifikasi")).toBeVisible();
  await expect(page.getByText("Foto belum tersedia",{exact:true})).toBeVisible();
  await expect(page.getByRole("button",{name:"Simpan Tari Kecak Uluwatu"})).toBeVisible();
  await page.getByRole("link",{name:"Kembali ke destinasi"}).click();
  await expect(page).toHaveURL(filterUrl);
  await expect(page.getByRole("textbox",{name:"Cari destinasi"})).toHaveValue("Kecak");
  await expect(page.locator(".catalog-tile")).toHaveCount(1);
  await page.getByRole("link",{name:"Reset filter"}).click();
  await expect(page.locator(".catalog-tile")).toHaveCount(6);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});
test("direct detail and empty searches remain honest",async({page})=>{
  await page.goto(placeUrl);
  await expect(page.getByRole("heading",{name:"Tanah Lot",level:1})).toBeVisible();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.goto("/explore?q=wilayah-tidak-ada");
  await expect(page.getByText("Tidak ada wilayah yang cocok.",{exact:false})).toBeVisible();
  await page.goto(regionUrl+"?q=destinasi-tidak-ada");
  await expect(page.getByText("Tidak ada destinasi yang cocok.",{exact:false})).toBeVisible();
  await page.goto("/regions/"+unknownRegion+"/places/"+tanah);
  await expect(page.getByRole("main").getByRole("alert")).toContainText("Data tidak ditemukan");
  await expect(page.getByRole("heading",{name:"Tanah Lot",level:1})).toHaveCount(0);
});
test("loading, failed request, retry and invalid cursor recovery",async({page})=>{
  let unblock!:()=>void;
  const gate=new Promise<void>(resolve=>{unblock=resolve;});
  let simulateFailure=true;
  await page.route("**/api/v1/regions",async route=>{
    if(simulateFailure){await gate;await route.fulfill({status:503,json:{error:{code:"SERVICE_UNAVAILABLE",message:"Unavailable",requestId:"test",details:[]}}});}
    else await route.continue();
  });
  await page.goto("/explore");
  await expect(page.getByRole("main").getByRole("status")).toContainText("Memuat katalog");
  unblock();
  await expect(page.getByRole("main").getByRole("alert")).toContainText("Katalog belum tersedia");
  simulateFailure=false;
  await page.getByRole("button",{name:"Coba lagi"}).click();
  await expect(page.getByRole("link",{name:"Jelajahi Bali"})).toBeVisible();
  await page.goto(regionUrl+"?cursor=invalid");
  await expect(page.getByRole("main").getByRole("alert")).toContainText("Halaman pencarian kedaluwarsa");
  await page.getByRole("link",{name:"Mulai ulang"}).click();
  await expect(page.locator(".catalog-tile")).toHaveCount(6);
});
