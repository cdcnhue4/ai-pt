// Number formatting shared by server and client components. Keep it out of
// "use client" modules: a server component can't call a function exported
// from one (it fails at render time, not at build time).

/** 950 → "950", 4250 → "4,3K", 1_200_000 → "1,2M" (Vietnamese decimal comma). */
export function compact(n: number) {
  if (Math.abs(n) >= 1_000_000) return `${(n / 1_000_000).toLocaleString("vi-VN", { maximumFractionDigits: 1 })}M`;
  if (Math.abs(n) >= 1_000) return `${(n / 1_000).toLocaleString("vi-VN", { maximumFractionDigits: 1 })}K`;
  return n.toLocaleString("vi-VN", { maximumFractionDigits: 1 });
}
