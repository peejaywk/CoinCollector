import type { Metadata } from "next";
import { Dashboard } from "./dashboard";

export const metadata: Metadata = { title: "CoinCollector" };

export default function Home() {
  return <Dashboard />;
}
