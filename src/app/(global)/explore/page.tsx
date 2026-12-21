import { ExploreDiscovery } from "@/features/discovery/discovery";
import { filtersFrom, type SearchInput } from "@/features/discovery/catalog-client";
export default async function Page({searchParams}:{searchParams:Promise<SearchInput>}) {
  const filters=filtersFrom(await searchParams);
  return <ExploreDiscovery key={JSON.stringify(filters)} filters={filters}/>;
}
