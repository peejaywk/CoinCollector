import { ImageResponse } from "next/og";
import { CoinIcon } from "../coin-icon";

// The app's home screen icons, drawn at build time.
const ICONS = {
  "192": { size: 192, maskable: false },
  "512": { size: 512, maskable: false },
  // Android crops maskable icons to its own shape, so the coin keeps to the middle 80%.
  maskable: { size: 512, maskable: true },
} as const;

export const dynamic = "force-static";
export const dynamicParams = false;

export function generateStaticParams() {
  return Object.keys(ICONS).map((name) => ({ name }));
}

export async function GET(_request: Request, { params }: { params: Promise<{ name: string }> }) {
  const icon = ICONS[(await params).name as keyof typeof ICONS];
  if (!icon) return new Response(null, { status: 404 });
  return new ImageResponse(<CoinIcon size={icon.size} maskable={icon.maskable} />, {
    width: icon.size,
    height: icon.size,
  });
}
