// WP-10.03 documentation/decision consistency only; not runtime promotion logic.
import {describe,it,expect} from "vitest";
import {readFileSync,existsSync} from "node:fs";
import {dirname,resolve} from "node:path";
import baseline from "../../docs/development/Travel-Planner-Development-Backlog-v0.1.json";
import next from "../../docs/development/Travel-Planner-Backlog-vNext.json";
import cohort from "../integration/pilot/mock-cohort.json";
import {evaluateMockPilot} from "../integration/pilot/mock-pilot";

const root=resolve("docs/development");
const evidence=resolve(root,"evidence/WP-10.03");
const read=(path:string)=>readFileSync(path,"utf8");
const report=read(resolve(evidence,"mvp-validation-report.md"));
const index=read(resolve(evidence,"wp-evidence-index.md"));
const decision=read(resolve(evidence,"decision-log.md"));
const backlog=read(resolve(root,"Travel-Planner-Backlog-vNext.md"));
const ids=baseline.workPackages.map(w=>w.id);

describe("WP-10.03 mock MVP review consistency",()=>{
  it("preserves all 36 unique canonical WP IDs and indexes 35 mock approvals, one pending",()=>{
    expect(ids.length).toBe(36);
    expect(new Set(ids).size).toBe(36);
    expect(index.match(/\| Owner accepted \(mock scope\) \|/g)).toHaveLength(35);
    expect(index.match(/\| Review pending \|/g)).toHaveLength(1);
    for(const id of ids){
      expect(index).toContain(`| ${id} |`);
      expect(index).toContain(`../${id}/verification.md`);
      if(id!=="WP-10.03")expect(existsSync(resolve(root,"evidence",id,"verification.md"))).toBe(true);
    }
    expect(report).toContain("35/36 accepted (97.2%)");
    expect(report).toContain("36/36 only after explicit checkpoint acceptance");
  });
  it("reconciles phase totals against the original machine baseline",()=>{
    expect(baseline.phases.reduce((total,p)=>total+p.workPackages,0)).toBe(36);
    for(const p of baseline.phases){
      expect(baseline.workPackages.filter(w=>w.phase===p.id)).toHaveLength(p.workPackages);
    }
  });
  it("keeps actual human validation and release distinct from mock evidence",()=>{
    expect(report).toContain("Actual participants 0");
    expect(report).toContain("Phase 10 actual exit gate is not met");
    expect(report).toContain("NO-GO");
    expect(report).toContain("Do not use statistical inference");
  });
  it("records explicit ITERATE and no automatic work authorization",()=>{
    expect(next.decision).toBe("ITERATE");
    expect(decision).toContain("**ITERATE**");
    expect(next.status).toBe("proposed_not_authorized");
    expect(next.nextWorkAuthorized).toBe(false);
    expect(next.promotionAuthorized).toBe(false);
  });
  it("disallows all scoped permissions and new spend",()=>{
    expect(next.policy).toEqual({maxSpendIdr:0,paidServices:false,billing:false,liveApi:false,deployment:false,realParticipants:false,monetization:false,postMvpFeatures:false});
  });
  it("has unique sequential proposal IDs and resolvable acyclic dependencies",()=>{
    expect(new Set(next.items.map(x=>x.id)).size).toBe(next.items.length);
    for(const [i,item] of next.items.entries()){
      expect(item.id).toBe(`VN-${String(i+1).padStart(2,"0")}`);
      expect(new Set(item.dependsOn).size).toBe(item.dependsOn.length);
      for(const dep of item.dependsOn)expect(next.items.slice(0,i).some(x=>x.id===dep)).toBe(true);
    }
  });
  it("keeps readiness and actual live gates in correct proposed/blocked states",()=>{
    const offline=next.items.filter(x=>x.state==="proposal_offline");
    expect(offline.map(x=>x.id)).toEqual(["VN-01","VN-02","VN-03","VN-04","VN-05"]);
    expect(next.items.filter(x=>x.kind==="live_gate").map(x=>x.state)).toEqual(Array(5).fill("blocked_separate_approval"));
    expect(next.items.find(x=>x.id==="VN-11")?.state).toBe("deferred_not_approved");
    expect(next.items.find(x=>x.id==="VN-05")?.kind).toBe("hypothesis");
    expect(backlog).toContain("No item is authorized");
  });
  it("all proposal acceptance/approval and evidence remain traceable in both formats",()=>{
    for(const item of next.items){
      expect(item.acceptance.length).toBeGreaterThan(20);
      expect(item.approval.length).toBeGreaterThan(20);
      expect(existsSync(resolve(root,item.evidence))).toBe(true);
      expect(backlog).toContain(`| ${item.id} |`);
      expect(backlog).toContain(item.acceptance);
      expect(backlog).toContain(item.approval);
    }
  });
  it("reuses synthetic-only metric results with exact mode counts and failing target conditions",()=>{
    const r=evaluateMockPilot(cohort);
    expect(r.realParticipants).toBe(0);
    expect(r.evidence).toBe("synthetic-only");
    expect(r.outcome).toBe("REVIEW_REQUIRED");
    expect(r.rolloutAuthorized).toBe(false);
    expect(r.overall.activation.value).toBe(5/6);
    expect(r.byMode.manual.activation.value).toBe(2/3);
    expect(r.byMode.auto.activation.value).toBe(1);
    expect(r.overall.medianTimeToValueSec).toBe(210);
    expect(r.overall.technicalSuccess.value).toBe(5/6);
    expect(r.byMode.auto.technicalSuccess.value).toBe(3/4);
    expect(r.byMode.auto.satisfaction.value).toBe(11/3);
    expect(r.overall.satisfaction.value).toBe(4);
    expect(r.byMode.auto.recommendationAcceptance.value).toBe(7/9);
    expect(r.targets.auto.satisfaction).toBe(false);
    expect(r.targets.auto.technicalSuccess).toBe(false);
    expect(r.targets.overall.technicalSuccess).toBe(false);
    expect(report).toContain("| Technical success | 2/2 (100%) | 3/4 (75%) | 5/6 (83.3%) | >=95% |");
    expect(report).toContain("| Satisfaction mean | 9/2 (4.5) | 11/3 (3.67) | 20/5 (4.0) | >=4/5 |");
  });
  it("retains the actual distinct P0 and canonical mapping counts from prior evidence",()=>{
    const canonical=read(resolve(root,"evidence/WP-09.03/canonical-regression.md"));
    const ids=canonical.match(/^\| (?:DB|API|ENG)-\d+ \|/gm)??[];
    expect(ids).toHaveLength(79);
    expect(new Set(ids).size).toBe(79);
    const ia=read(resolve(root,"evidence/WP-09.02/traceability.md"));
    expect(ia.match(/^\| IA-\d{2} \|/gm)).toHaveLength(19);
    expect(ia.match(/^\| FR-\d{2} \|/gm)).toHaveLength(17);
  });
  it("relative Markdown evidence links resolve locally",()=>{
    for(const doc of ["mvp-validation-report.md","wp-evidence-index.md","decision-log.md","retrospective.md"].map(x=>resolve(evidence,x)).concat(resolve(root,"Travel-Planner-Backlog-vNext.md"))){
      for(const match of read(doc).matchAll(/\]\(([^)]+)\)/g)){
        const link=match[1];
        if(link.startsWith("https:")||link.startsWith("#"))continue;
        expect(existsSync(resolve(dirname(doc),link)),`${doc}: ${link}`).toBe(true);
      }
    }
  });
});
