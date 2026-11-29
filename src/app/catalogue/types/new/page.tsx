import type { Metadata } from "next";
import { NewType } from "./new-type";

export const metadata: Metadata = { title: "New Type · CoinCollector" };

export default async function NewTypePage({ searchParams }: { searchParams: Promise<{ issuer?: string }> }) {
  const { issuer } = await searchParams;
  return <NewType issuer={typeof issuer === "string" ? issuer : undefined} />;
}
