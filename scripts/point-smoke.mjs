import assert from "node:assert/strict";
const origin=process.env.APP_BASE_URL;
assert(origin&&/^http:\/\/127\.0\.0\.1:\d+$/.test(origin));
const request=(path,options)=>fetch(origin+"/api/v1"+path,{...options,signal:AbortSignal.timeout(45_000)});
const body=JSON.stringify({query:"Pura",regionId:"4109bd10-491f-5206-bfd4-2cedc440d7dd"});
const headers={Origin:origin,"Content-Type":"application/json","Idempotency-Key":"local-smoke-point-key"};
const call=(extra={})=>request("/points/resolve",{method:"POST",headers:{...headers,...extra},body});
if(process.argv.includes("--disabled")){
  const r=await call();assert.equal(r.status,503);assert.equal(r.headers.get("cache-control"),"no-store");
  console.log("Point resolve production fail-closed PASS");process.exit(0);
}
assert.equal((await call()).status,401);
const session=await request("/guest-sessions",{method:"POST",headers:{Origin:origin}});
assert.equal(session.status,201);
const cookie=session.headers.get("set-cookie").split(";")[0],dto=await session.json();
assert.equal((await call({Cookie:cookie})).status,403);
const r=await call({Cookie:cookie,"X-CSRF-Token":dto.csrfToken});
assert.equal(r.status,200);assert.equal(r.headers.get("cache-control"),"no-store");
const result=await r.json();assert(result.matches.length>=2);assert(result.matches.every(m=>m.point.kind==="venue"&&m.status==="resolved"&&m.source.status==="unknown"));assert(result.warnings.some(w=>w.code==="POINT_AMBIGUOUS"));
console.log("Point resolve HTTP: auth 401, CSRF 403, guest bootstrap 201, scoped ambiguous venue matches 200, no-store PASS");
