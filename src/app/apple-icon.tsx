import { ImageResponse } from "next/og";
import { CoinIcon } from "./icons/coin-icon";

// The icon iOS puts on the home screen. iOS rounds the corners itself and shows no transparency.
export const size = { width: 180, height: 180 };
export const contentType = "image/png";

export default function AppleIcon() {
  return new ImageResponse(<CoinIcon size={180} maskable />, size);
}
