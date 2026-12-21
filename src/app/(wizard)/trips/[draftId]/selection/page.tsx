import { ReviewScreen } from "@/features/drafts/selection-ui";
export default async function Page({params}:{params:Promise<{draftId:string}>}){const {draftId}=await params;return <ReviewScreen key={draftId} id={draftId}/>;}
