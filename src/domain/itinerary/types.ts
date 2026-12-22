import type {Lock,PlanInput,ScheduleWindow} from "../../shared/contracts/generated";
import type {ReasonCode} from "./reasons";
export type {Lock,PlanInput,ScheduleWindow};
export type Environment="local"|"test"|"production";
export type DataMode="fixture"|"independent"|"authorized_provider_assisted";
export type IndonesianTimeZone="Asia/Jakarta"|"Asia/Makassar"|"Asia/Jayapura";
export type Interval=Readonly<{start:number;end:number}>;
export type DayContext=Readonly<{dayIndex:number;localDate:string|null;weekday:number|null;timeZone:IndonesianTimeZone;window:Interval}>;
/** Optional fields from a rights-reviewed independent catalog projection, never PlanInput/provider data. */
export type AffinityEvidence=Readonly<{approvedAreaId?:string;independentCoordinates?:Readonly<{latitude:number;longitude:number}>}>;
export type Venue=Readonly<{id:string;regionId:string;permitted:boolean;affinity?:AffinityEvidence}>;
export type CatalogDestination=Readonly<{
  destinationId:string;regionId:string;name:string;kind:"attraction"|"event"|"experience";
  disposition:"published"|"archived"|"rights_blocked";categoryIds:readonly string[];
  /** Current source attestation from the authorized projection; absent means not verified for ranking. */
  sourceStatus?:"current"|"uncertain";
  venueId:string|null;visitMinutes:number|null;durationStatus:"verified"|"estimated"|"unknown";
  windows:readonly ScheduleWindow[];checkInMinutes?:number;
}>;
/** Trusted application projection, not client authority. No raw provider data or credentials. */
export type AuthorizedCatalogSnapshot=Readonly<{
  dataMode:DataMode;region:Readonly<{id:string;timeZone:IndonesianTimeZone;supported:boolean;published:boolean}>;
  venues:readonly Venue[];categoryIds:readonly string[];destinations:readonly CatalogDestination[];
}>;
export type VerifiedPriorContext=Readonly<{previousSelectionIds:readonly string[];editCandidateIds:readonly string[]}>;
export type ResolvedVenue=Readonly<{kind:"venue";id:string}>;
export type Candidate=Readonly<{
  destinationId:string;name:string;origin:"explicit"|"recommended";kind:CatalogDestination["kind"];
  required:boolean;priority:number;originalIndex:number;recommendationScore?:number;categoryIds:readonly string[];
  venue:ResolvedVenue|null;affinity?:AffinityEvidence;visitMinutes:number|null;durationStatus:CatalogDestination["durationStatus"];
  windows:readonly ScheduleWindow[];checkInMinutes:number|null;lock:Readonly<Lock>|null;
  reasons:readonly ReasonCode[];blockingReasons:readonly ReasonCode[];
}>;
export type NormalizedContext=Readonly<{
  input:Readonly<PlanInput>;dataMode:DataMode;timeZone:IndonesianTimeZone;days:readonly DayContext[];
  start:ResolvedVenue|null;end:ResolvedVenue|null;explicit:readonly Candidate[];reasons:readonly ReasonCode[];
}>;
/** Configuration proposals for deterministic local/test computation, not provider permission. */
export type PaceConfig=Readonly<{roadBufferMinutes:number;sameVenueTransferMinutes:number;lunchReserveMinutes:number;eventCheckInMinutes:number;softVisitTarget:number}>;
export const PACE_CONFIG:Readonly<Record<PlanInput["pace"],PaceConfig>>=Object.freeze({
  relaxed:Object.freeze({roadBufferMinutes:10,sameVenueTransferMinutes:5,lunchReserveMinutes:45,eventCheckInMinutes:15,softVisitTarget:3}),
  balanced:Object.freeze({roadBufferMinutes:8,sameVenueTransferMinutes:5,lunchReserveMinutes:45,eventCheckInMinutes:15,softVisitTarget:4}),
  packed:Object.freeze({roadBufferMinutes:5,sameVenueTransferMinutes:5,lunchReserveMinutes:30,eventCheckInMinutes:15,softVisitTarget:5}),
});
