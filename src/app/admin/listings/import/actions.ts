"use server";

import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/admin";
import { importBrokers, importSchema, type ImportResult } from "@/lib/claims";

export type ImportState = { results?: ImportResult[]; error?: string } | undefined;

/** Import one broker spec or an array of up to 50, as unclaimed public profiles. */
export async function runImport(_: ImportState, f: FormData): Promise<ImportState> {
  const { s } = await requireAdmin();
  let raw: unknown;
  try { raw = JSON.parse(String(f.get("spec") ?? "")); } catch { return { error: "That isn't valid JSON." }; }
  const parsed = importSchema.safeParse(raw);
  if (!parsed.success) return { error: `Check the spec: ${parsed.error.issues.slice(0, 4).map((i) => `${i.path.join(".")} ${i.message}`).join("; ")}` };
  const results = await importBrokers(parsed.data, s.userId);
  revalidatePath("/admin/listings"); revalidatePath("/admin/accounts"); revalidatePath("/find");
  return { results };
}
