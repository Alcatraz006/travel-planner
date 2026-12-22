import {describe,it,expect} from "vitest";
import {fixture} from "../../src/server/jobs/fixture";
import {solveFixture} from "../../src/server/jobs/solver";
import {createSchema,patchSchema,acceptSchema,tripSchema,revisionSchema} from "../../src/shared/contracts/trip-fixture";
import {generationSchema} from "../../src/shared/contracts/generation-fixture";
import {solveChild} from "../../src/worker/child";
import type {GenerationRequest,Trip,Revision} from "../../src/shared/contracts/generated";
const id="91000000-0000-4000-8000-000000000001",rid="91000000-0000-4000-8000-000000000002",job="91000000-0000-4000-8000-000000000003",input=fixture().input;
const q:GenerationRequest={intent:"generate",input,cloudContext:null,edit:null},p=solveFixture(q).result!;
const r:Revision={id:rid,tripId:id,version:1,baseRevisionId:null,acceptedAt:"2026-12-22T00:00:00Z",status:"ready",titleSnapshot:"Bali",proposal:p,partialAcknowledged:false};
const t:Trip={id,title:"Bali",regionId:input.regionId,status:"saved",rowVersion:2,activeRevisionId:rid,updatedAt:r.acceptedAt,draft:{title:"Bali",input},activeRevision:r};
describe("WP-08.02 account fixture contracts",()=>{
 it("rejects extra fields and empty mutations",()=>{
   expect(createSchema.safeParse({clientDraftId:id,draft:t.draft,generationId:job,partialAcknowledged:false}).success).toBe(true);
   expect(createSchema.safeParse({clientDraftId:id,draft:t.draft,generationId:job,partialAcknowledged:false,ownerId:id}).success).toBe(false);
   expect(patchSchema.safeParse({expectedRowVersion:2}).success).toBe(false);
   expect(patchSchema.safeParse({expectedRowVersion:0,title:"Bali"}).success).toBe(false);
   expect(acceptSchema.safeParse({generationId:job,expectedRowVersion:2,baseRevisionId:rid,partialAcknowledged:false}).success).toBe(true);
 });
 it("validates linked revision identity and fixture data only",()=>{
   expect(tripSchema.safeParse(t).success).toBe(true);
   expect(tripSchema.safeParse({...t,activeRevisionId:id}).success).toBe(false);
   expect(tripSchema.safeParse({...t,activeRevision:{...r,tripId:rid}}).success).toBe(false);
   expect(revisionSchema.safeParse({...r,proposal:{...p,dataMode:"authorized_provider_assisted"}}).success).toBe(false);
 });
 it("recognizes cloud job DTO and preserves request context in trusted child scheduling",async()=>{
   const cloudContext={tripId:id,expectedRowVersion:2,baseRevisionId:rid};
   expect(generationSchema.safeParse({id:job,status:"queued",stage:null,createdAt:r.acceptedAt,expiresAt:r.acceptedAt,pollAfterMs:1000,cancelRequested:false,result:null,errorCode:null,cloudContext}).success).toBe(true);
   expect(solveFixture({...q,cloudContext}).result).toBeNull(); // pure solver never trusts context supplied by caller
   const result=await solveChild({...q,cloudContext},new AbortController().signal);
   expect(result.result).toEqual(p);
 },20000);
});
