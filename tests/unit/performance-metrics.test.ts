import {describe,it,expect} from "vitest";
import {p95,passes,lanes} from "../integration/db/performance-metrics";
describe("mock performance profile",()=>{
 it("uses nearest rank with exact threshold and failure included",()=>{
   expect(p95(Array.from({length:100},(_,i)=>i+1))).toBe(95);
   expect(p95(Array.from({length:10},(_,i)=>i+1))).toBe(10);
   expect(()=>p95([])).toThrow();expect(()=>p95([NaN])).toThrow();
   const results=Array.from({length:20},(_,i)=>({ok:i!==0,ms:3000}));
   expect(passes(results,3000)).toBe(true);
   expect(passes(results,2999)).toBe(false);
   expect(passes(results.map((r,i)=>({...r,ok:i>1})),3000)).toBe(false);
 });
 it("runs every indexed task once with bounded concurrency",async()=>{
   let active=0,peak=0;
   const results=await lanes(10,2,async i=>{active++;peak=Math.max(active,peak);await Promise.resolve();active--;return i;});
   expect(results).toEqual(Array.from({length:10},(_,i)=>i));expect(peak).toBe(2);
   await expect(lanes(10,0,async()=>0)).rejects.toThrow();
 });
});
