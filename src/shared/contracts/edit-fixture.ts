import type {PlanInput,Proposal,Selection} from "./generated";
/** Explicit edit converts the reviewed pool to manual selections; no reranking. */
export function editableInput(p:Proposal):PlanInput{
  const selections:Selection[]=p.candidates.map(c=>({destinationId:c.destinationId,required:c.required,priority:p.input.selections.find(s=>s.destinationId===c.destinationId)?.priority??0}));
  return {...p.input,mode:"manual",selections,requiredIds:selections.filter(s=>s.required).map(s=>s.destinationId).sort(),locks:[...p.input.locks].sort((a,b)=>a.destinationId.localeCompare(b.destinationId)),excludedIds:[...p.input.excludedIds].sort(),interests:[...p.input.interests].sort()};
}
export const visitDurationAllowed=(kind:string,defaultMinutes:number|null,minutes:number)=>Number.isInteger(minutes)&&(minutes===defaultMinutes||kind==="attraction"&&minutes>=15&&minutes<=240);
export type EditorChoice={destinationId:string;name:string;kind:"attraction"|"event"|"experience";visitMinutes:number};
