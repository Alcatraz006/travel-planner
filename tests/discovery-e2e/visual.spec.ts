import {test,expect} from "@playwright/test";
import {readFile} from "node:fs/promises";
import {posterTrip,posterTripId,longTitle} from "../fixtures/poster-trip";
import {MAX_POSTER_HEIGHT} from "../../src/features/visual/layout";
test.setTimeout(90_000);
test("WP-08.04 actual Canvas preview, Journal/Minimal PNG and stale revision protection",async({page},testInfo)=>{
  const trip=posterTrip(true);let requests=0,access=true;
  await page.route("**/api/v1/trips/"+posterTripId,r=>{
    requests++;expect(r.request().headers()["x-mock-account"]).toBe("1");
    return access?r.fulfill({json:trip}):r.fulfill({status:401,json:{}});
  });
  await page.goto("/trips/"+posterTripId+"/visual");
  const canvas=page.locator("canvas"),download=page.getByRole("button",{name:"Unduh PNG",exact:true});
  await expect(download).toBeEnabled();await expect(canvas).toBeVisible();
  const getPng=()=>canvas.evaluate((c:HTMLCanvasElement)=>({width:c.width,height:c.height,data:c.toDataURL("image/png")}));
  const standard=await getPng();expect(standard.width).toBe(1080);expect(standard.height).toBeGreaterThan(1080);expect(standard.height).toBeLessThan(MAX_POSTER_HEIGHT);
  await page.getByText("Ringkasan poster dalam teks").click();
  await expect(page.getByRole("heading",{name:"Perjalanan Bali"})).toBeVisible();await expect(page.getByRole("heading",{name:longTitle})).toHaveCount(0);
  await expect(page.getByText("Hari fleksibel", {exact:true})).toHaveCount(2);
  expect(await page.locator("body").innerText()).not.toContain("PRIVATE_HOTEL_ADDRESS");
  expect(await page.locator("body").innerText()).not.toContain("RAW_PROVIDER_SECRET");
  await page.getByLabel("Sertakan judul revisi").check();
  await expect(download).toBeEnabled();await expect(page.getByRole("heading",{name:longTitle})).toBeVisible();
  const journal=await getPng();expect(journal.data).not.toBe(standard.data);
  // Actual rendered screenshot; stored only on the disposable test runner.
  const screenshot=await canvas.screenshot({path:testInfo.outputPath("journal-preview.png")});
  expect(screenshot.subarray(0,8)).toEqual(Buffer.from([137,80,78,71,13,10,26,10]));
  const save=async(expected:string)=>{
    const pending=page.waitForEvent("download");await download.click();const file=await pending;
    const path=await file.path();expect(path).not.toBeNull();
    const png=await readFile(path!);expect(png.subarray(0,8)).toEqual(Buffer.from([137,80,78,71,13,10,26,10]));
    expect(png.readUInt32BE(16)).toBe(1080);expect(png.readUInt32BE(20)).toBeGreaterThan(0);
    expect(png.toString("base64")).toBe(expected.split(",")[1]);return file.suggestedFilename();
  };
  expect(await save(journal.data)).toBe("itinerary-revisi-1-journal.png");
  await page.getByRole("button",{name:"Minimal",exact:true}).click();
  await expect(download).toBeEnabled();const minimal=await getPng();expect(minimal.data).not.toBe(journal.data);
  expect(await save(minimal.data)).toBe("itinerary-revisi-1-minimal.png");
  // Inspect the overflowing element types/dimensions only if this fails (no private text).
  const overflow=await page.evaluate(()=>({width:innerWidth,scrollWidth:document.documentElement.scrollWidth,offenders:[...document.querySelectorAll("main *")].filter(el=>el.getBoundingClientRect().right>innerWidth+1).slice(0,6).map(el=>({tag:el.tagName,classes:el.getAttribute("class"),right:Math.round(el.getBoundingClientRect().right)}))}));
  expect(overflow.scrollWidth<=overflow.width,JSON.stringify(overflow)).toBe(true);
  // Next download rechecks the active revision, refuses stale canvas and updates the preview.
  let unexpected=0;const listener=()=>{unexpected++;};page.on("download",listener);
  trip.activeRevision!.version=2;trip.activeRevision!.id="91000000-0000-4000-8000-000000000023";trip.activeRevisionId=trip.activeRevision!.id;trip.rowVersion++;
  await download.click();await expect(page.getByRole("heading",{name:"Revisi aktif 2"})).toBeVisible();
  await expect(page.getByText("Revisi aktif berubah atau tidak tersedia.",{exact:false})).toBeVisible();
  await expect(download).toBeEnabled();expect(unexpected).toBe(0);page.off("download",listener);
  expect(await save((await getPng()).data)).toBe("itinerary-revisi-2-minimal.png");
  // Revoked/unauthorized access must hide the preview and stop export.
  access=false;await download.click();await expect(page.getByText("Unduhan tidak tersedia.",{exact:false})).toBeVisible();
  await expect(canvas).toHaveCount(0);await expect(download).toHaveCount(0);expect(requests).toBeGreaterThanOrEqual(6);
});
test("WP-08.04 draft-only trip has no downloadable poster",async({page})=>{
  const trip=posterTrip();trip.status="draft";trip.activeRevision=null;trip.activeRevisionId=null;
  await page.route("**/api/v1/trips/"+posterTripId,r=>r.fulfill({json:trip}));
  await page.goto("/trips/"+posterTripId+"/visual");await expect(page.getByText("Belum ada revisi aktif yang dapat diekspor.")).toBeVisible();await expect(page.locator("canvas")).toHaveCount(0);
  await expect(page.getByRole("button",{name:"Unduh PNG"})).toHaveCount(0);
});
