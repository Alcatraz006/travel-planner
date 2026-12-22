import {describe,it,expect} from "vitest";
import {validateReleasePlan,rehearsal} from "../integration/db/release-plan";
describe("mock-only release readiness",()=>{
 it("accepts only the fixed loopback rehearsal with independent environment slots and disabled promotion",()=>{
   expect(validateReleasePlan(rehearsal)).toEqual(rehearsal);
   expect(rehearsal.environments[0].credentialSlot).not.toBe(rehearsal.environments[1].credentialSlot);
   expect(rehearsal.environments[0].databaseSlot).not.toBe(rehearsal.environments[1].databaseSlot);
 });
 it.each([
   {mode:"staging"},{operation:"deploy"},{origin:"http://127.0.0.1:4443"},{origin:"https://example.invalid"},
   {provider:"google"},{maxActualSpendIdr:1},{billingAuthorized:true},{liveApiAuthorized:true},{deploymentAuthorized:true},
   {realMigrationAuthorized:true},{productionReleaseAuthorized:true},{credentials:"not-allowed"},
   {environments:[rehearsal.environments[0],rehearsal.environments[0]]},
   {productionLikeFlags:{...rehearsal.productionLikeFlags,GENERATION_MODE:"local-fixture"}}
 ])("rejects unsafe or out-of-scope plan variant %#",override=>{
   expect(()=>validateReleasePlan({...rehearsal,...override})).toThrow("Mock rehearsal plan rejected");
 });
});
