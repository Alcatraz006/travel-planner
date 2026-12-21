import {describe,expect,it} from "vitest";
import {fixture,fixtureIds} from "./fixture";
import {createTravelGraph,type DirectedCost,type TravelContext} from "../../../src/domain/itinerary/graph";
import {PACE_CONFIG,type ResolvedVenue} from "../../../src/domain/itinerary/types";
const {START,TANAH,ULU}=fixtureIds;
const venue=(id:string):ResolvedVenue=>({kind:"venue",id});
const ctx:TravelContext={localDate:null,departureMinute:600,asOfEpochMs:1,environment:"test"};
const pace=PACE_CONFIG.relaxed;
const nodes=Object.values(fixtureIds);
describe("WP-05.01 directed transient travel graph",()=>{
  it("ENG-13 fixture asymmetry and right rounding + separate buffer",()=>{
    const {snapshot}=fixture(),graph=createTravelGraph(nodes,snapshot);
    expect(graph.cost(venue(START),venue(TANAH),ctx,pace)).toMatchObject({status:"known",driveSeconds:2700,driveMinutes:45,bufferMinutes:10,occupiedMinutes:55,quality:"fixture"});
    expect(graph.cost(venue(TANAH),venue(START),ctx,pace)).toMatchObject({status:"known",driveMinutes:40,occupiedMinutes:50});
    expect(graph.cost(venue(TANAH),venue(ULU),ctx,pace)).toMatchObject({driveMinutes:80});
    expect(graph.cost(venue(ULU),venue(TANAH),ctx,pace)).toMatchObject({driveMinutes:85});
  });
  it("ENG-11 missing return cost is null even if opposite edge exists",()=>{
    const {snapshot}=fixture(),graph=createTravelGraph(nodes,{...snapshot,edges:snapshot.edges.filter(e=>!(e.from===ULU&&e.to===START))});
    expect(graph.cost(venue(ULU),venue(START),ctx,pace)).toEqual({status:"unknown",driveSeconds:null,driveMinutes:null,occupiedMinutes:null,reason:"ROUTE_UNKNOWN"});
    expect(graph.cost(venue(START),venue(ULU),ctx,pace)).toMatchObject({status:"known",driveMinutes:35});
  });
  it("ENG-14 same approved physical venue has no motor drive and 5 min transfer, unknown label/node not zero",()=>{
    const {snapshot}=fixture(),graph=createTravelGraph(nodes,snapshot);
    expect(graph.cost(venue(ULU),venue(ULU),ctx,pace)).toMatchObject({status:"known",kind:"same_venue",driveSeconds:0,driveMinutes:0,bufferMinutes:5,occupiedMinutes:5});
    expect(graph.cost(venue("missing"),venue("missing"),ctx,pace)).toMatchObject({status:"unknown",driveMinutes:null});
    expect(graph.cost(null,venue(START),ctx,pace)).toMatchObject({status:"unknown",reason:"VENUE_UNRESOLVED"});
  });
  it("unknown/zero/repeated/unlicensed/stale and out of context costs never usable; explicit unreachable distinct",()=>{
    const edge:DirectedCost={from:START,to:TANAH,transport:"car",value:{kind:"known",durationSeconds:61,quality:"authorized_independent_estimate",permittedForScheduling:true,validUntilEpochMs:10,scope:{kind:"static"}}};
    const value=edge.value;if(value.kind!=="known")throw Error("bad test fixture");
    const run=(edges:DirectedCost[],context=ctx)=>createTravelGraph(nodes,{dataMode:"independent",edges}).cost(venue(START),venue(TANAH),context,pace);
    expect(run([edge])).toMatchObject({status:"known",driveMinutes:2,occupiedMinutes:12});
    for(const durationSeconds of [0,-1,NaN,1.5,Infinity])expect(run([{...edge,value:{...value,durationSeconds}}])).toMatchObject({status:"unknown",driveMinutes:null});
    expect(run([edge,edge])).toMatchObject({status:"unknown"});
    expect(run([{...edge,value:{...value,permittedForScheduling:false}}])).toMatchObject({status:"unknown",reason:"DATA_RIGHTS_BLOCKED"});
    expect(run([edge],{...ctx,asOfEpochMs:10})).toMatchObject({status:"unknown",reason:"ESTIMATE_STALE"});
    const band:DirectedCost={...edge,value:{...value,scope:{kind:"departure",localDate:"2027-01-01",startMinute:600,endMinute:700}}};
    expect(run([band])).toMatchObject({status:"unknown",reason:"ESTIMATE_STALE"});
    expect(run([band],{...ctx,localDate:"2027-01-01"})).toMatchObject({status:"known"});
    expect(run([band],{...ctx,localDate:"2027-01-01",departureMinute:700})).toMatchObject({status:"unknown"});
    expect(run([{...edge,value:{...value,kind:"unreachable",durationSeconds:null}}])).toMatchObject({status:"unreachable",driveMinutes:null});
    expect(run([{...edge,value:{kind:"unknown",durationSeconds:null}}])).toMatchObject({status:"unknown",driveMinutes:null});
  });
  it("fixture graph rejects production even on diagonal and does not mutate snapshot",()=>{
    const {snapshot}=fixture(),before=structuredClone(snapshot);
    const graph=createTravelGraph(nodes,snapshot);
    expect(graph.cost(venue(START),venue(TANAH),{...ctx,environment:"production"},pace)).toMatchObject({status:"unknown",reason:"DATA_RIGHTS_BLOCKED"});
    expect(graph.cost(venue(ULU),venue(ULU),{...ctx,environment:"production"},pace)).toMatchObject({status:"unknown",reason:"DATA_RIGHTS_BLOCKED"});
    expect(snapshot).toEqual(before);
  });
});
