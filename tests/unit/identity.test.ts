import { describe, expect, it } from "vitest";
import { BootstrapLimit, GuestIdentity, MemoryGuestStore, GUEST_TTL_MS, digestToken, disabledAccountVerifier, type AccountVerifier } from "../../src/server/security/identity";
import { guestHandler } from "../../src/server/security/guest-handler";
import { isApiError,isSession } from "../../src/shared/contracts/guards";
import { nextAuthPreview } from "../../src/shared/auth-preview";
const ORIGIN="http://localhost:3000";
const owner="60000000-0000-4000-8000-000000000001";
function setup(max = 60, capacity = 256) {
  let now=Date.parse("2026-12-21T00:00:00.000Z");
  const store=new MemoryGuestStore(capacity);
  const identity=new GuestIdentity(store,new BootstrapLimit(max),ORIGIN,Buffer.alloc(32,7),()=>now);
  const handler=guestHandler(identity);
  const request=(headers: Record<string,string> = {origin:ORIGIN})=>new Request(ORIGIN+"/api/v1/guest-sessions",{method:"POST",headers});
  const bootstrap=async()=> {
    const r=await handler(request());
    const cookie=r.headers.get("set-cookie")!.split(";")[0];
    const dto=await r.json();
    return {r,cookie,dto};
  };
  return {identity,store,handler,request,bootstrap,advance:(ms:number)=>{now+=ms;}};
}
describe("API-04 guest bootstrap and scopes",()=>{
  it("creates a secure opaque cookie, no-store DTO; repeat is 200 without extension",async()=>{
    const s=setup();const {r,cookie,dto}=await s.bootstrap();
    expect(r.status).toBe(201);expect(r.headers.get("cache-control")).toBe("no-store");
    expect(r.headers.get("x-request-id")).toBeTruthy();
    for(const attr of ["HttpOnly","Secure","SameSite=Lax","Max-Age=86400","Path=/api/v1"]) expect(r.headers.get("set-cookie")).toContain(attr);
    expect(isSession(dto)).toBe(true);
    const raw=cookie.split("=")[1];
    expect(JSON.stringify(dto)).not.toContain(raw);
    expect(s.store.find(digestToken(raw))?.digest).toBe(digestToken(raw));expect(s.store.find(raw)).toBeUndefined();
    s.advance(60000);const again=await s.handler(s.request({origin:ORIGIN,cookie}));
    expect(again.status).toBe(200);expect(again.headers.has("set-cookie")).toBe(false);expect(await again.json()).toEqual(dto);
  });
  it.each([{}, {origin:"https://evil.example"}, {origin:"null"}, {origin:ORIGIN+"/"}])("denies invalid/missing exact origin %#",async(headers)=>{
    const s=setup();const r=await s.handler(s.request(headers as Record<string,string>));expect(r.status).toBe(403);expect(r.headers.has("set-cookie")).toBe(false);
    const e=await r.json();expect(isApiError(e)).toBe(true);expect(e.error.code).toBe("ORIGIN_DENIED");
  });
  it("binds CSRF to guest and denies cross-guest token, absent token and invalid origin",async()=>{
    const s=setup(), a=await s.bootstrap(), b=await s.bootstrap();
    const valid=new Headers({origin:ORIGIN,cookie:a.cookie,"x-csrf-token":a.dto.csrfToken});
    const actor=s.identity.guest(valid,true);
    expect(actor.scope).toBe("guest");
    expect(s.identity.guest(new Headers({cookie:b.cookie}),false)).not.toEqual(actor);
    expect(()=>s.identity.guest(new Headers({origin:ORIGIN,cookie:b.cookie,"x-csrf-token":a.dto.csrfToken}),true)).toThrow(/diverifikasi/);
    expect(()=>s.identity.guest(new Headers({origin:ORIGIN,cookie:a.cookie}),true)).toThrow(/diverifikasi/);
    expect(()=>s.identity.guest(new Headers({cookie:a.cookie,"x-csrf-token":a.dto.csrfToken}),true)).toThrow(/Asal/);
  });
  it("expires at 24h, recovery creates distinct new session, revoked denies",async()=>{
    const s=setup(),{cookie}=await s.bootstrap(); const headers=new Headers({cookie});
    s.advance(GUEST_TTL_MS);expect(()=>s.identity.guest(headers,false)).toThrow(/berakhir/);
    const r=await s.handler(s.request({origin:ORIGIN,cookie}));expect(r.status).toBe(201);
    const replacement=r.headers.get("set-cookie")!.split(";")[0];expect(replacement).not.toBe(cookie);
    s.store.revoke(digestToken(replacement.split("=")[1]));
    expect(()=>s.identity.guest(new Headers({cookie:replacement}),false)).toThrow(/tidak tersedia/);
  });
  it("rejects duplicate cookies and forged tokens for resource access",async()=>{
    const s=setup(),{cookie}=await s.bootstrap();
    expect(()=>s.identity.guest(new Headers({cookie:cookie+"; "+cookie}),false)).toThrow();
    expect(()=>s.identity.guest(new Headers({cookie:"tp_guest="+"a".repeat(43)}),false)).toThrow();
  });
  it("bounded abuse limiter and store refuse admissions; no cookies on errors",async()=>{
    const s=setup(1);await s.bootstrap(); const r=await s.handler(s.request());expect(r.status).toBe(429);expect(r.headers.get("retry-after")).toBe("60");
    expect(r.headers.has("set-cookie")).toBe(false);
    s.advance(60000);expect((await s.handler(s.request())).status).toBe(201);
    const t=setup(60,1);await t.bootstrap();const full=await t.handler(t.request());expect(full.status).toBe(503);expect(full.headers.has("set-cookie")).toBe(false);
  });
  it("accepts framework-normalized zero-length POST streams",async()=>{
    const s=setup();
    const body=new ReadableStream<Uint8Array>({start(controller){controller.close();}});
    const request=new Request(ORIGIN,{method:"POST",headers:{origin:ORIGIN,"content-length":"0"},body,duplex:"half"} as RequestInit & {duplex:"half"});
    expect((await s.handler(request)).status).toBe(201);
  });
  it("rejects unexpected body and authorization at public bootstrap; disabled service is 503",async()=>{
    const s=setup();
    expect((await s.handler(new Request(ORIGIN,{method:"POST",headers:{origin:ORIGIN},body:"{}"}))).status).toBe(400);
    expect((await s.handler(s.request({origin:ORIGIN,authorization:"Bearer test"}))).status).toBe(400);
    const r=await guestHandler(null)(s.request());expect(r.status).toBe(503);expect(isApiError(await r.json())).toBe(true);
  });
  it("verified bearer takes precedence, invalid bearer never falls back to guest",async()=>{
    const s=setup(),{cookie}=await s.bootstrap();
    const verifier: AccountVerifier={verify:async token=>token==="fixture-valid"?{subject:owner,expiresAt:Date.parse("2027-01-01")}:null};
    const headers=new Headers({cookie,authorization:"Bearer fixture-valid",origin:ORIGIN});
    expect(await s.identity.resolve(headers,verifier,true)).toEqual({scope:"account",ownerId:owner});
    await expect(s.identity.resolve(headers,disabledAccountVerifier,true)).rejects.toMatchObject({status:401});
    await expect(s.identity.resolve(new Headers({cookie,authorization:"Bearer invalid"}),verifier,false)).rejects.toMatchObject({status:401});
    await expect(s.identity.resolve(new Headers({cookie,authorization:"Bearer fixture-valid",origin:"https://evil.example"}),verifier,true)).rejects.toMatchObject({status:403});
    expect(await s.identity.resolve(new Headers({cookie}),verifier,false)).toMatchObject({scope:"guest"});
  });
  it("expired account credential, malformed subject and verifier outage fail closed",async()=>{
    const s=setup(), headers=new Headers({authorization:"Bearer fixture"});
    await expect(s.identity.resolve(headers,{verify:async()=>({subject:owner,expiresAt:1})},false)).rejects.toMatchObject({status:401,code:"SESSION_EXPIRED"});
    await expect(s.identity.resolve(headers,{verify:async()=>({subject:"invalid",expiresAt:Date.parse("2027-01-01")})},false)).rejects.toMatchObject({status:401});
    await expect(s.identity.resolve(headers,{verify:async()=>{throw new Error("private secret");}},false)).rejects.toMatchObject({status:503});
  });
  it("logout affects UI auth state only, never guest cookie or import",async()=>{
    const s=setup(),{cookie}=await s.bootstrap();
    const headers=new Headers({cookie});const before=s.identity.guest(headers,false);
    expect(nextAuthPreview("signed-out","verify","123456")).toBe("signed-out");
    expect(nextAuthPreview("awaiting-otp","verify","wrong")).toBe("awaiting-otp");
    expect(nextAuthPreview("awaiting-otp","verify","123456")).toBe("demo-signed-in");
    expect(nextAuthPreview("demo-signed-in","logout")).toBe("signed-out");
    expect(s.identity.guest(headers,false)).toEqual(before);
  });
});
