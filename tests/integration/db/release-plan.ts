import {z} from "zod";
import plan from "../../../config/release.mock.json";
// An allowlist for the local rehearsal only. It cannot generate deployment actions.
const schema=z.strictObject({
 schemaVersion:z.literal(1),mode:z.literal("mock"),operation:z.literal("rehearsal-only"),
 origin:z.literal("https://127.0.0.1:4443"),upstreamPort:z.literal(4325),
 environments:z.tuple([
   z.strictObject({name:z.literal("source"),databaseSlot:z.literal("disposable-a"),port:z.literal(55434),credentialSlot:z.literal("synthetic-a")}),
   z.strictObject({name:z.literal("candidate"),databaseSlot:z.literal("disposable-b"),port:z.literal(55435),credentialSlot:z.literal("synthetic-b")})
 ]),
 provider:z.literal("mock"),maxActualSpendIdr:z.literal(0),billingAuthorized:z.literal(false),
 liveApiAuthorized:z.literal(false),deploymentAuthorized:z.literal(false),realMigrationAuthorized:z.literal(false),productionReleaseAuthorized:z.literal(false),
 productionLikeFlags:z.strictObject({AUTH_MODE:z.literal("disabled"),GENERATION_MODE:z.literal("disabled"),CATALOG_MODE:z.literal("disabled"),PWA_MODE:z.literal("disabled"),ROUTE_PROVIDER:z.literal("mock")})
});
export function validateReleasePlan(input:unknown){
 const parsed=schema.safeParse(input);
 if(!parsed.success)throw Error("Mock rehearsal plan rejected");
 return parsed.data;
}
export const rehearsal=validateReleasePlan(plan);
