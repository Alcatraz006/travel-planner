import {z} from "zod";
import type {PlanInput,PointResolution} from "./generated";
const uuid=z.string().regex(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i);
const label=z.string().min(1).max(160).refine(v=>v.trim().length>0&&!/[\u0000-\u001f\u007f]/u.test(v));
const ids=z.array(uuid).max(20).refine(xs=>new Set(xs).size===xs.length);
const date=z.iso.date().refine(v=>v.slice(0,4)!=="0000");
const minute=z.number().int().min(0).max(1439);
const dayEnd=z.number().int().min(1).max(1440);
// The local independent flow cannot accept provider place IDs. No geolocation request.
export const localPointSchema=z.discriminatedUnion("kind",[
  z.strictObject({kind:z.literal("area"),label}),
  z.strictObject({kind:z.literal("venue"),venueId:uuid,label}),
  z.strictObject({kind:z.literal("user_coordinates"),label,latitude:z.number().min(-90).max(90),longitude:z.number().min(-180).max(180)}),
]);
export const preferencesSchema=z.strictObject({
  days:z.number().int().min(1).max(7),startDate:date.nullable(),transport:z.literal("car"),
  pace:z.enum(["relaxed","balanced","packed"]),dailyStartMinute:minute,dailyEndMinute:dayEnd,
  startPoint:localPointSchema.nullable(),endPoint:localPointSchema.nullable(),interests:ids,
}).refine(p=>p.dailyEndMinute>p.dailyStartMinute,{path:["dailyEndMinute"],message:"Jam selesai harus setelah jam mulai."}).refine(p=>p.startDate===null||localDateForDay(p.startDate,p.days)!==null,{path:["startDate"],message:"Rentang tanggal tidak valid."});
export type Preferences=z.infer<typeof preferencesSchema>;
export type LocalPoint=z.infer<typeof localPointSchema>;
export const pointResolutionSchema=z.strictObject({query:label,regionId:uuid,allowLiveLookup:z.boolean().optional()}) satisfies z.ZodType<PointResolution>;
const source=z.strictObject({label:z.string().min(1).max(160),verifiedAt:z.iso.datetime({offset:true}).nullable(),status:z.enum(["verified","estimated","unknown","needs_review"])});
const warning=z.strictObject({code:z.string().min(1).max(64).regex(/^[A-Z][A-Z0-9_]*$/),severity:z.enum(["info","warning","blocking"]),affectedIds:ids,message:z.string().min(1).max(300),suggestedAction:z.string().min(1).max(180).nullable()});
export const pointResultSchema=z.strictObject({matches:z.array(z.strictObject({point:localPointSchema,status:z.enum(["resolved","unresolved"]),displayLabel:z.string().min(1).max(200),source})).max(10),warnings:z.array(warning).max(20)});
export const windows={relaxed:[540,1200],balanced:[480,1200],packed:[480,1260]} as const;
export const defaultPreferences=():Preferences=>({days:1,startDate:null,transport:"car",pace:"balanced",dailyStartMinute:480,dailyEndMinute:1200,startPoint:null,endPoint:null,interests:[]});
export type SetupDraft={regionId:string;mode:"manual"|"auto"|null;selectedIds:string[];requiredIds:string[];priorities:Record<string,number>;preferences:Preferences|null};
export function planInput(draft:SetupDraft):PlanInput|null{
  if(!draft.mode||!draft.preferences||!preferencesSchema.safeParse(draft.preferences).success||
      draft.selectedIds.length>20||new Set(draft.selectedIds).size!==draft.selectedIds.length||
      draft.requiredIds.some(id=>!draft.selectedIds.includes(id))||
      (draft.mode==="manual"&&!draft.selectedIds.length))return null;
  return {schemaVersion:1,regionId:draft.regionId,mode:draft.mode,...draft.preferences,
    selections:draft.selectedIds.map(destinationId=>({destinationId,required:draft.requiredIds.includes(destinationId),priority:draft.priorities[destinationId]??0})),
    requiredIds:[...draft.requiredIds],interests:draft.mode==="auto"?[...draft.preferences.interests]:[],locks:[],excludedIds:[]};
}
export function localDateForDay(start:string|null,dayIndex:number):string|null{
  if(start===null||!date.safeParse(start).success||!Number.isInteger(dayIndex)||dayIndex<1||dayIndex>7)return null;
  // Use UTC arithmetic solely as Gregorian calendar math, never browser/local timezone conversion.
  const d=new Date(start+"T00:00:00Z");d.setUTCDate(d.getUTCDate()+dayIndex-1);
  const iso=d.toISOString();if(!/^\d{4}-/.test(iso))return null;
  const result=iso.slice(0,10);
  return date.safeParse(result).success?result:null;
}
