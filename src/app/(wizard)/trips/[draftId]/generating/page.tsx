import {fixture} from "@/server/jobs/fixture";
import {notFound} from "next/navigation";
import {GenerationScreen} from "@/features/generation/screen";
import source from "../../../../../../docs/technical/Travel-Planner-Itinerary-Engine-Fixtures-v0.1.json";
import {generationRequestSchema} from "@/server/jobs/contracts";
export default async function Page({params}:{params:Promise<{draftId:string}>}){
  if(process.env.NODE_ENV!=="development")notFound();
  const {draftId}=await params;
  return <GenerationScreen key={draftId} draftId={draftId} baseline={generationRequestSchema.parse(source.baseline.api.request)} editorCatalog={fixture().catalog.destinations.filter(d=>d.disposition==="published"&&d.visitMinutes!==null).map(d=>({destinationId:d.destinationId,name:d.name,kind:d.kind,visitMinutes:d.visitMinutes!}))}/>;
}
