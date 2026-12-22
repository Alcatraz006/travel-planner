import {createHash} from "node:crypto";
import {z} from "zod";
import {planSchema} from "../../domain/itinerary/input";
import {editSchema} from "../../domain/itinerary/edit";
import type {GenerationRequest} from "../../shared/contracts/generated";
export {ENGINE_VERSION,proposalSchema,generationSchema} from "../../shared/contracts/generation-fixture";
export const uuid=z.uuid();
export const generationRequestSchema=z.strictObject({
  intent:z.enum(["generate","edit"]),input:planSchema,
  cloudContext:z.strictObject({tripId:uuid,expectedRowVersion:z.number().int().positive().max(Number.MAX_SAFE_INTEGER),baseRevisionId:uuid.nullable()}).nullable(),
  edit:editSchema.nullable(),
}) satisfies z.ZodType<GenerationRequest>;
export function canonicalRequest(raw:GenerationRequest):GenerationRequest{
  return {...raw,input:{...raw.input,requiredIds:[...raw.input.requiredIds].sort(),interests:[...raw.input.interests].sort(),excludedIds:[...raw.input.excludedIds].sort(),locks:[...raw.input.locks].sort((a,b)=>a.destinationId.localeCompare(b.destinationId))}};
}
function stable(v:unknown):string{
  if(Array.isArray(v))return "["+v.map(stable).join(",")+"]";
  if(v&&typeof v==="object")return "{"+Object.entries(v).sort(([a],[b])=>a.localeCompare(b)).map(([k,x])=>JSON.stringify(k)+":"+stable(x)).join(",")+"}";
  return JSON.stringify(v);
}
export function fingerprint(actor:string,request:GenerationRequest){return createHash("sha256").update(stable({scope:actor,operation:"POST /generations",request})).digest("hex");}
export const stageSchema=z.enum(["validate","candidates","routing","schedule","validate_result"]);
