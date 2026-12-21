import {describe,expect,it} from "vitest";
import {fixture,destinationIds,fixtureIds} from "./fixture";
import {normalizeContext} from "../../../src/domain/itinerary/normalize";
import {createTravelGraph,type RouteCostSnapshotPort} from "../../../src/domain/itinerary/graph";
import {simulateDay,type DaySimulation,type SimulationOptions,type Unplaced,type Segment} from "../../../src/domain/itinerary/schedule";
import {validateSchedule} from "../../../src/domain/itinerary/validator";
import {PACE_CONFIG,type PlanInput,type AuthorizedCatalogSnapshot,type ScheduleWindow} from "../../../src/domain/itinerary/types";

const [T,U,K]=destinationIds;
const opts:SimulationOptions={environment:"test",asOfEpochMs:0,pace:PACE_CONFIG.relaxed};
const f=fixture();
function prepare(patch:Partial<PlanInput>={},catalog=f.catalog,snapshot=f.snapshot,o=opts){
  const r=normalizeContext({...f.input,...patch},catalog,o.environment);
  if(!r.ok)throw Error("fixture context rejected");
  const graph=createTravelGraph(catalog.venues.filter(v=>v.permitted).map(v=>v.id),snapshot);
  const context=r.context;
  const run=(index:number,ids:readonly string[])=>simulateDay(context,index,ids,graph,o);
  const verify=(days:readonly DaySimulation[],unplaced:readonly Unplaced[]=[])=>validateSchedule(context,days,unplaced,graph,o);
  return {context,graph,run,verify};
}
const sum=(segments:readonly Segment[],kind:string)=>segments.filter(s=>s.kind===kind).reduce((n,s)=>n+s.endMinute-s.startMinute,0);
const recurring=(kind:ScheduleWindow["kind"],startMinute:number,endMinute:number):ScheduleWindow[]=>Array.from({length:7},(_,i)=>({kind,weekday:i+1,localDate:null,startMinute,endMinute,confirmation:"verified"}));
function change(id:string,patch:Partial<AuthorizedCatalogSnapshot["destinations"][number]>):AuthorizedCatalogSnapshot{
  return {...f.catalog,destinations:f.catalog.destinations.map(d=>d.destinationId===id?{...d,...patch}:d)};
}
const others=(...ids:string[]):Unplaced[]=>destinationIds.filter(id=>!ids.includes(id)).map(destinationId=>({destinationId,reasons:["DAY_CAPACITY"]}));
describe("WP-05.02 ordered day simulation",()=>{
  it("Bali reference arithmetic: three explicit candidates, exact fixed visits, directed road, meal, check-in, return and free day",()=>{
    const p=prepare();
    const days=[p.run(1,[T]),p.run(2,[U,K]),p.run(3,[])];
    expect(days.map(d=>d.status)).toEqual(["scheduled","scheduled","flexible"]);
    expect(days.map(d=>d.returnMinute)).toEqual(f.baseline.internalReferenceDays.map(d=>d.returnMinute));
    expect(days[0].visits).toMatchObject([{destinationId:T,startMinute:960,endMinute:1080,sequenceNo:1}]);
    expect(days[1].visits).toMatchObject([{destinationId:U,startMinute:900,endMinute:990,sequenceNo:1},{destinationId:K,startMinute:1080,endMinute:1140,sequenceNo:2}]);
    for(const [kind,total] of Object.entries(f.baseline.expectedTotalsMinutes))expect(sum(days.flatMap(d=>d.segments),kind),kind).toBe(total);
    expect(days[0].segments.find(s=>s.kind==="road")).toMatchObject({startMinute:905,endMinute:950});
    expect(days[1].segments.find(s=>s.kind==="road")).toMatchObject({startMinute:855,endMinute:890});
    expect(days[1].segments.find(s=>s.kind==="check_in")).toMatchObject({startMinute:1065,endMinute:1080});
    expect(days[1].segments.find(s=>s.kind==="venue_transfer")).toMatchObject({startMinute:990,endMinute:995});
    expect(days[2]).toMatchObject({segments:[],visits:[],returnMinute:null,unplaced:[],localDate:null,timeZone:"Asia/Makassar"});
    expect(p.verify(days)).toEqual({valid:true,issues:[],reviewRequired:false});
  });
  it("DB-19 local calendar/null, no client date inference and dated closure overrides recurring",()=>{
    const catalog=change(T,{windows:[...f.catalog.destinations[0].windows,{kind:"closed",weekday:null,localDate:"2027-01-02",startMinute:null,endMinute:null,confirmation:"verified"}]});
    const a=prepare({startDate:"2027-01-02"},catalog);
    const d=a.run(1,[T]);
    expect(d).toMatchObject({status:"blocked",localDate:"2027-01-02",timeZone:"Asia/Makassar",unplaced:[{destinationId:T,reasons:expect.arrayContaining(["CLOSED_WINDOW"])}]});
    expect(a.run(2,[T])).toMatchObject({status:"scheduled",localDate:"2027-01-03"});
    expect(a.verify([d,a.run(2,[U,K]),a.run(3,[])])).toEqual({valid:true,issues:[],reviewRequired:true});
    expect(prepare({},catalog).run(1,[T]).localDate).toBeNull();
  });
  it("ENG-15 event check-in and mandatory meal conflict blocks entire attempted order without silently moving event",()=>{
    const p=prepare({dailyStartMinute:660,dailyEndMinute:840},change(K,{windows:recurring("event_slot",720,780)}));
    const d=p.run(1,[K]);
    expect(d).toMatchObject({status:"blocked",visits:[],segments:[],returnMinute:null,unplaced:[{destinationId:K,reasons:expect.arrayContaining(["TIME_CONFLICT"])}]});
    expect(p.verify([d,p.run(2,[]),p.run(3,[])],others(K))).toEqual({valid:true,issues:[],reviewRequired:true});
  });
  it("meal may be at the final stationary venue after return, short day has no mandatory meal",()=>{
    const p=prepare({dailyStartMinute:420,dailyEndMinute:900},change(T,{windows:recurring("open_window",480,600)}));
    const d=p.run(1,[T]);
    expect(d.status).toBe("scheduled");
    expect(sum(d.segments,"meal")).toBe(45);
    expect(d.segments.find(s=>s.kind==="meal")?.startMinute).toBeGreaterThanOrEqual(690);
    expect(p.verify([d,p.run(2,[]),p.run(3,[])],others(T)).valid).toBe(true);
    const q=prepare({dailyStartMinute:840,dailyEndMinute:1200});
    const short=q.run(1,[T]);
    expect(short.status).toBe("scheduled");expect(sum(short.segments,"meal")).toBe(0);
  });
  it("missing return is not zero, late return blocks and unresolved origin fails closed",()=>{
    const snapshot={...f.snapshot,edges:f.snapshot.edges.filter(e=>!(e.from===fixtureIds.ULU&&e.to===fixtureIds.START))};
    const p=prepare({},f.catalog,snapshot);
    expect(p.run(1,[U,K])).toMatchObject({status:"blocked",unplaced:[{destinationId:U},{destinationId:K,reasons:expect.arrayContaining(["ROUTE_UNKNOWN"])}],returnMinute:null});
    expect(prepare({dailyEndMinute:1170}).run(1,[K])).toMatchObject({status:"blocked",unplaced:[{destinationId:K,reasons:expect.arrayContaining(["DAY_CAPACITY"])}]});
    expect(prepare({startPoint:null}).run(1,[T])).toMatchObject({status:"blocked",reasons:expect.arrayContaining(["ORIGIN_UNRESOLVED"]),unplaced:[{destinationId:T,reasons:expect.arrayContaining(["ROUTE_UNKNOWN"])}]});
  });
  it("check-in fallback and explicit zero lead are distinct; forged road zero rejected",()=>{
    const fallback=prepare({},change(K,{checkInMinutes:undefined})),d=fallback.run(1,[K]);
    expect(d.status).toBe("scheduled");
    expect(sum(d.segments,"check_in")).toBe(15);
    const zero=prepare({},change(K,{checkInMinutes:0}));
    expect(sum(zero.run(1,[K]).segments,"check_in")).toBe(0);
    const p=prepare();
    const forged={cost:()=>({status:"known" as const,kind:"road" as const,driveSeconds:0,driveMinutes:0,bufferMinutes:10,occupiedMinutes:10,quality:"fixture" as const})};
    expect(simulateDay(p.context,1,[T],forged,opts)).toMatchObject({status:"blocked",unplaced:[{destinationId:T,reasons:["ROUTE_UNKNOWN"]}]});
  });
  it("unknown event not fabricated; absent attraction schedule is tentative and checked; ambiguous rows fail closed",()=>{
    const p=prepare({},change(K,{windows:[]}));
    expect(p.run(1,[K])).toMatchObject({status:"blocked",unplaced:[{destinationId:K,reasons:expect.arrayContaining(["EVENT_SLOT_UNKNOWN"])}]});
    const q=prepare({},change(T,{windows:[]}));
    const d=q.run(1,[T]);
    expect(d).toMatchObject({status:"tentative",visits:[{destinationId:T,availability:"unknown_availability"}]});
    expect(q.verify([d,q.run(2,[]),q.run(3,[])],others(T))).toEqual({valid:true,issues:[],reviewRequired:true});
    const ambiguous=prepare({},change(T,{windows:[{kind:"closed",weekday:1,localDate:null,startMinute:960,endMinute:1080,confirmation:"unknown"}]}));
    expect(ambiguous.run(1,[T]).status).toBe("blocked");
  });
  it("nonfixture recurring event with no date is conditional; dated verified occurrence is scheduled",()=>{
    const catalog={...f.catalog,dataMode:"independent" as const};
    const snapshot:RouteCostSnapshotPort={dataMode:"independent",edges:f.snapshot.edges.map(e=>e.value.kind==="known"?{...e,value:{...e.value,quality:"authorized_independent_estimate"}}:e)};
    const p=prepare({},catalog,snapshot),d=p.run(1,[K]);
    expect(d).toMatchObject({status:"tentative",visits:[{availability:"date_conditional",startMinute:1080}]});
    expect(p.verify([d,p.run(2,[]),p.run(3,[])],others(K)).reviewRequired).toBe(true);
    expect(prepare({startDate:"2027-01-02"},catalog,snapshot).run(1,[K]).status).toBe("tentative");
    const dated={...catalog,destinations:catalog.destinations.map(d=>d.destinationId===K?{...d,windows:[...d.windows,{kind:"event_slot" as const,weekday:null,localDate:"2027-01-02",startMinute:1080,endMinute:1140,confirmation:"verified" as const}]}:d)};
    expect(prepare({startDate:"2027-01-02"},dated,snapshot).run(1,[K]).status).toBe("scheduled");
  });
  it("exact day/start/sequence locks and candidate membership; duplicate or foreign IDs not scheduled",()=>{
    const p=prepare({locks:[{destinationId:K,dayIndex:2,startMinute:1080,sequenceNo:2}]});
    expect(p.run(1,[U,K]).status).toBe("blocked");
    expect(p.run(2,[K])).toMatchObject({status:"blocked",unplaced:[{destinationId:K,reasons:expect.arrayContaining(["LOCK_CONFLICT"])}]});
    expect(p.run(2,[U,K]).visits[1]).toMatchObject({destinationId:K,startMinute:1080,sequenceNo:2});
    expect(p.run(2,[K,K]).status).toBe("blocked");
    expect(p.run(1,["foreign"]).status).toBe("blocked");
  });
  it("departure-dependent graph rechecked before delaying the first leg",()=>{
    const day="2027-01-02";
    const snapshot:RouteCostSnapshotPort={...f.snapshot,edges:f.snapshot.edges.map(e=>e.from===fixtureIds.START&&e.to===fixtureIds.TANAH&&e.value.kind==="known"?{...e,value:{...e.value,scope:{kind:"departure",localDate:day,startMinute:540,endMinute:800},validUntilEpochMs:100000}}:e)};
    const p=prepare({startDate:day},f.catalog,snapshot);
    const d=p.run(1,[T]);
    expect(d.status).toBe("scheduled");
    expect(d.segments.find(s=>s.kind==="road")?.startMinute).toBeLessThan(800);
    expect(p.verify([d,p.run(2,[]),p.run(3,[])],others(T)).valid).toBe(true);
  });
  it("tries later verified opening when an earlier window produces an unusable departure-scoped return",()=>{
    const day="2027-01-02";
    const catalog=change(T,{visitMinutes:60,windows:[...recurring("open_window",600,660),...recurring("open_window",960,1080)]});
    const snapshot:RouteCostSnapshotPort={...f.snapshot,edges:f.snapshot.edges.map(e=>e.from===fixtureIds.TANAH&&e.to===fixtureIds.START&&e.value.kind==="known"?{...e,value:{...e.value,scope:{kind:"departure",localDate:day,startMinute:1020,endMinute:1140},validUntilEpochMs:100000}}:e)};
    const p=prepare({startDate:day,dailyStartMinute:480,dailyEndMinute:1200},catalog,snapshot);
    const d=p.run(1,[T]);
    expect(d).toMatchObject({status:"scheduled",visits:[{startMinute:960,endMinute:1020}],returnMinute:1070});
    expect(p.verify([d,p.run(2,[]),p.run(3,[])],others(T)).valid).toBe(true);
  });
  it("fixture rejected if production requested even after normalized context constructed",()=>{
    const p=prepare(),o={...opts,environment:"production" as const};
    expect(simulateDay(p.context,1,[T],p.graph,o)).toMatchObject({status:"blocked",reasons:expect.arrayContaining(["DATA_RIGHTS_BLOCKED"])});
    expect(validateSchedule(p.context,[p.run(1,[T]),p.run(2,[U,K]),p.run(3,[])],[],p.graph,o).valid).toBe(false);
  });
});
describe("final validator — DB-07 and adversarial replay",()=>{
  const p=prepare(),days=[p.run(1,[T]),p.run(2,[U,K]),p.run(3,[])];
  function replace(i:number,d:DaySimulation){return days.map((x,j)=>j===i?d:x);}
  it("rejects gaps in day indices, incorrect date/zone, duplicate, missing and foreign IDs",()=>{
    expect(p.verify([days[0],days[2]]).valid).toBe(false);
    expect(p.verify(replace(1,{...days[1],dayIndex:3})).valid).toBe(false);
    expect(p.verify(replace(0,{...days[0],localDate:"2027-01-01"})).valid).toBe(false);
    expect(p.verify(replace(2,p.run(3,[T]))).valid).toBe(false);
    expect(p.verify(replace(1,p.run(2,[]))).valid).toBe(false);
    expect(p.verify(days,[{destinationId:"foreign",reasons:["DAY_CAPACITY"]}]).valid).toBe(false);
  });
  it("rejects overlap, forged zero road, skipped meal/check-in, wrong return and shifted fixed visit",()=>{
    const d=days[1];
    for(const segments of [
      d.segments.map(s=>s.kind==="road"?{...s,endMinute:s.startMinute}:s),
      d.segments.map(s=>s.kind==="meal"?{...s,endMinute:910}:s),
      d.segments.filter(s=>s.kind!=="meal"),
      d.segments.filter(s=>s.kind!=="check_in"),
      d.segments.map(s=>s.kind==="visit"&&s.destinationId===K?{...s,startMinute:s.startMinute+1,endMinute:s.endMinute+1}:s),
      d.segments.map(s=>s.kind==="road_buffer"?{...s,venue:"wrong"}:s)
    ])expect(p.verify(replace(1,{...d,segments})).valid).toBe(false);
    expect(p.verify(replace(1,{...d,returnMinute:1189})).valid).toBe(false);
  });
  it("revalidating on changed graph detects late return, removed edge, or unauthorized estimate",()=>{
    const changed:RouteCostSnapshotPort={...f.snapshot,edges:f.snapshot.edges.map(e=>e.from===fixtureIds.ULU&&e.to===fixtureIds.START&&e.value.kind==="known"?{...e,value:{...e.value,durationSeconds:100*60}}:e)};
    const q=prepare({},f.catalog,changed);
    expect(q.verify(days).valid).toBe(false);
    const missing:RouteCostSnapshotPort={...f.snapshot,edges:f.snapshot.edges.filter(e=>e.from!==fixtureIds.ULU||e.to!==fixtureIds.START)};
    expect(prepare({},f.catalog,missing).verify(days)).toMatchObject({valid:false,issues:expect.arrayContaining([expect.objectContaining({code:"ROUTE_UNKNOWN"})])});
  });
  it("20 explicit candidates / seven days remain accounted; no soft visit cap silently drops candidates",()=>{
    const rows=Array.from({length:20},(_,i)=>({...f.catalog.destinations[0],destinationId:`30000000-0000-4000-8000-${String(i+100).padStart(12,"0")}`,visitMinutes:8,windows:recurring("open_window",480,1200)}));
    const catalog={...f.catalog,destinations:rows};
    const p=prepare({days:7,dailyStartMinute:480,dailyEndMinute:1200,selections:rows.map(d=>({destinationId:d.destinationId,required:true,priority:1})),requiredIds:rows.map(d=>d.destinationId)},catalog);
    const d=p.run(1,rows.map(r=>r.destinationId)),days=[d,...Array.from({length:6},(_,i)=>p.run(i+2,[]))];
    expect(d.visits).toHaveLength(20);
    expect(p.verify(days)).toEqual({valid:true,issues:[],reviewRequired:false});
  });
  it("fixed-seed property checks: bounded ordered subsets with varied pace/windows/graph; deterministic, accounted, no overlap",()=>{
    let seed=0x5eedd00d;
    const rand=(max:number)=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed%max;};
    for(let i=0;i<120;i++){
      const ids=[...destinationIds];
      for(let j=ids.length-1;j>0;j--){const k=rand(j+1);[ids[j],ids[k]]=[ids[k],ids[j]];}
      const order=ids.slice(0,1+rand(3));
      const start=480+rand(230),end=1080+rand(241);
      const o={...opts,pace:[PACE_CONFIG.relaxed,PACE_CONFIG.balanced,PACE_CONFIG.packed][rand(3)]};
      const snapshot:RouteCostSnapshotPort={...f.snapshot,edges:f.snapshot.edges.map(e=>e.value.kind==="known"?{...e,value:{...e.value,durationSeconds:1+rand(6600)}}:e)};
      const q=prepare({dailyStartMinute:start,dailyEndMinute:end},f.catalog,snapshot,o);
      const first=q.run(1,order),all=[first,q.run(2,[]),q.run(3,[])];
      expect(q.run(1,order)).toEqual(first);
      expect(q.verify(all,others(...order)),JSON.stringify({i,order,first})).toMatchObject({valid:true});
      expect([...first.visits.map(v=>v.destinationId),...first.unplaced.map(u=>u.destinationId)].sort()).toEqual([...order].sort());
      first.segments.forEach((s,k)=>{expect(s.startMinute).toBeGreaterThanOrEqual(k?first.segments[k-1].endMinute:start);expect(s.endMinute).toBeLessThanOrEqual(end);expect(s.endMinute).toBeGreaterThan(s.startMinute);});
    }
  });
});
