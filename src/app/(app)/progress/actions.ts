"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import { requireUserId } from "@/lib/auth";
import { saveBodyWeight } from "@/lib/body-metrics";

export type WeightState = { error?: string; saved?: boolean } | undefined;

const weightInput = z.object({
  weightKg: z.coerce
    .number({ message: "Nhập cân nặng." })
    .min(30, "Cân nặng cần từ 30 đến 250 kg.")
    .max(250, "Cân nặng cần từ 30 đến 250 kg."),
});

export async function logBodyWeight(_prev: WeightState, formData: FormData): Promise<WeightState> {
  const userId = await requireUserId();
  const parsed = weightInput.safeParse({ weightKg: String(formData.get("weightKg") ?? "").replace(",", ".") });
  if (!parsed.success) return { error: parsed.error.issues[0].message };

  await saveBodyWeight(userId, parsed.data.weightKg);
  refresh();
  return { saved: true };
}
