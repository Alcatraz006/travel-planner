import { expect,test } from "@playwright/test";
test("production discovery shows unavailable state and no reviewed catalog leak",async({page})=>{
  await page.goto("/explore");
  await expect(page.getByRole("main").getByRole("alert")).toContainText("Katalog belum tersedia pada mode ini");
  await expect(page.locator(".catalog-tile")).toHaveCount(0);
  await page.goto("/regions/4109bd10-491f-5206-bfd4-2cedc440d7dd/places/29bb84d7-007f-54ae-913a-3c4c35ba3920");
  await expect(page.getByRole("main").getByRole("alert")).toContainText("Katalog belum tersedia pada mode ini");
  await expect(page.getByRole("heading",{name:"Tanah Lot"})).toHaveCount(0);
});
test("fixture generation screen is not served in production",async({page})=>{
  const r=await page.goto("/trips/50000000-0000-4000-8000-000000000001/generating");
  expect(r?.status()).toBe(404);
  await expect(page.getByRole("button",{name:"Jalankan demo fixture"})).toHaveCount(0);
});
test("WP-08.02 fixture account and trip storage fail closed in production",async({page,request})=>{
  await page.goto("/trips");
  await expect(page.getByRole("heading",{name:"Perjalanan akun fixture"})).toHaveCount(0);
  for(const path of ["/api/v1/mock-account","/api/v1/trips","/api/v1/trips/91000000-0000-4000-8000-000000000001/revisions"]){
    const r=await request.get(path);expect(r.status()).toBe(503);expect(r.headers()["cache-control"]).toBe("no-store");
  }
});
test("WP-08.05 fixture share fails closed in production, even with a well-formed token",async({request})=>{
  const token="A".repeat(43);
  for(const path of ["/share/"+token,"/api/v1/shares/"+token]){
    const r=await request.get(path);expect(r.status()).toBe(404);
    expect(r.headers()["cache-control"]).toBe("no-store");expect(r.headers()["x-robots-tag"]).toBe("noindex, nofollow");expect(r.headers()["referrer-policy"]).toBe("no-referrer");
    expect(await r.text()).not.toContain(token);
  }
  const r=await request.get("/api/v1/trips/91000000-0000-4000-8000-000000000001/shares");expect(r.status()).toBe(503);
});
