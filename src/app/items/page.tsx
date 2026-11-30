import type { Metadata } from "next";
import { ItemsBrowser } from "./items-browser";

export const metadata: Metadata = { title: "Items · CoinCollector" };

type Filters = { typeId?: string; issuer?: string; year?: string; grade?: string; locationId?: string };

export default async function ItemsPage({ searchParams }: { searchParams: Promise<Filters> }) {
  const params = await searchParams;
  const pick = (value: unknown) => (typeof value === "string" ? value : "");
  return (
    <ItemsBrowser
      initial={{
        typeId: pick(params.typeId),
        issuer: pick(params.issuer),
        year: pick(params.year),
        grade: pick(params.grade),
        locationId: pick(params.locationId),
      }}
    />
  );
}
