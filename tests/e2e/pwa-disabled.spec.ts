import {test,expect} from "@playwright/test";
test("WP-09.01 production build has manifest but never auto-registers mock service worker",async({page,request})=>{
  await page.goto("/");
  await expect(page.getByRole("heading",{name:"Travel Planner"})).toBeVisible();
  await expect(page.locator("link[rel=manifest]")).toHaveAttribute("href","/manifest.webmanifest");
  const manifest=await request.get("/manifest.webmanifest");expect(manifest.ok()).toBe(true);
  expect(await manifest.json()).toMatchObject({start_url:"/",scope:"/",display:"standalone"});
  expect(await page.evaluate(async()=> (await navigator.serviceWorker.getRegistrations()).length)).toBe(0);
  const worker=await request.get("/sw.js");expect(worker.headers()["cache-control"]).toBe("no-store");expect(worker.headers()["service-worker-allowed"]).toBe("/");
});
