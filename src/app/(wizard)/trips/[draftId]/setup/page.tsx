import {SetupScreen} from "@/features/drafts/setup-ui";
export default async function Page({params}:{params:Promise<{draftId:string}>}){const {draftId}=await params;return <SetupScreen key={draftId} id={draftId}/>;}
