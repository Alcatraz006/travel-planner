import type { Category, DestinationCard, DestinationDetail, DestinationPage, Region, RegionPage } from "../../shared/contracts/generated";
import { isApiError } from "../../shared/contracts/guards";

const object = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const string = (v: unknown): v is string => typeof v === "string";
const nullableText = (v: unknown) => v === null || string(v);
const uuid = (v: unknown): v is string => string(v) && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
const category = (v: unknown): v is Category => object(v) && uuid(v.id) && string(v.name) && string(v.slug);
const categoryList = (v: unknown): v is { items: Category[] } => object(v) && Array.isArray(v.items) && v.items.every(category);
const region = (v: unknown): v is Region => object(v) && uuid(v.id) && string(v.name) && string(v.slug) && (v.parentId === null || uuid(v.parentId)) &&
  string(v.timeZone) && v.countryCode === "ID" && typeof v.supported === "boolean" && string(v.disambiguation);
// Pilot contract exposes no licensed image, schedule or description. The UI does not render URLs
// or schedule claims until those fields have a separate display-rights review.
const card = (v: unknown): v is DestinationCard => object(v) && uuid(v.id) && uuid(v.regionId) && string(v.name) && string(v.slug) &&
  ["attraction","event","experience"].includes(typeof v.kind === "string" ? v.kind : "") && Array.isArray(v.categories) && v.categories.every(category) &&
  v.asset === null && (v.defaultVisitMinutes === null || (typeof v.defaultVisitMinutes === "number" && Number.isInteger(v.defaultVisitMinutes) && v.defaultVisitMinutes > 0)) &&
  ["known","unknown","needs_review"].includes(typeof v.availability === "string" ? v.availability : "");
const detail = (v: unknown): v is DestinationDetail => object(v) && nullableText(v.description) && (v.venueId === null || uuid(v.venueId)) &&
  nullableText(v.locationLabel) && Array.isArray(v.scheduleWindows) && v.scheduleWindows.length === 0 && Array.isArray(v.assets) && v.assets.length === 0 &&
  object(v.source) && string(v.source.label) && nullableText(v.source.verifiedAt) && ["verified","estimated","unknown","needs_review"].includes(typeof v.source.status === "string" ? v.source.status : "") && card(v);
function paged<T>(guard: (v: unknown) => v is T) {
  return (v: unknown): v is { items: T[]; nextCursor: string | null } => object(v) && Array.isArray(v.items) && v.items.every(guard) && (v.nextCursor === null || (string(v.nextCursor) && v.nextCursor.length <= 512));
}
export class DiscoveryError extends Error {
  constructor(readonly status: number, readonly code: string) { super(code); }
}
async function get<T>(path: string, guard: (value: unknown) => value is T, signal: AbortSignal): Promise<T> {
  const response = await fetch("/api/v1" + path, { signal, cache: "no-store", credentials: "same-origin" });
  const value: unknown = await response.json();
  if (!response.ok) throw new DiscoveryError(response.status, isApiError(value) ? value.error.code : "UNAVAILABLE");
  if (!guard(value)) throw new DiscoveryError(502, "INVALID_RESPONSE");
  return value;
}
export type Filters = { q: string; categoryId: string; cursor: string };
export type SearchInput = Record<string, string | string[] | undefined>;
export function filtersFrom(input: SearchInput): Filters {
  const one = (v: string | string[] | undefined) => typeof v === "string" ? v : "";
  return { q: one(input.q).slice(0,100).trim(), categoryId: one(input.categoryId).slice(0,36), cursor: one(input.cursor).slice(0,512) };
}
export function queryString(filters: Partial<Filters>): string {
  const p = new URLSearchParams();
  for (const k of ["q","categoryId","cursor"] as const) if (filters[k]) p.set(k, filters[k]);
  return p.size ? "?" + p : "";
}
export const regions = (f: Filters, signal: AbortSignal): Promise<RegionPage> => get("/regions" + queryString({ q:f.q, cursor:f.cursor }), paged(region), signal);
export const regionDetail = (id: string, signal: AbortSignal) => get("/regions/" + encodeURIComponent(id), region, signal);
export const categories = (signal: AbortSignal) => get("/categories", categoryList, signal);
export const destinations = (id: string, f: Filters, signal: AbortSignal): Promise<DestinationPage> => get("/regions/" + encodeURIComponent(id) + "/destinations" + queryString(f), paged(card), signal);
export async function destinationDetail(regionId: string, id: string, signal: AbortSignal) {
  const [place, area] = await Promise.all([get("/destinations/" + encodeURIComponent(id), detail, signal), regionDetail(regionId,signal)]);
  if (place.regionId !== area.id) throw new DiscoveryError(404,"RESOURCE_NOT_FOUND");
  return { place, area };
}
