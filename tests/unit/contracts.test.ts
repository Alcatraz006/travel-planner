import { expect,it } from "vitest";
import { generationIssues,generationRequestIssues,isApiError,isSession,planIssues } from "../../src/shared/contracts/guards";
import type { Generation,GenerationRequest,PlanInput } from "../../src/shared/contracts/generated";
const id="20000000-0000-4000-8000-000000000001";
const input: PlanInput={schemaVersion:1,regionId:id,mode:"manual",days:3,startDate:null,transport:"car",pace:"balanced",dailyStartMinute:480,dailyEndMinute:1200,startPoint:null,endPoint:null,selections:[{destinationId:id,required:true,priority:1}],requiredIds:[id],interests:[],locks:[],excludedIds:[]};
it("API-26 cross-field input constraints",()=>{
  expect(planIssues(input)).toEqual([]);
  expect(planIssues({...input,dailyEndMinute:480})).toContain("dailyEndMinute");
  expect(planIssues({...input,selections:[]})).toContain("selections");
  expect(planIssues({...input,mode:"auto",selections:[],requiredIds:[]})).toEqual([]);
  expect(planIssues({...input,selections:[...input.selections,...input.selections]})).toContain("selections");
  expect(planIssues({...input,excludedIds:[id]})).toEqual(["requiredIds","excludedIds"]);
});
it("API-26 semantic generation branches",()=>{
  const req: GenerationRequest={intent:"generate",input,cloudContext:null,edit:null};
  expect(generationRequestIssues(req)).toEqual([]);
  expect(generationRequestIssues({...req,intent:"edit"})).toContain("edit");
  expect(generationRequestIssues({...req,edit:{baseGenerationId:id,desiredItems:[],removeIds:[],allowReschedule:false}})).toContain("edit");
  const job: Generation={id,status:"queued",stage:null,createdAt:"2026-12-21T00:00:00.000Z",expiresAt:"2026-12-21T01:00:00.000Z",pollAfterMs:1500,cancelRequested:false,result:null,errorCode:null,cloudContext:null};
  expect(generationIssues(job)).toEqual([]);
  expect(generationIssues({...job,status:"ready"})).toContain("result");
  expect(generationIssues({...job,status:"failed"})).toContain("errorCode");
});
it("strict runtime guards reject extra fields, invalid date and malformed error envelope",()=>{
  const session={scope:"guest",expiresAt:"2026-12-22T00:00:00.000Z",csrfToken:"fixture"};
  expect(isSession(session)).toBe(true);expect(isSession({...session,rawToken:"secret"})).toBe(false);
  expect(isSession({...session,expiresAt:"2026-02-31T00:00:00.000Z"})).toBe(false);
  expect(isApiError({error:{code:"ORIGIN_DENIED",message:"Ditolak",requestId:"fixture",details:[]}})).toBe(true);
  expect(isApiError({error:{code:"INTERNAL_ERROR",message:"Oops",requestId:"fixture",details:[],stack:"private"}})).toBe(false);
});
