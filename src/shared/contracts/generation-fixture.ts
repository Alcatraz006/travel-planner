import {z} from "zod";
import {planSchema} from "../../domain/itinerary/input";
import type {Generation,Proposal} from "./generated";
export const ENGINE_VERSION="fixture-v0.1";
const uuid=z.uuid();
const code=z.string().min(1).max(64), minute=z.number().int().min(0).max(1440);
const ISO=z.iso.datetime({offset:true});
const reasons=z.array(code).max(40);
export const proposalSchema=z.strictObject({
  schemaVersion:z.literal(1),engineVersion:z.literal(ENGINE_VERSION),status:z.enum(["ready","partial"]),input:planSchema,
  timeZone:z.enum(["Asia/Jakarta","Asia/Makassar","Asia/Jayapura"]),
  candidates:z.array(z.strictObject({destinationId:uuid,name:z.string().min(1).max(160),origin:z.enum(["explicit","recommended"]),required:z.boolean(),reasonCodes:reasons,visitMinutes:z.number().int().min(1).max(1440).nullable()})).max(20),
  days:z.array(z.strictObject({dayIndex:z.number().int().min(1).max(7),localDate:z.iso.date().nullable(),startMinute:minute,endMinute:minute,status:z.enum(["planned","flexible"]),
    items:z.array(z.strictObject({destinationId:uuid,sequenceNo:z.number().int().min(1).max(20),startMinute:minute,visitMinutes:z.number().int().min(1).max(1440),locked:z.boolean(),scheduleStatus:z.enum(["estimated","confirmed_window","unknown_availability"])})).max(20)})).min(1).max(7),
  unplaced:z.array(z.strictObject({destinationId:uuid,reasonCodes:reasons,suggestedActions:reasons})).max(20),
  warnings:z.array(z.strictObject({code,severity:z.enum(["info","warning","blocking"]),affectedIds:z.array(uuid).max(20),message:z.string().min(1).max(300),suggestedAction:code.nullable()})).max(40),
  dataMode:z.literal("fixture"),routeValidation:z.literal("fixture_only"),
}) satisfies z.ZodType<Proposal>;
export const generationSchema=z.strictObject({
  id:uuid,status:z.enum(["queued","running","ready","partial","failed","cancelled"]),stage:z.enum(["validate","candidates","routing","schedule","validate_result"]).nullable(),
  createdAt:ISO,expiresAt:ISO,pollAfterMs:z.number().int().positive().nullable(),cancelRequested:z.boolean(),result:proposalSchema.nullable(),
  errorCode:code.nullable(),cloudContext:z.strictObject({tripId:uuid,baseRevisionId:uuid.nullable(),expectedRowVersion:z.number().int().positive().max(Number.MAX_SAFE_INTEGER)}).nullable(),
}).refine(g=>(g.status==="ready"||g.status==="partial")===!!g.result&&(!g.result||g.result.status===g.status)&&
  (g.status==="failed")===!!g.errorCode&&(["queued","running"].includes(g.status))===(g.pollAfterMs!==null)) satisfies z.ZodType<Generation>;
