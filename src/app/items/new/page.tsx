import type { Metadata } from "next";
import { NewItem } from "./new-item";

export const metadata: Metadata = { title: "New Item · CoinCollector" };

export default async function NewItemPage({ searchParams }: { searchParams: Promise<{ issue?: string }> }) {
  const { issue } = await searchParams;
  return <NewItem issueId={typeof issue === "string" ? issue : ""} />;
}
