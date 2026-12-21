import { DestinationDiscovery } from "@/features/discovery/discovery";
import { filtersFrom, type SearchInput } from "@/features/discovery/catalog-client";
export default async function Page({params,searchParams}:{params:Promise<{regionId:string;destinationId:string}>;searchParams:Promise<SearchInput>}) {
  const {regionId,destinationId}=await params;
  return <DestinationDiscovery key={JSON.stringify([regionId,destinationId])} regionId={regionId} id={destinationId} filters={filtersFrom(await searchParams)}/>;
}
