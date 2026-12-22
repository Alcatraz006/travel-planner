import {describe,it,expect,vi} from "vitest";
import {fixture,fixtureIds} from "../../src/server/jobs/fixture";
import {BlockedGoogleProvider,MockPointProvider,MockRouteProvider,normalizeFixtureMatrix,GOOGLE_MATRIX_FIELDS,type RouteProvider,type PointProvider} from "../../src/server/providers/routes";
import type {MockQuotaLedger} from "../../src/server/quota/mock-ledger";
const id="a0000000-0000-4000-8000-000000000001";
const regionId=fixture().catalog.region.id;
const input={jobId:id,fence:"1",batch:0,regionId,origins:[fixtureIds.TANAH],destinations:[fixtureIds.ULU],transport:"car",environment:"local"};
function mock(){
  const ledger:MockQuotaLedger={reserve:vi.fn<MockQuotaLedger["reserve"]>(()=>({kind:"reserved",id})),dispatch:vi.fn(()=>true),finish:vi.fn(()=>true),reap:vi.fn(()=>0)};
  return {ledger,factory:vi.fn<(digest:string)=>MockQuotaLedger>(()=>ledger)};
}
describe("WP-07.03 fixture routes",()=>{
 it("point resolution scoped to approved fixture venue only; no private coordinates or production",()=>{
  const p=new MockPointProvider();
  expect(p.resolve({regionId,venueId:fixtureIds.TANAH,environment:"local"})).toEqual({kind:"resolved",venue:{kind:"venue",id:fixtureIds.TANAH},dataMode:"fixture"});
  expect(p.resolve({regionId,venueId:id,environment:"local"}).kind).toBe("unresolved");
  expect(p.resolve({regionId:id,venueId:fixtureIds.TANAH,environment:"local"}).kind).toBe("unresolved");
  expect(p.resolve({regionId,venueId:fixtureIds.TANAH,environment:"production"}).kind).toBe("blocked");
  expect(p.resolve({regionId,venueId:fixtureIds.TANAH,environment:"local",lat:0}).kind).toBe("blocked");
 });
 it("acquires only ordered fixture pair after reserve/dispatch/settle, no reverse or raw result",()=>{
  const m=mock(),r=new MockRouteProvider(m.factory).acquire(input);
  expect(r.kind).toBe("ok");if(r.kind!=="ok")throw Error("route missing");
  expect(r.snapshot.dataMode).toBe("fixture");
  expect(r.snapshot.edges).toEqual(fixture().snapshot.edges.filter(e=>e.from===fixtureIds.TANAH&&e.to===fixtureIds.ULU));
  expect(r.missingPairs).toBe(0);
  expect(m.ledger.reserve).toHaveBeenCalledWith({jobId:id,fence:"1",batch:0,origins:1,destinations:1},0);
  expect(m.ledger.finish).toHaveBeenCalledWith(expect.anything(),id,"ok");
  expect(m.factory.mock.calls[0][0]).toMatch(/^[a-f0-9]{64}$/);
 });
 it("fingerprint exact ordered arrays; same matrix shape with different order changes digest",()=>{
  const m=mock(),p=new MockRouteProvider(m.factory);
  p.acquire({...input,origins:[fixtureIds.TANAH,fixtureIds.START]});
  p.acquire({...input,origins:[fixtureIds.START,fixtureIds.TANAH]});
  expect(m.factory.mock.calls[0][0]).not.toBe(m.factory.mock.calls[1][0]);
  p.acquire({...input,origins:[fixtureIds.TANAH,fixtureIds.START],fence:"2"});
  expect(m.factory.mock.calls[0][0]).toBe(m.factory.mock.calls[2][0]);
 });
 it("rejects unknown IDs and region, unsupported features, user fields, duplicate IDs without spending",()=>{
  const m=mock(),p=new MockRouteProvider(m.factory);
  for(const bad of [{...input,origins:[id]},{...input,regionId:id},{...input,fieldMask:"*"},{...input,traffic:true},{...input,apiKey:"not-a-key"},{...input,environment:"production"},{...input,origins:[fixtureIds.TANAH,fixtureIds.TANAH]}])
    expect(p.acquire(bad).kind).not.toBe("ok");
  expect(m.factory).not.toHaveBeenCalled();
  expect(GOOGLE_MATRIX_FIELDS).toEqual(["originIndex","destinationIndex","status","condition","duration"]);
 });
 it("matrix counts Cartesian elements even diagonals; graph same-venue logic remains separate",()=>{
  const m=mock(),r=new MockRouteProvider(m.factory).acquire({...input,origins:[fixtureIds.TANAH,fixtureIds.ULU],destinations:[fixtureIds.TANAH,fixtureIds.ULU]});
  expect(m.ledger.reserve).toHaveBeenCalledWith(expect.objectContaining({origins:2,destinations:2}),0);
  expect(r.kind==="ok"&&r.snapshot.edges.length).toBe(2);
 });
 it("missing, unreachable, malformed are distinct, no fake zero or reverse inference",()=>{
  const m=mock();
  const missing=new MockRouteProvider(m.factory,["missing"]).acquire(input);
  expect(missing.kind==="ok"&&missing.missingPairs).toBe(1);
  expect(missing.kind==="ok"&&missing.snapshot.edges[0].value).toEqual({kind:"unknown",durationSeconds:null});
  const unreachable=new MockRouteProvider(m.factory,["unreachable"]).acquire(input);
  expect(unreachable.kind==="ok"&&unreachable.snapshot.edges[0].value.kind).toBe("unreachable");
  expect(new MockRouteProvider(m.factory,["malformed"]).acquire(input)).toEqual({kind:"malformed",attempts:1});
 });
 it("rejects malformed, duplicate, out-of-range, raw-extra fields and zero duration",()=>{
  const e={originIndex:0,destinationIndex:0,kind:"known",durationSeconds:60};
  const origins=input.origins,destinations=input.destinations;
  for(const row of [[e,e],[{...e,originIndex:1}],[{...e,durationSeconds:0}],[{...e,raw:"no"}]])
    expect(normalizeFixtureMatrix(origins,destinations,row)).toBeNull();
 });
 it("only retry once on timeout and require fresh reservation, no output on 429 or DB outage",()=>{
  const m=mock();expect(new MockRouteProvider(m.factory,["timeout","ok"]).acquire(input).kind).toBe("ok");
  expect(m.ledger.reserve).toHaveBeenCalledTimes(2);
  const n=mock();expect(new MockRouteProvider(n.factory,["429","ok"]).acquire(input)).toEqual({kind:"limited",attempts:1});
  expect(n.ledger.reserve).toHaveBeenCalledTimes(1);
  const f=mock();vi.mocked(f.ledger.finish).mockReturnValue(false);
  expect(new MockRouteProvider(f.factory).acquire(input)).toEqual({kind:"uncertain",attempts:1});
  const d=mock();vi.mocked(d.ledger.reserve).mockImplementation(()=>{throw Error("db");});
  expect(new MockRouteProvider(d.factory).acquire(input)).toEqual({kind:"unavailable",attempts:0});
  expect(d.ledger.dispatch).not.toHaveBeenCalled();
 });
 it("Google provider has no live behavior or transport even with injected config",()=>{
  const google:RouteProvider&PointProvider=new BlockedGoogleProvider();
  expect(google.acquire({...input,apiKey:"fake",allowLiveLookup:true})).toEqual({kind:"blocked",attempts:0});
  expect(google.resolve({regionId,venueId:fixtureIds.TANAH,allowLiveLookup:true})).toEqual({kind:"blocked"});
 });
});
