import {describe,expect,it} from "vitest";
import {defaultPreferences,localDateForDay,localPointSchema,planInput,preferencesSchema,windows} from "../../src/shared/contracts/setup";
import {changeMode,createDraft,isDraft,migrateDraft} from "../../src/features/drafts/schema";
const uuid=(n:number)=>"00000000-0000-4000-8000-"+String(n).padStart(12,"0"),now="2026-12-22T00:00:00.000Z";
const draft=()=>createDraft({id:uuid(1),name:"Bali"},uuid(2),now);
describe("trip setup contract semantics",()=>{
  it("validates days 1–7, car only, optional date, ordered half-open time window",()=>{
    const p=defaultPreferences();
    for(const v of [{days:0},{days:8},{days:1.5},{transport:"motorcycle"},{dailyStartMinute:1440},{dailyEndMinute:1441},{dailyStartMinute:1200},{dailyEndMinute:480},{startDate:"2026-02-29"},{startDate:"2026-12-22T00:00:00Z"},{startDate:"9999-12-31",days:7},{interests:[uuid(3),uuid(3)]},{rawProvider:{}}])expect(preferencesSchema.safeParse({...p,...v}).success).toBe(false);
    expect(preferencesSchema.safeParse({...p,days:7,dailyEndMinute:1440,startDate:"2028-02-29"}).success).toBe(true);
    expect(windows).toEqual({relaxed:[540,1200],balanced:[480,1200],packed:[480,1260]});
  });
  it("uses calendar-date arithmetic in destination timezone, null remains null",()=>{
    expect(localDateForDay("2026-12-30",4)).toBe("2027-01-02");
    expect(localDateForDay("2028-02-28",3)).toBe("2028-03-01");
    expect(localDateForDay(null,2)).toBeNull();
    expect(localDateForDay("2026-02-29",1)).toBeNull();
  });
  it("permits private optional points, rejects provider payload and invalid coordinates",()=>{
    expect(localPointSchema.safeParse({kind:"area",label:"Hotel contoh"}).success).toBe(true);
    expect(localPointSchema.safeParse({kind:"venue",label:"Venue",venueId:uuid(3)}).success).toBe(true);
    expect(localPointSchema.safeParse({kind:"user_coordinates",label:"Contoh",latitude:90,longitude:-180}).success).toBe(true);
    for(const v of [{kind:"area",label:" "},{kind:"provider_place",label:"x",placeId:"x"},{kind:"user_coordinates",label:"x",latitude:91,longitude:0},{kind:"venue",label:"x",venueId:uuid(3),rawProvider:{}}])expect(localPointSchema.safeParse(v).success).toBe(false);
  });
  it("builds canonical input with explicit retained required/priorities, mode-specific interests, no timezone or cloud data",()=>{
    const initial={...draft(),preferences:{...defaultPreferences(),interests:[uuid(9)]}};
    expect(planInput(initial)).toBeNull();
    expect(planInput(changeMode(initial,"manual",now))).toBeNull();
    const auto=changeMode(initial,"auto",now);expect(planInput(auto)).toMatchObject({schemaVersion:1,mode:"auto",interests:[uuid(9)],selections:[],locks:[],excludedIds:[]});
    const manual=changeMode({...auto,selectedIds:[uuid(3)],requiredIds:[uuid(3)],priorities:{[uuid(3)]:2}},"manual",now);
    const plan=planInput(manual);expect(plan).toMatchObject({mode:"manual",interests:[],selections:[{destinationId:uuid(3),required:true,priority:2}],requiredIds:[uuid(3)]});
    expect(plan).not.toHaveProperty("timeZone");expect(plan).not.toHaveProperty("draftId");expect(manual.preferences?.interests).toEqual([uuid(9)]);
  });
  it("migrates v2 to v3 preserving priorities and recovers saved private preferences",()=>{
    const old={...draft(),schemaVersion:2,selectedIds:[uuid(3)],requiredIds:[uuid(3)],priorities:{[uuid(3)]:1}};
    const next=migrateDraft(old);expect(next).toMatchObject({schemaVersion:3,localVersion:2,priorities:old.priorities,requiredIds:old.requiredIds,preferences:null});
    expect(migrateDraft({...old,preferences:defaultPreferences()})).toBeNull();
    expect(isDraft({...draft(),preferences:{...defaultPreferences(),startPoint:{kind:"area",label:"Hotel contoh"}}})).toBe(true);
  });
});
