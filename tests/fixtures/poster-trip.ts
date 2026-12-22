import {fixture} from "../../src/server/jobs/fixture";
import {solveFixture} from "../../src/server/jobs/solver";
import type {Trip,Revision,GenerationRequest} from "../../src/shared/contracts/generated";
export const posterTripId="91000000-0000-4000-8000-000000000021";
const stamp="2026-12-22T00:00:00Z",rid="91000000-0000-4000-8000-000000000022";
export const longTitle=("Jurnal perjalanan bersama keluarga — "+"PetualanganBali".repeat(6)).slice(0,120);
export function posterTrip(stress=false):Trip{
  const input=fixture().input;
  const q:GenerationRequest={intent:"generate",input,cloudContext:null,edit:null};
  const p=solveFixture(q).result!;
  // Only synthetic test sentinels. Never copied into poster projection.
  p.input={...p.input,startDate:"2026-12-27",startPoint:{kind:"user_coordinates",label:"PRIVATE_HOTEL_ADDRESS",latitude:-8.12345,longitude:115.98765},endPoint:{kind:"provider_place",label:"PRIVATE_END",placeId:"RAW_PROVIDER_SECRET"}};
  if(stress){
    p.input={...p.input,days:7};
    p.candidates=Array.from({length:20},(_,i)=>({destinationId:"92000000-0000-4000-8000-"+String(i+1).padStart(12,"0"),name:("Destinasi sintetis "+(i+1)+" "+"Superpanjang".repeat(12)).slice(0,160),origin:"explicit",required:true,reasonCodes:["PRIVATE_REASON"],visitMinutes:20}));
    p.days=Array.from({length:7},(_,i)=>({dayIndex:i+1,localDate:null,startMinute:480,endMinute:1200,status:i<5?"planned":"flexible",items:p.candidates.slice(i*4,(i+1)*4).map((c,j)=>({destinationId:c.destinationId,sequenceNo:j+1,startMinute:480+j*70,visitMinutes:20,locked:false,scheduleStatus:"estimated"}))}));
  }
  const title=stress?longTitle:"Judul pribadi fixture";
  const r:Revision={id:rid,tripId:posterTripId,version:1,baseRevisionId:null,acceptedAt:stamp,status:p.status,titleSnapshot:title,proposal:p,partialAcknowledged:p.status==="partial"};
  return {id:posterTripId,title,regionId:input.regionId,status:"saved",rowVersion:2,activeRevisionId:rid,updatedAt:stamp,draft:{title,input},activeRevision:r};
}
