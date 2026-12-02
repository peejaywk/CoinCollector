import type { Metadata } from "next";
import { GoalsManager } from "./goals-manager";

export const metadata: Metadata = { title: "Goals · CoinCollector" };

export default function GoalsPage() {
  return (
    <>
      <h1>Goals</h1>
      <p className="hint">
        Named lists of Issues you aim to own, such as “UK pennies 1900–1970”. An Issue with no Owned Item at or above
        the Goal’s Minimum grade is a Gap.
      </p>
      <GoalsManager />
    </>
  );
}
