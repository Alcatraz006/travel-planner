import {describe,expect,it} from "vitest";
import {fixture,fixtureIds,destinationIds} from "../itinerary/fixture";
import {recommend,type RecommendationResult} from "../../../src/domain/recommendation/rank";
import {RECOMMENDATION_CONFIG as cfg} from "../../../src/domain/recommendation/config";
import type {AuthorizedCatalogSnapshot,CatalogDestination,PlanInput,VerifiedPriorContext,ScheduleWindow} from "../../../src/domain/itinerary/types";
const f=fixture(),[T,U,K]=destinationIds;
const culture=f.catalog.categoryIds[0],nature="40000000-0000-4000-8000-000000000002",show="40000000-0000-4000-8000-000000000003";
const id=(n:number)=>"90000000-0000-4000-8000-"+String(n).padStart(12,"0");
const base:AuthorizedCatalogSnapshot={...f.catalog,categoryIds:[culture,nature,show],destinations:f.catalog.destinations.map(d=>({...d,sourceStatus:"current"}))};
const input:PlanInput={...f.input,mode:"auto",selections:[],requiredIds:[],locks:[],interests:[culture],excludedIds:[]};
function result(r:RecommendationResult){if(!r.ok)throw Error(JSON.stringify(r.issues));return r;}
function run(patch:Partial<PlanInput>={},catalog=base,prior?:VerifiedPriorContext){return result(recommend({...input,...patch},catalog,"test",prior));}
const replace=(id:string,patch:Partial<CatalogDestination>,catalog=base):AuthorizedCatalogSnapshot=>({...catalog,destinations:catalog.destinations.map(d=>d.destinationId===id?{...d,...patch}:d)});
const rows=(...destinations:CatalogDestination[]):AuthorizedCatalogSnapshot=>({...base,destinations});
const example=(n:number,patch:Partial<CatalogDestination>={}):CatalogDestination=>({...base.destinations[0],destinationId:id(n),name:"Fixture "+n,...patch});
const full=(kind:ScheduleWindow["kind"]="open_window",startMinute:number|null=540,endMinute:number|null=1200):ScheduleWindow[]=>Array.from({length:7},(_,i)=>({kind,startMinute,endMinute,weekday:i+1,localDate:null,confirmation:"verified"}));
describe("WP-06.01 recommendation ranking",()=>{
  it("ENG-02 known culture fixture only; weights and exact factor reasons, deterministic",()=>{
    const r=run();expect(r.pool.map(c=>c.destinationId).sort()).toEqual([...destinationIds].sort());
    expect(r.target).toBe(9);expect(r.warnings).toContain("INSUFFICIENT_CANDIDATES");
    expect(cfg.weights).toEqual({interest:30,window:25,affinity:20,diversity:15,confidence:10});
    expect(Object.values(cfg.weights).reduce((a,b)=>a+b,0)).toBe(100);
    expect(r.recommendations[0].factors).toEqual({interest:30,window:25,affinity:0,diversity:15,confidence:10});
    expect(r.recommendations[0].candidate.reasons).toEqual(["INTEREST_MATCH","WINDOW_MATCH","CATEGORY_DIVERSITY","VERIFIED_CATALOG"]);
    expect(r.recommendations.every(c=>c.score===Object.values(c.factors).reduce((a,b)=>a+b,0)&&c.score>=0&&c.score<=100)).toBe(true);
    expect(run({}, {...base,destinations:[...base.destinations].reverse()})).toEqual(r);
  });
  it("ENG-26 shortage and no match do not invent or fill unrelated candidates",()=>{
    const r=run({interests:[nature]});
    expect(r.pool).toEqual([]);expect(r.recommendations).toEqual([]);expect(r.warnings).toContain("INSUFFICIENT_CANDIDATES");
    const one=run({},replace(U,{categoryIds:[nature]},replace(K,{categoryIds:[show]})));
    expect(one.pool.map(c=>c.destinationId)).toEqual([T]);
  });
  it("keeps all explicit, required, prior locks and unavailable prior entries separately from interest filter",()=>{
    const catalog=replace(T,{disposition:"rights_blocked",name:"NOT ALLOWED"},replace(U,{categoryIds:[nature]}));
    const r=run({days:1,selections:[{destinationId:T,priority:1,required:true},{destinationId:U,priority:2,required:false}],requiredIds:[T],
      locks:[{destinationId:K,dayIndex:1,startMinute:1080}],interests:[nature]},catalog,{previousSelectionIds:[T],editCandidateIds:[K]});
    expect(r.pool.map(c=>c.destinationId)).toEqual([K,T,U]);expect(r.recommendations).toEqual([]);
    expect(r.pool.find(c=>c.destinationId===T)).toMatchObject({name:"Destinasi tidak tersedia",required:true,blockingReasons:["DATA_RIGHTS_BLOCKED"]});
    expect(r.pool.find(c=>c.destinationId===K)?.reasons).toContain("USER_LOCKED");
    expect(JSON.stringify(r.pool)).not.toContain("NOT ALLOWED");
  });
  it("rejects archived/withdrawn, foreign scope, missing duration/venue and excluded before optional ranking",()=>{
    const catalog=rows(example(1),example(2,{disposition:"archived"}),example(3,{disposition:"rights_blocked"}),
      example(4,{regionId:id(999)}),example(5,{visitMinutes:null}),example(6,{venueId:id(98)}),
      example(7,{durationStatus:"unknown"}),example(8),example(9,{categoryIds:[id(98)]}));
    const r=run({excludedIds:[id(8)]},catalog);expect(r.pool.map(c=>c.destinationId)).toEqual([id(1)]);
    expect(r.matchingCount).toBe(1);
  });
  it("respects verified day closure, short windows, unknown events and unknown hours without inventing dates",()=>{
    const catalog=rows(example(1,{windows:full("closed",null,null)}),example(2,{windows:full("open_window",540,550)}),
      example(3,{kind:"event",windows:[]}),example(4,{windows:[]}),example(5,{windows:full().map(w=>({...w,confirmation:"estimated"}))}),
      example(6,{windows:full()}),example(7,{windows:full().map(w=>({...w,weekday:null}))}));
    const r=run({},catalog);expect(r.recommendations.map(x=>x.candidate.destinationId)).toEqual([id(6),id(4),id(5)]);
    expect(r.recommendations.slice(1).every(x=>x.factors.window===10&&x.candidate.reasons.includes("AVAILABILITY_UNVERIFIED")&&!x.candidate.reasons.includes("WINDOW_MATCH"))).toBe(true);
    expect(run({dailyEndMinute:550},catalog).pool).toEqual([]);
  });
  it("fixed slot needs lead and verified start; known recurrence is conditional not promised occurrence",()=>{
    const c=example(1,{kind:"event",visitMinutes:60,checkInMinutes:15,windows:full("event_slot",540,600)});
    expect(run({},rows(c)).pool).toEqual([]);
    expect(run({dailyStartMinute:525},rows(c)).pool).toHaveLength(1);
  });
  it("general default, distinct matching and source confidence not claimed absent evidence",()=>{
    const catalog=rows(example(1,{sourceStatus:undefined,categoryIds:[culture,culture,nature]}),example(2,{durationStatus:"estimated",sourceStatus:"current"}));
    const generic=run({interests:[]},catalog);
    expect(generic.recommendations.every(x=>x.factors.interest===15&&x.factors.confidence===5&&x.candidate.reasons.includes("GENERAL_DEFAULT")&&!x.candidate.reasons.includes("INTEREST_MATCH")&&!x.candidate.reasons.includes("VERIFIED_CATALOG"))).toBe(true);
    const r=run({interests:[culture,show]},catalog);
    expect(r.recommendations.find(x=>x.candidate.destinationId===id(1))?.factors.interest).toBe(15);
  });
  it("recomputes diversity and geographic affinity with non-stacking scores",()=>{
    const catalog=rows(example(1,{categoryIds:[culture]}),example(2,{categoryIds:[culture]}),example(3,{categoryIds:[nature],venueId:fixtureIds.ULU}));
    const r=run({interests:[]},catalog);
    expect(r.recommendations[0].factors.diversity).toBe(15);
    // Second shares first venue (20) and loses same category diversity; never stack geographic points.
    expect(r.recommendations[1]).toMatchObject({candidate:{destinationId:id(2)},factors:{affinity:20,diversity:0}});
    expect(r.recommendations[2].factors.diversity).toBe(15);
    expect(r.recommendations[1].candidate.reasons).toContain("SAME_VENUE");
  });
  it("scores approved area and independent coordinates only, including 30 km and no contradictory area bonus",()=>{
    const catalog=rows(example(1,{venueId:fixtureIds.TANAH}),example(2,{venueId:fixtureIds.ULU}));
    const geo=(distance:number,area:boolean)=>({...catalog,venues:catalog.venues.map(v=>({...v,affinity:{approvedAreaId:area?"A":v.id,independentCoordinates:{latitude:0,longitude:v.id===fixtureIds.START?0:v.id===fixtureIds.TANAH?distance:2}}}))});
    expect(run({days:1},geo(0.05,true)).recommendations[0].factors.affinity).toBe(15);
    expect(run({days:1},geo(0.05,false)).recommendations[0].factors.affinity).toBe(10);
    expect(run({days:1},geo(0.2,true)).recommendations[0].factors.affinity).toBe(5);
    expect(run({days:1},geo(0.5,true)).recommendations[0].factors.affinity).toBe(0);
  });
  it("score ties use feasible-day scarcity followed by UUID; input array order does not bias results",()=>{
    const c=example(1,{windows:[{kind:"open_window",weekday:null,localDate:"2026-12-23",startMinute:540,endMinute:1200,confirmation:"verified"},...full("closed",null,null)]});
    // Dated positives replace recurring closures for one day.
    const r=run({startDate:"2026-12-23",startPoint:null},rows(example(2,{windows:full()}),c));
    expect(r.recommendations[0].candidate.destinationId).toBe(id(1));expect(r.recommendations[0].feasibleDays).toBe(1);
  });
  it("pre-rank capped 200, final capped 20, explicit outside first 200 preserved, no input mutation",()=>{
    const catalog=rows(...Array.from({length:230},(_,i)=>example(230-i)));
    const patch:Partial<PlanInput>={days:7,pace:"packed",selections:[{destinationId:id(230),required:true,priority:1}]};
    const before=JSON.stringify(catalog),r=run(patch,catalog);
    expect(r.preRankCount).toBe(200);expect(r.matchingCount).toBe(229);expect(r.truncated).toBe(true);
    expect(r.pool).toHaveLength(20);expect(r.pool[0].destinationId).toBe(id(230));
    expect(new Set(r.pool.map(c=>c.destinationId)).size).toBe(20);expect(r.warnings).toContain("SEARCH_LIMIT");
    expect(r.recommendations.every(x=>x.candidate.destinationId<=id(200))).toBe(true);expect(JSON.stringify(catalog)).toBe(before);
    const all=run({days:1,selections:Array.from({length:20},(_,i)=>({destinationId:id(i+1),required:false,priority:0}))},catalog);
    expect(all.target).toBe(20);expect(all.pool).toHaveLength(20);expect(all.recommendations).toEqual([]);
  });
  it("invalid mode or scope, duplicate rows, production fixture and unknown category fail closed",()=>{
    expect(recommend({...input,mode:"manual"},base,"test").ok).toBe(false);
    expect(recommend(input,base,"production").ok).toBe(false);
    expect(recommend(input,{...base,region:{...base.region,supported:false}},"test").ok).toBe(false);
    expect(recommend(input,rows(example(1),example(1)),"test").ok).toBe(false);
    expect(recommend({...input,interests:[id(9)]},base,"test").ok).toBe(false);
  });
});
