"use server";

import { redirect } from "next/navigation";
import { confirmClaim } from "@/lib/claims";

export async function confirm(f: FormData) {
  const token = String(f.get("token") ?? "");
  const r = await confirmClaim(token);
  if ("error" in r) redirect(`/claim/verify/${encodeURIComponent(token)}?e=${r.error}`);
  redirect(r.redirect);
}
