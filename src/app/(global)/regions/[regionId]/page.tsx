import { RegionDiscovery } from "@/features/discovery/discovery";
import { filtersFrom, type SearchInput } from "@/features/discovery/catalog-client";
export default async function Page({params,searchParams}:{params:Promise<{regionId:string}>;searchParams:Promise<SearchInput>}) {
  const {regionId}=await params;
  const filters=filtersFrom(await searchParams);
  return <RegionDiscovery key={JSON.stringify([regionId,filters])} id={regionId} filters={filters}/>;
}
