/** A gold coin with "CC" on it: the app's icon, for ImageResponse. */
export function CoinIcon({ size, maskable }: { size: number; maskable: boolean }) {
  const coin = Math.round(size * (maskable ? 0.62 : 0.88));
  return (
    <div
      style={{
        width: size,
        height: size,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        background: maskable ? "#fafaf7" : "transparent",
      }}
    >
      <div
        style={{
          width: coin,
          height: coin,
          borderRadius: coin,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          background: "#8a6d1d",
          border: `${Math.round(coin * 0.06)}px solid #d6b25a`,
          color: "#fafaf7",
          fontSize: Math.round(coin * 0.42),
          fontWeight: 700,
          letterSpacing: -Math.round(coin * 0.02),
        }}
      >
        CC
      </div>
    </div>
  );
}
