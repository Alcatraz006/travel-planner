import {describe,it,expect} from "vitest";
import {dayContexts,normalizeWindows,fitsVisit} from "../../../src/domain/itinerary/windows";
import {fixture} from "./fixture";
import type {ScheduleWindow} from "../../../src/domain/itinerary/types";
const row=(patch:Partial<ScheduleWindow>):ScheduleWindow=>({kind:"open_window",weekday:5,localDate:null,startMinute:540,endMinute:1200,confirmation:"verified",...patch});
describe("WP-05.01 local calendar / window normalization",()=>{
  it("ENG-20 date-null uses all weekdays intersection and destination timezone, not host's weekday",()=>{
    const {input,catalog}=fixture(),day=dayContexts(input,catalog.region.timeZone)[0];
    expect(day).toEqual({dayIndex:1,localDate:null,weekday:null,timeZone:"Asia/Makassar",window:{start:540,end:1200}});
    const rows=Array.from({length:7},(_,i)=>row({weekday:i+1,startMinute:540+i*10,endMinute:1200-i*10}));
    expect(normalizeWindows(rows,false,day)).toMatchObject({status:"known",intervals:[{start:600,end:1140}],dateConditional:true,reasons:["DATE_UNSPECIFIED"]});
    expect(normalizeWindows(rows.slice(1),false,day)).toMatchObject({status:"unknown",intervals:[]});
  });
  it("regional calendar crosses year, leap date, ISO weekdays (without Date.now)",()=>{
    const {input,catalog}=fixture();
    expect(dayContexts({...input,startDate:"2026-12-31",days:3},catalog.region.timeZone).map(d=>[d.localDate,d.weekday])).toEqual([["2026-12-31",4],["2027-01-01",5],["2027-01-02",6]]);
    expect(dayContexts({...input,startDate:"2028-02-28",days:3},catalog.region.timeZone).map(d=>d.localDate)).toEqual(["2028-02-28","2028-02-29","2028-03-01"]);
  });
  it("ENG-21 dated full closure overrides recurring, partial closure subtracts not opens unknown",()=>{
    const {input,catalog}=fixture(),day=dayContexts({...input,startDate:"2027-01-01"},catalog.region.timeZone)[0];
    const closing=row({kind:"closed",weekday:null,localDate:"2027-01-01",startMinute:720,endMinute:780});
    expect(normalizeWindows([row({}),closing],false,day)).toMatchObject({status:"known",intervals:[{start:540,end:720},{start:780,end:1200}]});
    expect(normalizeWindows([closing],false,day)).toMatchObject({status:"unknown",intervals:[]});
    expect(normalizeWindows([row({}),{...closing,startMinute:null,endMinute:null}],false,day)).toMatchObject({status:"closed",intervals:[]});
    const override=row({weekday:null,localDate:"2027-01-01",startMinute:900,endMinute:1010});
    expect(normalizeWindows([row({}),override],false,day)).toMatchObject({status:"known",intervals:[{start:900,end:1010}]});
  });
  it("ENG-08 no invented fixed slot, only verified exact start and duration; cannot move start past closure",()=>{
    const {input,catalog}=fixture(),day=dayContexts(input,catalog.region.timeZone)[0];
    const K=catalog.destinations[2];
    const result=normalizeWindows(K.windows,true,day);
    expect(result).toMatchObject({status:"known",intervals:[{start:1080,end:1140}],dateConditional:true});
    expect(fitsVisit(result,true,1080,60)).toBe(true);
    expect(fitsVisit(result,true,1081,59)).toBe(false);
    expect(fitsVisit(result,true,1080,61)).toBe(false);
    expect(normalizeWindows([],true,day)).toMatchObject({status:"unknown",reasons:expect.arrayContaining(["EVENT_SLOT_UNKNOWN"])});
    expect(normalizeWindows(K.windows.map(w=>({...w,confirmation:"estimated"})),true,day)).toMatchObject({status:"unknown",intervals:[]});
    expect(normalizeWindows(K.windows.map(w=>w.weekday===1?{...w,startMinute:1081}:w),true,day)).toMatchObject({status:"unknown",intervals:[]});
    const dated=dayContexts({...input,startDate:"2027-01-01"},catalog.region.timeZone)[0];
    expect(normalizeWindows([...K.windows,row({kind:"closed",weekday:null,localDate:dated.localDate,startMinute:1080,endMinute:1090})],true,dated)).toMatchObject({status:"closed",intervals:[]});
  });
  it("unknown, malformed, overlapping fixed slot and excessive rows fail closed; regular duration fits half-open window",()=>{
    const {input,catalog}=fixture(),day=dayContexts({...input,startDate:"2027-01-01"},catalog.region.timeZone)[0];
    expect(normalizeWindows([row({weekday:null})],false,day)).toMatchObject({status:"unknown"});
    expect(normalizeWindows(Array.from({length:17},()=>row({})),false,day)).toMatchObject({status:"unknown",reasons:expect.arrayContaining(["SEARCH_LIMIT"])});
    const events=[row({kind:"event_slot",startMinute:900,endMinute:1000}),row({kind:"event_slot",startMinute:950,endMinute:1050})];
    expect(normalizeWindows(events,true,day)).toMatchObject({status:"unknown"});
    const result=normalizeWindows([row({})],false,day);
    expect(fitsVisit(result,false,1140,60)).toBe(true);
    expect(fitsVisit(result,false,1140,61)).toBe(false);
    expect(fitsVisit(result,false,1140,0)).toBe(false);
  });
});
