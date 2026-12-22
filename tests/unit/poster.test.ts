import {describe,it,expect} from "vitest";
import {projectActivePoster} from "../../src/features/visual/projection";
import {layoutPoster,wrapText,MAX_POSTER_HEIGHT,POSTER_WIDTH} from "../../src/features/visual/layout";
import {posterTrip,longTitle} from "../fixtures/poster-trip";
import {tripSchema} from "../../src/shared/contracts/trip-fixture";
const measure=(s:string,font:string)=>[...s].length*Number(font.match(/(\d+)px/)?.[1]??30)*0.6;
describe("WP-08.04 active revision projection",()=>{
  it("uses the fixture active revision only, excluding private fields, id and default title",()=>{
    const t=posterTrip();expect(tripSchema.safeParse(t).success).toBe(true);
    const p=projectActivePoster(t)!;expect(p).not.toBeNull();
    expect(p.version).toBe(1);expect(p.title).toBe("Perjalanan Bali");
    const json=JSON.stringify(p);
    for(const marker of ["PRIVATE_HOTEL_ADDRESS","PRIVATE_END","RAW_PROVIDER_SECRET","2026-12-27","115.98765",t.id,t.activeRevisionId!,t.title,"reasonCodes","routeValidation","ownerId"])expect(json).not.toContain(marker);
    expect(projectActivePoster(t,true)?.title).toBe(t.activeRevision?.titleSnapshot);
    t.title="Mutable draft title";t.draft.title=t.title;expect(projectActivePoster(t,true)?.title).toBe("Judul pribadi fixture");
  });
  it("rejects draft, archived, other revision, other owner trip, non-fixture, blocking and incomplete projection",()=>{
    const t=posterTrip();
    expect(projectActivePoster({...t,status:"draft",activeRevision:null,activeRevisionId:null})).toBeNull();
    expect(projectActivePoster({...t,status:"archived"})).toBeNull();
    expect(projectActivePoster({...t,activeRevisionId:"other"})).toBeNull();
    expect(projectActivePoster({...t,id:"another"})).toBeNull();
    const raw=posterTrip();raw.activeRevision!.proposal.dataMode="independent";expect(projectActivePoster(raw)).toBeNull();
    const missing=posterTrip();missing.activeRevision!.proposal.days[0].items=[];expect(projectActivePoster(missing)).toBeNull();
    const denied=posterTrip();denied.activeRevision!.proposal.warnings.push({code:"X",severity:"blocking",affectedIds:[],message:"PRIVATE_WARNING",suggestedAction:null});expect(projectActivePoster(denied)).toBeNull();
  });
  it("keeps acknowledged partial unplaced names but omits warnings and reasons",()=>{
    const t=posterTrip(true),r=t.activeRevision!,p=r.proposal,item=p.days[0].items.pop()!;
    p.status="partial";r.status="partial";p.unplaced=[{destinationId:item.destinationId,reasonCodes:["PRIVATE_REASON"],suggestedActions:["PRIVATE_ACTION"]}];r.partialAcknowledged=true;
    const poster=projectActivePoster(t)!;expect(poster.partial).toBe(true);expect(poster.unplaced).toEqual([p.candidates.find(c=>c.destinationId===item.destinationId)!.name]);
    expect(JSON.stringify(poster)).not.toMatch(/PRIVATE_REASON|PRIVATE_ACTION/);r.partialAcknowledged=false;expect(projectActivePoster(t)).toBeNull();
  });
});
describe("WP-08.04 canvas layout",()=>{
  it("wraps long words by grapheme without clipping characters",()=>{
    const s="A".repeat(120)+"👩‍👩‍👧‍👦"+"B".repeat(6);
    const lines=wrapText(s,90,v=>[...v].length*10);expect(lines.join("")).toBe(s);expect(lines.every(l=>[...l].length*10<=90)).toBe(true);
  });
  for(const template of ["journal","minimal"] as const)it(template+" handles seven days, 20 long names, empty days and full title within the canvas",()=>{
    const t=posterTrip(true);expect(tripSchema.safeParse(t).success).toBe(true);
    const p=projectActivePoster(t,true)!;expect(p.title).toBe(longTitle);
    const l=layoutPoster(p,template,measure),short=layoutPoster(projectActivePoster(posterTrip())!,template,measure);
    expect(l.width).toBe(POSTER_WIDTH);expect(l.height).toBeGreaterThan(short.height);expect(l.height).toBeLessThan(MAX_POSTER_HEIGHT);
    const texts=l.commands.filter(c=>c.kind==="text");
    for(const t of texts){expect(t.x+t.width).toBeLessThanOrEqual(l.width-72);expect(t.y+t.lineHeight).toBeLessThanOrEqual(l.height);}
    const text=texts.map(t=>t.text).join(" ");
    expect(text).toContain("Hari 7");expect(text).toContain("Hari fleksibel");expect(text).toContain("bukan peta navigasi");
    for(const item of p.days.flatMap(d=>d.items))expect(text.replace(/\s/g,"")).toContain(item.name.replace(/\s/g,""));
    expect(text.replace(/\s/g,"")).toContain(longTitle.replace(/\s/g,""));expect(layoutPoster(p,template,measure)).toEqual(l);
  });
  it("templates are distinct and contain no imported assets",()=>{
    const p=projectActivePoster(posterTrip())!;
    expect(layoutPoster(p,"journal",measure)).not.toEqual(layoutPoster(p,"minimal",measure));
    expect(layoutPoster(p,"journal",measure).commands.some(c=>c.kind==="circle")).toBe(true);
  });
});
