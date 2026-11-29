import type { Metadata } from "next";
import { CatalogueBrowser } from "./catalogue-browser";

export const metadata: Metadata = { title: "Catalogue · CoinCollector" };

export default async function CataloguePage({ searchParams }: { searchParams: Promise<{ issuer?: string }> }) {
  const { issuer } = await searchParams;
  return <CatalogueBrowser issuer={typeof issuer === "string" ? issuer : undefined} />;
}
