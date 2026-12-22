import {test,expect} from "@playwright/test";
test("WP-08.03 local account reauth, explicit confirmation, pending retry and completion",async({page})=>{
 let state:"pending"|"done"|null=null,active=true,verified=false,deletes=0;
 await page.route("**/api/v1/mock-account",r=>active?r.fulfill({json:{account:"a"}}):r.fulfill({status:401,json:{}}));
 await page.route("**/api/v1/mock-account/erase-status",r=>state?r.fulfill({json:{state}}):r.fulfill({status:404,json:{}}));
 await page.route("**/api/v1/mock-account/reauth",r=>{expect(r.request().postDataJSON()).toEqual({code:"123456"});verified=true;return r.fulfill({status:204});});
 await page.route("**/api/v1/account",r=>{
  expect(r.request().method()).toBe("DELETE");expect(r.request().postDataJSON()).toEqual({confirm:true});expect(r.request().headers()["x-mock-account"]).toBe("1");expect(verified).toBe(true);
  deletes++;active=false;state=deletes===1?"pending":"done";return r.fulfill({status:deletes===1?503:204});
 });
 await page.goto("/account");await expect(page.getByText("Masuk akun demo A")).toBeVisible();
 await expect(page.getByRole("button",{name:"Hapus akun permanen"})).toHaveCount(0);
 await page.getByLabel("Kode verifikasi ulang fixture (123456)").fill("123456");
 await page.getByRole("button",{name:"Verifikasi ulang"}).click();
 const remove=page.getByRole("button",{name:"Hapus akun permanen"});await expect(remove).toBeDisabled();
 await page.getByRole("checkbox").check();await remove.click();
 await expect(page.getByRole("heading",{name:"Penghapusan sedang diproses"})).toBeVisible();
 await page.reload();await expect(page.getByRole("button",{name:"Lanjutkan penghapusan"})).toBeVisible();
 await page.getByRole("button",{name:"Lanjutkan penghapusan"}).click();
 await expect(page.getByText("Penghapusan akun fixture selesai.")).toBeVisible();expect(deletes).toBe(2);
 await expect(page.getByRole("link",{name:"Kelola draft lokal"})).toBeVisible();
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
});
