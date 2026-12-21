import { isDraft,isUuid,type LocalDraft } from "./schema";
export const MAX_SELECTIONS=20;
export type SelectionAction={type:"add"|"remove";id:string}|{type:"required";id:string;value:boolean}|{type:"priority";id:string;value:number};
export class SelectionError extends Error{
  constructor(readonly code:"LIMIT"|"INVALID_SELECTION"|"WRONG_REGION"){super(code);}
}
export function selectionReady(draft:LocalDraft){return draft.mode!==null&&(draft.mode==="auto"||draft.selectedIds.length>0);}
export function editSelection(draft:LocalDraft,action:SelectionAction,now:string):LocalDraft{
  if(!isDraft(draft)||!isUuid(action.id))throw new SelectionError("INVALID_SELECTION");
  const has=draft.selectedIds.includes(action.id);
  let selectedIds=draft.selectedIds,requiredIds=draft.requiredIds,priorities=draft.priorities;
  switch(action.type){
    case "add":
      if(has)return draft;
      if(selectedIds.length>=MAX_SELECTIONS)throw new SelectionError("LIMIT");
      selectedIds=[...selectedIds,action.id];break;
    case "remove":
      if(!has)return draft;
      selectedIds=selectedIds.filter(id=>id!==action.id);requiredIds=requiredIds.filter(id=>id!==action.id);
      priorities={...priorities};delete priorities[action.id];break;
    case "required":
      if(!has||typeof action.value!=="boolean")throw new SelectionError("INVALID_SELECTION");
      if(requiredIds.includes(action.id)===action.value)return draft;
      requiredIds=action.value?[...requiredIds,action.id]:requiredIds.filter(id=>id!==action.id);break;
    case "priority":
      if(!has||!Number.isInteger(action.value)||action.value<0||action.value>20)throw new SelectionError("INVALID_SELECTION");
      if((priorities[action.id]??0)===action.value)return draft;
      priorities={...priorities};if(action.value===0)delete priorities[action.id];else priorities[action.id]=action.value;break;
    default:throw new SelectionError("INVALID_SELECTION");
  }
  const next={...draft,selectedIds,requiredIds,priorities,localVersion:draft.localVersion+1,updatedAt:now};
  if(!isDraft(next))throw new SelectionError("INVALID_SELECTION");
  return next;
}
