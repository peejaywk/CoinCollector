import type { Metadata } from "next";
import { TypeView } from "./type-view";

export const metadata: Metadata = { title: "Type · CoinCollector" };

export default async function TypePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <TypeView id={id} />;
}
