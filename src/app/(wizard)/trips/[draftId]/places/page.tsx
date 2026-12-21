import { PlacesScreen } from "@/features/drafts/selection-ui";
import { filtersFrom,type SearchInput } from "@/features/discovery/catalog-client";
export default async function Page({params,searchParams}:{params:Promise<{draftId:string}>;searchParams:Promise<SearchInput>}){
 const {draftId}=await params;const filters=filtersFrom(await searchParams);return <PlacesScreen key={JSON.stringify([draftId,filters])} id={draftId} filters={filters}/>;
}
