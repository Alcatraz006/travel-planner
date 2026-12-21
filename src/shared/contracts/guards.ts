import type { Error as ApiError, Session, PlanInput, GenerationRequest, Generation } from "./generated";
type RecordValue = Record<string, unknown>;
const object = (v: unknown): v is RecordValue => typeof v === "object" && v !== null && !Array.isArray(v);
const bounded = (v: unknown, max: number): v is string => typeof v === "string" && v.length > 0 && v.length <= max;
const exact = (v: RecordValue, keys: string[]) => Object.keys(v).length === keys.length && keys.every(k => Object.hasOwn(v,k));
export function isSession(v: unknown): v is Session {
  return object(v) && exact(v, ["scope","expiresAt","csrfToken"]) && v.scope === "guest" &&
    typeof v.expiresAt === "string" && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(v.expiresAt) &&
    Number.isFinite(Date.parse(v.expiresAt)) && new Date(v.expiresAt).toISOString() === v.expiresAt &&
    bounded(v.csrfToken, 256);
}
export function isApiError(v: unknown): v is ApiError {
  if (!object(v) || !exact(v, ["error"]) || !object(v.error)) return false;
  const e = v.error;
  return exact(e, ["code","message","requestId","details"]) && bounded(e.code,64) && bounded(e.message,300) &&
    bounded(e.requestId,100) && Array.isArray(e.details) && e.details.length<=30 &&
    e.details.every(d => object(d) && exact(d,["field","code","message"]) && bounded(d.field,120) && bounded(d.code,64) && bounded(d.message,300));
}
// Semantic layer after structural validation only; does not replace the future engine/catalog validator.
export function planIssues(input: PlanInput): string[] {
  const ids = input.selections.map(s => s.destinationId);
  const issues: string[] = [];
  if (input.dailyEndMinute <= input.dailyStartMinute) issues.push("dailyEndMinute");
  if (new Set(ids).size !== ids.length) issues.push("selections");
  if (input.mode === "manual" && ids.length === 0) issues.push("selections");
  if (input.requiredIds.some(id => input.excludedIds.includes(id))) issues.push("requiredIds");
  if (ids.some(id => input.excludedIds.includes(id))) issues.push("excludedIds");
  return issues;
}
export function generationRequestIssues(input: GenerationRequest): string[] {
  return [...planIssues(input.input), ...((input.intent === "edit") !== (input.edit !== null) ? ["edit"] : [])];
}
export function generationIssues(value: Generation): string[] {
  const completed = value.status === "ready" || value.status === "partial";
  const issues: string[] = [];
  if (completed !== (value.result !== null) || (value.result && value.result.status !== value.status)) issues.push("result");
  if ((value.status === "failed") !== (value.errorCode !== null)) issues.push("errorCode");
  return issues;
}
