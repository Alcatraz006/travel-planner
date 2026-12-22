import {z} from "zod";
const uuid=z.string().uuid();
const fence=z.string().regex(/^\d{1,19}$/);
export const mockBatchSchema=z.strictObject({
  jobId:uuid,fence,batch:z.number().int().min(0).max(63),
  origins:z.number().int().min(1).max(64),destinations:z.number().int().min(1).max(64)
});
export type MockBatch=z.infer<typeof mockBatchSchema>;
export const reservationSchema=z.discriminatedUnion("kind",[
  z.strictObject({kind:z.literal("reserved"),id:uuid}),
  z.strictObject({kind:z.enum(["denied","limited","duplicate"])})
]);
export type Reservation=z.infer<typeof reservationSchema>;
export type MockOutcome="ok"|"timeout"|"429";
export interface MockQuotaLedger{
  reserve(batch:MockBatch,retry:0|1):Reservation;
  dispatch(batch:MockBatch,id:string):boolean;
  finish(batch:MockBatch,id:string,outcome:MockOutcome|"reconcile_full"):boolean;
  reap():number;
}
export type MockQuotaResult={kind:"ok"|"limited"|"denied"|"uncertain"|"unavailable";attempts:number};
/** No network/provider port. Explicit synthetic outcomes only; does not return real route data.
 * Failure after dispatch never attempts another call without a confirmed uncertain mark and reserve.
 */
export function simulateMatrix(ledger:MockQuotaLedger,input:unknown,outcomes:readonly MockOutcome[]):MockQuotaResult{
  const parsed=mockBatchSchema.safeParse(input);
  if(!parsed.success||outcomes.length<1||outcomes.length>2||outcomes.some(x=>!["ok","timeout","429"].includes(x)))return {kind:"denied",attempts:0};
  const batch=parsed.data;
  if(batch.origins*batch.destinations>64)return {kind:"limited",attempts:0};
  let attempts=0;
  try{
    for(const retry of [0,1] as const){
      const outcome=outcomes[retry];if(!outcome)return {kind:"uncertain",attempts};
      const r=reservationSchema.parse(ledger.reserve(batch,retry));
      if(r.kind!=="reserved")return {kind:r.kind==="limited"?"limited":"denied",attempts};
      if(!ledger.dispatch(batch,r.id))return {kind:"denied",attempts};
      attempts++;
      if(!ledger.finish(batch,r.id,outcome))return {kind:"uncertain",attempts};
      if(outcome==="ok")return {kind:"ok",attempts};
      if(outcome==="429")return {kind:"limited",attempts};
    }
    return {kind:"uncertain",attempts};
  }catch{return {kind:"unavailable",attempts};}
}
