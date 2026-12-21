import { MethodScreen } from "@/features/drafts/draft-ui";
export default async function Page({params}:{params:Promise<{draftId:string}>}){
  const {draftId}=await params;
  return <MethodScreen key={draftId} id={draftId}/>;
}
