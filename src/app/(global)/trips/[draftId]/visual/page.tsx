import {VisualPage} from "@/features/visual/visual-page";
import {ActionLink} from "@/components/ui/primitives";
import {z} from "zod";
export default async function Page({params}:{params:Promise<{draftId:string}>}){
  const {draftId}=await params;
  if(process.env.NODE_ENV!=="development"||process.env.AUTH_MODE!=="local-mock"||process.env.ROUTE_PROVIDER!=="mock"||!z.uuid().safeParse(draftId).success)
    return <div className="stack"><h1>Visual itinerary</h1><p role="status">Visual itinerary belum tersedia.</p><ActionLink href="/trips">Kembali ke perjalanan</ActionLink></div>;
  return <VisualPage tripId={draftId}/>;
}
