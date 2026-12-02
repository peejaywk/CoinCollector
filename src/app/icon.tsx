import { ImageResponse } from "next/og";
import { CoinIcon } from "./icons/coin-icon";

// The browser tab's icon.
export const size = { width: 64, height: 64 };
export const contentType = "image/png";

export default function Icon() {
  return new ImageResponse(<CoinIcon size={64} maskable={false} />, size);
}
