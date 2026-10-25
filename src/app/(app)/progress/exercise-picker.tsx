"use client";

import { useRouter } from "next/navigation";

export function ExercisePicker({
  options,
  selected,
}: {
  options: { id: string; name: string; sessions: number }[];
  selected: string;
}) {
  const router = useRouter();
  return (
    <select
      aria-label="Chọn bài tập"
      value={selected}
      onChange={(e) => router.replace(`/progress?exercise=${encodeURIComponent(e.target.value)}`, { scroll: false })}
      className="h-11 w-full rounded-xl border border-border bg-card px-3 text-base outline-none focus:border-primary focus:ring-2 focus:ring-primary/30"
    >
      {options.map((o) => (
        <option key={o.id} value={o.id}>
          {o.name} ({o.sessions} buổi)
        </option>
      ))}
    </select>
  );
}
