import {describe,it,expect,vi} from "vitest";
import {simulateMatrix,type MockQuotaLedger} from "../../src/server/quota/mock-ledger";
const id="a0000000-0000-4000-8000-000000000001";
const batch={jobId:id,fence:"1",batch:0,origins:2,destinations:3};
function ledger():MockQuotaLedger{
  return {reserve:vi.fn<MockQuotaLedger["reserve"]>(()=>({kind:"reserved",id})),dispatch:vi.fn(()=>true),finish:vi.fn(()=>true),reap:vi.fn(()=>0)};
}
describe("mock matrix quota admission",()=>{
  it("settles success after reserve and dispatch in order",()=>{
    const l=ledger();expect(simulateMatrix(l,batch,["ok"])).toEqual({kind:"ok",attempts:1});
    expect(l.reserve).toHaveBeenCalledWith(batch,0);expect(l.dispatch).toHaveBeenCalledWith(batch,id);expect(l.finish).toHaveBeenCalledWith(batch,id,"ok");
    expect(vi.mocked(l.reserve).mock.invocationCallOrder[0]).toBeLessThan(vi.mocked(l.dispatch).mock.invocationCallOrder[0]);
    expect(vi.mocked(l.dispatch).mock.invocationCallOrder[0]).toBeLessThan(vi.mocked(l.finish).mock.invocationCallOrder[0]);
  });
  it("rejects SKU or actor injection, malformed and >64 dimensions without touching store",()=>{
    const l=ledger();
    for(const b of [{...batch,metric:"live"},{...batch,actor:"spoof"},{...batch,origins:0},{...batch,origins:2.5}])expect(simulateMatrix(l,b,["ok"]).kind).toBe("denied");
    expect(simulateMatrix(l,{...batch,origins:9,destinations:8},["ok"]).kind).toBe("limited");
    expect(l.reserve).not.toHaveBeenCalled();
  });
  it("denies duplicate and quota before dispatch",()=>{
    const l=ledger();
    vi.mocked(l.reserve).mockReturnValueOnce({kind:"duplicate"}).mockReturnValueOnce({kind:"limited"});
    expect(simulateMatrix(l,batch,["ok"])).toEqual({kind:"denied",attempts:0});
    expect(simulateMatrix(l,batch,["ok"])).toEqual({kind:"limited",attempts:0});
    expect(l.dispatch).not.toHaveBeenCalled();
  });
  it("retries timeout once only with a new reserve",()=>{
    const l=ledger();expect(simulateMatrix(l,batch,["timeout","ok"])).toEqual({kind:"ok",attempts:2});
    expect(vi.mocked(l.reserve).mock.calls).toEqual([[batch,0],[batch,1]]);
    expect(vi.mocked(l.finish).mock.calls.map(c=>c[2])).toEqual(["timeout","ok"]);
    expect(simulateMatrix(ledger(),batch,["timeout","timeout"])).toEqual({kind:"uncertain",attempts:2});
  });
  it("does not retry 429 or an unconfirmed settlement",()=>{
    const l=ledger();expect(simulateMatrix(l,batch,["429","ok"])).toEqual({kind:"limited",attempts:1});
    expect(l.reserve).toHaveBeenCalledTimes(1);
    const m=ledger();vi.mocked(m.finish).mockReturnValue(false);
    expect(simulateMatrix(m,batch,["timeout","ok"])).toEqual({kind:"uncertain",attempts:1});expect(m.reserve).toHaveBeenCalledTimes(1);
  });
  it("never dispatches when reserve/dispatch database fails; no retry after uncertain finish outage",()=>{
    const a=ledger();vi.mocked(a.reserve).mockImplementation(()=>{throw Error("private failure");});
    expect(simulateMatrix(a,batch,["ok"])).toEqual({kind:"unavailable",attempts:0});expect(a.dispatch).not.toHaveBeenCalled();
    const b=ledger();vi.mocked(b.dispatch).mockImplementation(()=>{throw Error("unknown commit");});
    expect(simulateMatrix(b,batch,["timeout","ok"])).toEqual({kind:"unavailable",attempts:0});expect(b.reserve).toHaveBeenCalledTimes(1);expect(b.finish).not.toHaveBeenCalled();
    const c=ledger();vi.mocked(c.finish).mockImplementation(()=>{throw Error("unknown commit");});
    expect(simulateMatrix(c,batch,["timeout","ok"])).toEqual({kind:"unavailable",attempts:1});expect(c.reserve).toHaveBeenCalledTimes(1);
  });
  it("denies retry if remaining quota is insufficient",()=>{
    const l=ledger();vi.mocked(l.reserve).mockReturnValueOnce({kind:"reserved",id}).mockReturnValueOnce({kind:"limited"});
    expect(simulateMatrix(l,batch,["timeout","ok"])).toEqual({kind:"limited",attempts:1});expect(l.dispatch).toHaveBeenCalledTimes(1);
  });
});
