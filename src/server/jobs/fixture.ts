import source from "../../../docs/technical/Travel-Planner-Itinerary-Engine-Fixtures-v0.1.json";
import {planSchema} from "../../domain/itinerary/input";
import type {AuthorizedCatalogSnapshot,CatalogDestination,ScheduleWindow} from "../../domain/itinerary/types";
import type {DirectedCost,RouteCostSnapshotPort} from "../../domain/itinerary/graph";
const baseline=source.baseline;
import {FIXTURE_INTEREST as categoryId,FIXTURE_NO_MATCH} from "../../shared/contracts/fixture-categories";
export const fixtureIds={START:baseline.originVenueId,TANAH:"30000000-0000-4000-8000-000000000002",ULU:"30000000-0000-4000-8000-000000000003"};
export const destinationIds=baseline.catalog.map(x=>x.destinationId);
function venueId(code:string){
  if(code==="START"||code==="TANAH"||code==="ULU")return fixtureIds[code];
  throw Error("Unrecognized fixture venue");
}
export function fixture(){
  const input=planSchema.parse(structuredClone(baseline.api.request.input));
  const destinations:CatalogDestination[]=baseline.catalog.map(row=>{
    if(row.scheduleKind!=="recurring_fixture"&&row.scheduleKind!=="fixed_fixture")throw Error("Unknown fixture schedule");
    if(row.window.length!==2||row.window[0]<0||row.window[1]>1440||row.window[0]>=row.window[1])throw Error("Invalid fixture window");
    const event=row.scheduleKind==="fixed_fixture";
    // Synthetic fixture intentionally applies on all 7 ISO weekdays; never real opening evidence.
    const windows:ScheduleWindow[]=Array.from({length:7},(_,i)=>({kind:event?"event_slot":"open_window",weekday:i+1,localDate:null,startMinute:row.window[0],endMinute:row.window[1],confirmation:"verified"}));
    return {destinationId:row.destinationId,regionId:input.regionId,name:row.name,kind:event?"event":"attraction",disposition:"published",categoryIds:[categoryId],
      venueId:venueId(row.venue),visitMinutes:row.visitMinutes,durationStatus:"verified",windows,checkInMinutes:row.checkInMinutes};
  });
  if(baseline.timeZone!=="Asia/Makassar")throw Error("Invalid fixture zone");
  const catalog:AuthorizedCatalogSnapshot={dataMode:"fixture",region:{id:input.regionId,timeZone:baseline.timeZone,supported:true,published:true},
    venues:Object.values(fixtureIds).map(id=>({id,regionId:input.regionId,permitted:true})),categoryIds:[categoryId,FIXTURE_NO_MATCH],destinations};
  const edges:DirectedCost[]=Object.entries(baseline.directedRoadMinutes).flatMap(([from,row])=>Object.entries(row).filter(([to])=>to!==from).map(([to,minutes])=>({
    from:venueId(from),to:venueId(to),transport:"car",value:{kind:"known",durationSeconds:minutes*60,quality:"fixture",permittedForScheduling:true,validUntilEpochMs:null,scope:{kind:"static"}},
  })));
  const snapshot:RouteCostSnapshotPort={dataMode:"fixture",edges};
  return {input,catalog,snapshot,baseline,caseSpecs:source.caseSpecs};
}
