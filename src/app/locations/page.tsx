import type { Metadata } from "next";
import { LocationsManager } from "./locations-manager";

export const metadata: Metadata = { title: "Locations · CoinCollector" };

export default function LocationsPage() {
  return (
    <>
      <h1>Locations</h1>
      <p className="hint">Named places where your Items are kept, such as “Album 2” or “Coin tray A”.</p>
      <LocationsManager />
    </>
  );
}
