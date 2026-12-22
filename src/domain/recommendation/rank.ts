import {normalizeContext,safeAffinity} from "../itinerary/normalize";
import {manualCandidates} from "../itinerary/manual-candidate";
import {affinityDistanceKm} from "../itinerary/affinity";
import type {AuthorizedCatalogSnapshot,Candidate,Environment,NormalizedContext,VerifiedPriorContext,AffinityEvidence,ResolvedVenue} from "../itinerary/types";
import {PACE_CONFIG} from "../itinerary/types";
import type {InputIssue} from "../itinerary/input";
import type {ReasonCode} from "../itinerary/reasons";
import {preRankRows,evaluateOptional,type Eligible} from "./eligibility";
import {RECOMMENDATION_CONFIG as cfg} from "./config";
type Anchor={venue:ResolvedVenue|null;affinity?:AffinityEvidence};
type Factors=Readonly<{interest:number;window:number;affinity:number;diversity:number;confidence:number}>;
export type Recommendation=Readonly<{candidate:Candidate;score:number;factors:Factors;feasibleDays:number;rank:number}>;
export type RecommendationResult={ok:false;issues:readonly InputIssue[]}|{ok:true;context:NormalizedContext;pool:readonly Candidate[];
  recommendations:readonly Recommendation[];target:number;matchingCount:number;preRankCount:number;eligibleCount:number;truncated:boolean;warnings:readonly ReasonCode[]};
const cmp=(a:string,b:string)=>a<b?-1:a>b?1:0;
function geographic(c:Candidate,anchors:readonly Anchor[]):{points:number;reason?:ReasonCode}{
  let best:{points:number;reason?:ReasonCode}={points:0};
  for(const a of anchors){
    if(!c.venue||!a.venue)continue;
    const km=affinityDistanceKm(c.affinity?.independentCoordinates,a.affinity?.independentCoordinates);
    const match=c.venue.id===a.venue.id?{points:cfg.weights.affinity,reason:"SAME_VENUE" as const}:
      c.affinity?.approvedAreaId&&c.affinity.approvedAreaId===a.affinity?.approvedAreaId&&(km===null||km<=10)?{points:cfg.sameArea,reason:"SAME_AREA" as const}:
      km!==null&&km<=10?{points:cfg.near10km,reason:"NEARBY_AFFINITY" as const}:
      km!==null&&km<=30?{points:cfg.near30km,reason:"NEARBY_AFFINITY" as const}:{points:0};
    if(match.points>best.points)best=match;
  }
  return best;
}
function score(e:Eligible,context:NormalizedContext,anchors:readonly Anchor[],represented:ReadonlySet<string>,rank:number):Recommendation{
  const c=e.candidate,interests=context.input.interests,matched=c.categoryIds.filter(id=>interests.includes(id)).length;
  const interest=interests.length?Math.min(cfg.weights.interest,Math.floor(cfg.weights.interest*matched/Math.max(1,Math.min(interests.length,c.categoryIds.length)))):cfg.neutralInterest;
  const geo=geographic(c,anchors);
  const diversity=c.categoryIds.some(id=>!represented.has(id))?cfg.weights.diversity:0;
  const factors={interest,window:e.windowPoints,affinity:geo.points,diversity,confidence:e.confidencePoints};
  const reasons:ReasonCode[]=[];
  if(interest>0)reasons.push(interests.length?"INTEREST_MATCH":"GENERAL_DEFAULT");
  reasons.push(e.windowPoints===cfg.weights.window?"WINDOW_MATCH":"AVAILABILITY_UNVERIFIED");
  if(geo.reason)reasons.push(geo.reason);
  if(diversity)reasons.push("CATEGORY_DIVERSITY");
  if(e.confidencePoints===cfg.weights.confidence)reasons.push("VERIFIED_CATALOG");
  const total=Object.values(factors).reduce((sum,x)=>sum+x,0);
  return {candidate:{...c,originalIndex:context.explicit.length+rank-1,reasons,recommendationScore:total},score:total,factors,feasibleDays:e.feasibleDays,rank};
}
/** Pure Plan-for-Me candidate strategy. Never schedules, persists, or calls a provider.
 * Only fresh generate is ranked; callers with prior edits must use the approved edit workflow.
 */
export function recommend(raw:unknown,catalog:AuthorizedCatalogSnapshot,environment:Environment,prior?:VerifiedPriorContext):RecommendationResult{
  const prepared=normalizeContext(raw,catalog,environment,prior);
  if(!prepared.ok)return prepared;
  const context=prepared.context;
  if(context.input.mode!=="auto")return {ok:false,issues:[{code:"VALIDATION_FAILED",field:"mode"}]};
  const pace=PACE_CONFIG[context.input.pace],explicit=manualCandidates(context,pace).map(r=>r.candidate);
  const target=Math.max(explicit.length,Math.min(cfg.maxFinal,context.input.days*pace.softVisitTarget));
  const query=preRankRows(context,catalog);
  const options=query.rows.flatMap(row=>{const e=evaluateOptional(row,catalog,context,pace);return e?[e]:[];});
  const represented=new Set(explicit.flatMap(c=>c.categoryIds));
  const anchors:Anchor[]=explicit.filter(c=>!c.blockingReasons.length&&c.venue).map(c=>({venue:c.venue,affinity:c.affinity}));
  if(context.start)anchors.push({venue:context.start,affinity:safeAffinity(context.start.id,catalog)});
  const remaining=[...options],recommendations:Recommendation[]=[];
  while(explicit.length+recommendations.length<target&&remaining.length){
    const top=remaining.map(e=>score(e,context,anchors,represented,recommendations.length+1))
      .sort((a,b)=>b.score-a.score||a.feasibleDays-b.feasibleDays||cmp(a.candidate.destinationId,b.candidate.destinationId))[0];
    recommendations.push(top);
    remaining.splice(remaining.findIndex(e=>e.candidate.destinationId===top.candidate.destinationId),1);
    anchors.push({venue:top.candidate.venue,affinity:top.candidate.affinity});
    for(const id of top.candidate.categoryIds)represented.add(id);
  }
  const pool=[...explicit,...recommendations.map(r=>r.candidate)];
  const warnings=[...context.reasons];
  if(query.matchingCount>query.rows.length)warnings.push("SEARCH_LIMIT");
  if(pool.length<target)warnings.push("INSUFFICIENT_CANDIDATES");
  return {ok:true,context,pool,recommendations,target,matchingCount:query.matchingCount,preRankCount:query.rows.length,eligibleCount:options.length,
    truncated:query.matchingCount>query.rows.length,warnings:[...new Set(warnings)]};
}
