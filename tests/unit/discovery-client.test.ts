import { afterEach, describe, expect, it, vi } from "vitest";
import { destinationDetail, destinations, filtersFrom, queryString, regions } from "../../src/features/discovery/catalog-client";
const areaId="4109bd10-491f-5206-bfd4-2cedc440d7dd";
const placeId="29bb84d7-007f-54ae-913a-3c4c35ba3920";
const signal=new AbortController().signal;
const area={id:areaId,name:"Bali",slug:"bali",parentId:null,timeZone:"Asia/Makassar",countryCode:"ID",supported:true,disambiguation:"Provinsi, Indonesia"};
const place={id:placeId,regionId:areaId,name:"Tanah Lot",slug:"tanah-lot",kind:"attraction",categories:[],asset:null,defaultVisitMinutes:null,availability:"unknown",description:null,venueId:null,locationLabel:null,scheduleWindows:[],source:{label:"Kurasi",verifiedAt:null,status:"unknown"},assets:[]};
afterEach(()=>vi.unstubAllGlobals());
describe("discovery UI API boundary",()=>{
  it("omits empty search and URL encodes bounded query input",()=>{
    expect(queryString(filtersFrom({q:"   ",categoryId:"",cursor:""}))).toBe("");
    expect(queryString(filtersFrom({q:"Bali & Lombok"}))).toBe("?q=Bali+%26+Lombok");
    expect(filtersFrom({q:"x".repeat(105),cursor:["a","b"]})).toMatchObject({q:"x".repeat(100),cursor:""});
  });
  it("reads only the relative catalog API without caching",async()=>{
    const fetchMock=vi.fn().mockResolvedValue(Response.json({items:[area],nextCursor:null}));
    vi.stubGlobal("fetch",fetchMock);
    await expect(regions({q:"Bali",categoryId:"",cursor:""},signal)).resolves.toMatchObject({items:[area]});
    expect(fetchMock).toHaveBeenCalledWith("/api/v1/regions?q=Bali",{signal,cache:"no-store",credentials:"same-origin"});
  });
  it("rejects unexpected asset URL rather than fetching or displaying it",async()=>{
    vi.stubGlobal("fetch",vi.fn().mockResolvedValue(Response.json({items:[{...place,asset:{url:"https://example.invalid/image.jpg",altText:"Unreviewed",attribution:null}}],nextCursor:null})));
    await expect(destinations(areaId,{q:"",categoryId:"",cursor:""},signal)).rejects.toMatchObject({code:"INVALID_RESPONSE"});
  });
  it("rejects a mismatched region-place association",async()=>{
    vi.stubGlobal("fetch",vi.fn().mockImplementation((path:string)=>Promise.resolve(Response.json(path.includes("/destinations/")?{...place,regionId:placeId}:area))));
    await expect(destinationDetail(areaId,placeId,signal)).rejects.toMatchObject({status:404});
  });
  it("accepts minimal actual-shaped detail with unknown schedule",async()=>{
    vi.stubGlobal("fetch",vi.fn().mockImplementation((path:string)=>Promise.resolve(Response.json(path.includes("/destinations/")?place:area))));
    await expect(destinationDetail(areaId,placeId,signal)).resolves.toEqual({area,place});
  });
});
