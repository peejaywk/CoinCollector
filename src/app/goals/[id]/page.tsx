import type { Metadata } from "next";
import { GoalView } from "./goal-view";

export const metadata: Metadata = { title: "Goal · CoinCollector" };

export default async function GoalPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <GoalView id={id} />;
}
