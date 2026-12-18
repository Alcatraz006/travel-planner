import { getFoundationProvider } from "@/shared/foundation";

export default function Home() {
  const provider = getFoundationProvider(process.env.ROUTE_PROVIDER);
  return (
    <main className="mx-auto flex min-h-screen max-w-3xl flex-col justify-center px-6 py-12">
      <p className="mb-4 text-sm font-semibold text-[#165d54]">Fondasi proyek</p>
      <h1 className="text-4xl font-semibold tracking-tight">Travel Planner</h1>
      <p className="mt-4 max-w-lg leading-relaxed">
        Proyek sedang disiapkan. Eksplorasi destinasi dan penyusunan itinerary akan tersedia pada tahap berikutnya.
      </p>
      <p className="mt-8 text-sm text-[#536b65]">Mode pengembangan: {provider}</p>
    </main>
  );
}
