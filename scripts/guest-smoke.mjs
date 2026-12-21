// Local development smoke, only loopback; never contacts a hosted service.
import assert from "node:assert/strict";
const origin=process.env.APP_BASE_URL;
assert(origin && /^http:\/\/127\.0\.0\.1:\d+$/.test(origin));
const url=origin+"/api/v1/guest-sessions";
const fetchBounded=(path,options={})=>fetch(path,{...options,signal:AbortSignal.timeout(45_000)});
let ready=false;
for(let i=0;i<20;i++){
  try { const response=await fetchBounded(origin+"/auth"); if(response.ok){assert((await response.text()).includes("Email OTP"));ready=true;break;} } catch {}
  await new Promise(r=>setTimeout(r,1000));
}
assert(ready,"Local dev server not ready");
const denied=await fetchBounded(url,{method:"POST",headers:{Origin:"https://invalid.example"}});assert.equal(denied.status,403);assert.equal(denied.headers.get("set-cookie"),null);
const fresh=await fetchBounded(url,{method:"POST",headers:{Origin:origin}});assert.equal(fresh.status,201);assert.equal(fresh.headers.get("cache-control"),"no-store");
const cookie=fresh.headers.get("set-cookie");assert(cookie.includes("HttpOnly")&&cookie.includes("Secure")&&cookie.includes("SameSite=Lax")&&cookie.includes("Max-Age=86400"));
const dto=await fresh.json();assert.equal(dto.scope,"guest");assert.equal(Object.keys(dto).length,3);assert(!JSON.stringify(dto).includes(cookie.split(";")[0].split("=")[1]));
const replay=await fetchBounded(url,{method:"POST",headers:{Origin:origin,Cookie:cookie.split(";")[0]}});assert.equal(replay.status,200);assert.deepEqual(await replay.json(),dto);assert.equal(replay.headers.get("set-cookie"),null);
console.log("HTTP smoke: /auth 200, cross-origin 403, bootstrap 201, replay 200, cookie flags/no-store/no raw token PASS");
