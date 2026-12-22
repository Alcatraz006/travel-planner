import { expect,test } from "@playwright/test";

test("account and auth shell fail closed in production build",async({page,request})=>{
  await page.goto("/account");
  await expect(page.getByRole("heading",{name:"Masuk dengan Email OTP"})).toBeVisible();
  await expect(page.getByText("Belum tersedia")).toBeVisible();
  await expect(page.getByRole("button",{name:"Coba kirim kode demo"})).toHaveCount(0);
  await expect(page.getByRole("link",{name:"Mulai demo perjalanan"})).toBeVisible();
  const response=await request.post("/api/v1/guest-sessions",{headers:{Origin:"http://127.0.0.1:4310"}});
  expect(response.status()).toBe(503);
  expect(response.headers()["cache-control"]).toBe("no-store");
  expect(response.headers()["set-cookie"]).toBeUndefined();
  expect((await response.json()).error.code).toBe("SERVICE_UNAVAILABLE");
  await page.goto("/auth");
  await expect(page.getByRole("heading",{name:"Masuk",exact:true,level:1})).toBeVisible();
});

test("WP-08.03 account erasure and reauth remain blocked in production",async({request})=>{
 const headers={Origin:"http://127.0.0.1:4310","X-Mock-Account":"1"};
 const responses=await Promise.all([
  request.delete("/api/v1/account",{headers,data:{confirm:true}}),
  request.post("/api/v1/mock-account/reauth",{headers,data:{code:"123456"}}),
  request.get("/api/v1/mock-account/erase-status")
 ]);
 for(const response of responses){
  expect(response.status()).toBe(503);expect(response.headers()["cache-control"]).toBe("no-store");
  expect(response.headers()["set-cookie"]).toBeUndefined();
 }
});

test("WP-08.04 mock-only visual route fails closed in production",async({page})=>{
  let accountRequests=0;page.on("request",r=>{if(r.url().includes("/api/v1/trips"))accountRequests++;});
  await page.goto("/trips/91000000-0000-4000-8000-000000000021/visual");
  await expect(page.getByText("Visual itinerary belum tersedia.")).toBeVisible();
  await expect(page.locator("canvas")).toHaveCount(0);await expect(page.getByRole("button",{name:"Unduh PNG"})).toHaveCount(0);expect(accountRequests).toBe(0);
});
