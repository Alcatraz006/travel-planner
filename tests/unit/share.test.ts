import {describe,expect,it} from "vitest";
import {posterTrip} from "../fixtures/poster-trip";
import {previewShare,publicShareSchema,shareCreateSchema,shareCreatedSchema} from "../../src/shared/contracts/share-fixture";
import {shareHtml} from "../../src/server/shares/html";
describe("WP-08.05 sanitized share",()=>{
  it("projects only explicit approved fields, omits times by default and does not mutate the accepted revision",()=>{
    const r=posterTrip().activeRevision!,original=structuredClone(r),p=previewShare(r,false)!;
    expect(p).toBeTruthy();expect(Object.keys(p).sort()).toEqual(["days","isPartial","notice","regionName","title"]);
    for(const day of p.days)for(const i of day.items){expect(Object.keys(i).sort()).toEqual(["name","sequenceNo","startMinute","visitMinutes"]);expect(i.startMinute).toBeNull();expect(i.visitMinutes).toBeNull();}
    const raw=JSON.stringify(p);for(const marker of ["PRIVATE_HOTEL_ADDRESS","RAW_PROVIDER_SECRET","2026-12-27",r.id,r.tripId])expect(raw.includes(marker)).toBe(false);
    expect(previewShare(r,true)!.days.flatMap(d=>d.items).every(i=>i.startMinute!==null&&i.visitMinutes!==null)).toBe(true);
    expect(r).toEqual(original);
  });
  it("rejects extra private fields, nonfixture or malformed order",()=>{
    const r=posterTrip().activeRevision!,p=previewShare(r,false)!;
    expect(publicShareSchema.safeParse({...p,ownerId:"secret"}).success).toBe(false);
    expect(publicShareSchema.safeParse({...p,days:p.days.map(d=>({...d,dayIndex:7}))}).success).toBe(false);
    r.proposal.engineVersion="unapproved";expect(previewShare(r,false)).toBeNull();
  });
  it("escapes user-controlled title and contains no scripts or capability in recipient HTML",()=>{
    const r=posterTrip().activeRevision!;r.titleSnapshot='<img src=x onerror="alert(1)">';
    const p=previewShare(r,false)!;const html=shareHtml(p);
    expect(html).not.toContain("<img");expect(html).toContain("&lt;img");expect(html).not.toContain("<script");expect(shareHtml(null)).toContain("Tautan tidak tersedia");expect(html).toContain('href="/explore"');
  });
  it("enforces exact request shape and replay cannot contain a URL",()=>{
    const r=posterTrip().activeRevision!;
    expect(shareCreateSchema.safeParse({revisionId:r.id,expiresAt:null,includeTimes:false,ownerId:"private"}).success).toBe(false);
    const share={id:r.id,revisionId:r.id,status:"active",createdAt:r.acceptedAt,expiresAt:null};
    expect(shareCreatedSchema.safeParse({share,url:"http://localhost/share/example",replayed:true}).success).toBe(false);
    expect(shareCreatedSchema.safeParse({share,url:null,replayed:true}).success).toBe(true);
  });
});
