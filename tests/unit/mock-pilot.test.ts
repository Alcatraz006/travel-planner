import {describe,it,expect} from "vitest";
import {evaluateMockPilot} from "../integration/pilot/mock-pilot";
import cohort from "../integration/pilot/mock-cohort.json";

describe("WP-10.02 offline synthetic pilot rehearsal",()=>{
  it("calculates mode-specific and pooled denominators, not averages of proportions",()=>{
    const r=evaluateMockPilot(cohort);
    expect(r.realParticipants).toBe(0);
    expect(r.rolloutAuthorized).toBe(false);
    expect(r.overall.activation).toEqual({numerator:5,denominator:6,value:5/6});
    expect(r.byMode.manual.activation.value).toBe(2/3);
    expect(r.byMode.auto.activation.value).toBe(1);
    expect(r.overall.medianTimeToValueSec).toBe(210);
    expect(r.byMode.manual.medianTimeToValueSec).toBe(220);
    expect(r.byMode.auto.medianTimeToValueSec).toBe(210);
    expect(r.overall.technicalSuccess.value).toBe(5/6);
    expect(r.byMode.auto.technicalSuccess.value).toBe(3/4);
    expect(r.overall.integrity.value).toBe(1);
    expect(r.overall.saveShare.value).toBe(3/5); // save+share not double counted
    expect(r.overall.satisfaction.value).toBe(4);
    expect(r.byMode.auto.satisfaction.value).toBe(11/3);
    expect(r.byMode.manual.recommendationAcceptance.value).toBeNull();
    expect(r.byMode.auto.recommendationAcceptance.value).toBe(7/9);
    expect(r.overall.pairedBaseline).toEqual({count:5,medianSecondsSaved:90});
    expect(r.costPerSuccessfulIdr.value).toBe(0);
    expect(r.quota.warning).toBe(true);
    expect(r.targets.auto.technicalSuccess).toBe(false);
    expect(r.targets.auto.satisfaction).toBe(false);
    expect(r.outcome).toBe("REVIEW_REQUIRED");
  });
  it("does not treat missing results, scores, or candidate counts as zero/100% success",()=>{
    const sessions=cohort.sessions.map(s=>({...s,attempts:[],saved:false,shared:false,satisfaction:null,recommendations:null}));
    const r=evaluateMockPilot({...cohort,sessions});
    expect(r.overall.activation.value).toBe(0);
    expect(r.overall.medianTimeToValueSec).toBeNull();
    expect(r.overall.technicalSuccess.value).toBeNull();
    expect(r.overall.saveShare.value).toBeNull();
    expect(r.overall.satisfaction.value).toBeNull();
    expect(r.costPerSuccessfulIdr.value).toBeNull();
    expect(r.outcome).toBe("REVIEW_REQUIRED");
  });
  it("can pass a deliberately positive synthetic control without authorizing real beta",()=>{
    const sessions=cohort.sessions.map(s=>({...s,regionSelected:true,attempts:[{outcome:"ready",integrity:true,elapsedSec:200}],saved:true,satisfaction:5,recommendations:s.mode==="auto"?{scheduled:3,retained:3}:null}));
    const r=evaluateMockPilot({...cohort,sessions,simulatedQuotaUsed:204});
    expect(r.outcome).toBe("REHEARSAL_PASS");
    expect(r.quota.warning).toBe(false);
    expect(r.rolloutAuthorized).toBe(false);
  });
  it.each(["privacy","critical","budget","unauthorized-access","data-rights"])("stops on %s",incident=>{
    expect(evaluateMockPilot({...cohort,incidents:[incident]}).outcome).toBe("STOP");
  });
  it.each([205,255,256])("quota boundary %i",used=>{
    const r=evaluateMockPilot({...cohort,simulatedQuotaUsed:used});
    expect(r.quota.warning).toBe(true);
    expect(r.stops.includes("quota-exhausted")).toBe(used===256);
  });
  it("stops on simulated paid spend and integrity failure",()=>{
    expect(evaluateMockPilot({...cohort,simulatedApiSpendIdr:1}).stops).toContain("nonzero-spend");
    const sessions=cohort.sessions.map((s,i)=>i===0?{...s,attempts:[{outcome:"ready",integrity:false,elapsedSec:180}]}:s);
    expect(evaluateMockPilot({...cohort,sessions}).outcome).toBe("STOP");
  });
  it.each([{kind:"live"},{actualParticipants:1},{permissions:{...cohort.permissions,recruit:true}},{permissions:{...cohort.permissions,rollout:true}},{permissions:{...cohort.permissions,deploy:true}},{permissions:{...cohort.permissions,liveApi:true}},{permissions:{...cohort.permissions,billing:true}},{permissions:{...cohort.permissions,maxSpendIdr:1}},{userEmail:"synthetic@example.invalid"},{simulatedQuotaUsed:257}])("refuses unsafe boundary %#",patch=>{
    expect(()=>evaluateMockPilot({...cohort,...patch})).toThrow();
  });
  it.each([
    {...cohort.sessions[0],id:"visitor-1"},
    {...cohort.sessions[0],regionSelected:false},
    {...cohort.sessions[0],attempts:[]},
    {...cohort.sessions[0],recommendations:{scheduled:2,retained:1}},
    {...cohort.sessions[3],recommendations:{scheduled:2,retained:3}},
    {...cohort.sessions[3],recommendations:null},
    {...cohort.sessions[0],email:"synthetic@example.invalid"},
    {...cohort.sessions[0],satisfaction:6},
  ])("rejects inconsistent/private session %#",session=>{
    expect(()=>evaluateMockPilot({...cohort,sessions:[session,...cohort.sessions.slice(1)]})).toThrow();
  });
  it("requires unique synthetic IDs, 5–8 sessions and both modes",()=>{
    expect(()=>evaluateMockPilot({...cohort,sessions:cohort.sessions.slice(0,4)})).toThrow();
    expect(()=>evaluateMockPilot({...cohort,sessions:cohort.sessions.map(s=>({...s,id:"SYN-01"}))})).toThrow();
    expect(()=>evaluateMockPilot({...cohort,sessions:cohort.sessions.map(s=>({...s,mode:"manual",recommendations:null}))})).toThrow();
  });
});
