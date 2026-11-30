import type { Metadata } from "next";
import { LocationView } from "./location-view";

export const metadata: Metadata = { title: "Location · CoinCollector" };

export default async function LocationPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <LocationView id={id} />;
}
