import {navigationLinks} from "./navigation";
import {z} from "zod";
import {randomUUID} from "node:crypto";
import {fixture} from "../jobs/fixture";
import {createTravelGraph,type RouteCostSnapshotPort} from "../../domain/itinerary/graph";
import {resolvePoint,resolveVenue} from "../../domain/itinerary/normalize";
import {PACE_CONFIG,type ResolvedVenue} from "../../domain/itinerary/types";
import {proposalSchema,uuid} from "../jobs/contracts";
import {disabledAccountVerifier,IdentityError,type GuestIdentity,type Actor} from "../security/identity";
import {errorResponse} from "../security/guest-handler";
import type {Proposal,RoutePreview,RoutePreviewRequest,RouteStop} from "../../shared/contracts/generated";

export const previewSchema=z.strictObject({
  target:z.discriminatedUnion("kind",[z.strictObject({kind:z.literal("proposal"),generationId:uuid}),z.strictObject({kind:z.literal("revision"),tripId:uuid,revisionId:uuid})]),
  dayIndex:z.number().int().min(1).max(7),
}) satisfies z.ZodType<RoutePreviewRequest>;
export type PreviewAdmission={kind:"missing"|"expired"|"invalid_day"|"replay"|"limited"}|{kind:"admitted";proposal:Proposal};
export interface PreviewStore { admitPreview(actor:Actor,key:string,id:string,day:number):PreviewAdmission }

export function projectPreview(raw:Proposal,dayIndex:number,snapshot:RouteCostSnapshotPort=fixture().snapshot):RoutePreview{
  const p=proposalSchema.parse(raw),day=p.days.find(d=>d.dayIndex===dayIndex);
  if(!day||snapshot.dataMode!=="fixture")throw Error("Invalid fixture preview");
  const f=fixture(),graph=createTravelGraph(f.catalog.venues.map(v=>v.id),snapshot);
  const warnings:RoutePreview["warnings"]=[{code:"FIXTURE_ONLY",severity:"info",affectedIds:[],message:"Rute sintetis untuk pengujian, bukan ETA atau navigasi nyata.",suggestedAction:null}];
  const base={dayIndex,warnings,dayNavigationUrl:null,attribution:null};
  if(!day.items.length)return {...base,status:"not_needed",stops:[],legs:[]};
  const points:{stop:RouteStop;venue:ResolvedVenue|null;departure:number}[]=[];
  const add=(kind:RouteStop["kind"],destinationId:string|null,label:string,venue:ResolvedVenue|null,departure:number)=>{
    points.push({stop:{sequenceNo:points.length,kind,destinationId,label,navigationUrl:null},venue,departure});
  };
  add("start",null,p.input.startPoint?.label??"Titik awal belum diketahui",resolvePoint(p.input.startPoint,f.catalog),day.startMinute);
  for(const item of [...day.items].sort((a,b)=>a.sequenceNo-b.sequenceNo)){
    const row=f.catalog.destinations.find(d=>d.destinationId===item.destinationId&&d.disposition==="published"&&d.regionId===p.input.regionId);
    if(!row||item.sequenceNo!==points.length)throw Error("Invalid canonical stop");
    add("visit",row.destinationId,row.name,resolveVenue(row.venueId,f.catalog),item.startMinute+item.visitMinutes);
  }
  add("end",null,p.input.endPoint?.label??"Titik akhir belum diketahui",resolvePoint(p.input.endPoint,f.catalog),day.endMinute);
  const legs:RoutePreview["legs"]=points.slice(1).map((to,i)=>{
    const from=points[i],cost=graph.cost(from.venue,to.venue,{localDate:day.localDate,departureMinute:from.departure,environment:"local",asOfEpochMs:0},PACE_CONFIG[p.input.pace]);
    return {fromSequence:from.stop.sequenceNo,toSequence:to.stop.sequenceNo,status:cost.status==="known"?"fixture_only":"unknown",
      durationSeconds:cost.status==="known"?cost.driveSeconds:null,distanceMeters:null,encodedPolyline:null,estimatedAt:null};
  });
  const known=legs.filter(l=>l.status==="fixture_only").length;
  if(known!==legs.length)warnings.push({code:"ROUTE_UNKNOWN",severity:"warning",affectedIds:[],message:"Sebagian atau seluruh durasi perjalanan belum diketahui.",suggestedAction:"REVIEW_DATA"});
  const navigation=navigationLinks(points.map(({stop})=>({sequenceNo:stop.sequenceNo,kind:stop.kind,source:"fixture",publicQuery:null})),"fixture");
  return {...base,dayNavigationUrl:navigation.dayNavigationUrl,status:known===legs.length?"fixture_only":known?"partial":"unavailable",stops:points.map((p,i)=>({...p.stop,navigationUrl:navigation.stops[i].navigationUrl})),legs};
}
export function previewHandler(store:PreviewStore|null,identity:GuestIdentity|null){
  return async(request:Request):Promise<Response>=>{
    const id=randomUUID(),err=(status:number,code:string)=>errorResponse(status,code,"Pratinjau rute tidak tersedia. Tinjau itinerary atau coba lagi secara eksplisit.",id);
    try{
      if(!store||!identity)return err(503,"SERVICE_UNAVAILABLE");
      const actor=await identity.resolve(request.headers,disabledAccountVerifier,true);
      const key=request.headers.get("idempotency-key")??"";
      if(!/^[A-Za-z0-9._~-]{16,128}$/.test(key)||!/^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(request.headers.get("content-type")??""))return err(400,"MALFORMED_REQUEST");
      const reader=request.body?.getReader();if(!reader)return err(400,"MALFORMED_REQUEST");
      const chunks:Uint8Array[]=[];let size=0;
      for(;;){const {value,done}=await reader.read();if(done)break;size+=value.length;if(size>4096){void reader.cancel().catch(()=>{});return err(413,"PAYLOAD_TOO_LARGE");}chunks.push(value);}
      let raw:unknown;try{raw=JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(Buffer.concat(chunks)));}catch{return err(400,"MALFORMED_REQUEST");}
      const parsed=previewSchema.safeParse(raw);if(!parsed.success)return err(422,"VALIDATION_FAILED");
      const {target,dayIndex}=parsed.data;
      // Revision read/acceptance is not implemented until Phase 08; never treat IDs as authorization.
      if(target.kind==="revision")return err(404,"RESOURCE_NOT_FOUND");
      const admission=store.admitPreview(actor,key,target.generationId,dayIndex);
      switch(admission.kind){
        case "missing":return err(404,"RESOURCE_NOT_FOUND");
        case "expired":return err(410,"GENERATION_EXPIRED");
        case "invalid_day":return err(422,"VALIDATION_FAILED");
        case "replay":return err(409,"LIVE_REPLAY_NOT_AVAILABLE");
        case "limited":return err(429,"RATE_LIMITED");
        case "admitted":return Response.json(projectPreview(admission.proposal,dayIndex),{headers:{"Cache-Control":"no-store","X-Request-ID":id}});
      }
    }catch(e){if(e instanceof IdentityError)return errorResponse(e.status,e.code,e.message,id);return err(503,"SERVICE_UNAVAILABLE");}
  };
}
