import type { Metadata } from "next";
import { NumistaSearch } from "./numista-search";

export const metadata: Metadata = { title: "Import from Numista · CoinCollector" };

export default function NumistaPage() {
  return <NumistaSearch />;
}
