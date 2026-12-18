"use server";

import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { collections } from "@/lib/collections";
import { LOCALE_COOKIE } from "@/lib/i18n";
import { requireBusinessAccess } from "@/server/auth";

/** Interface language is a cookie preference, not business data. */
export async function setLocaleAction(formData: FormData): Promise<void> {
  const locale = formData.get("locale") === "np" ? "np" : "en";
  const cookieStore = await cookies();
  cookieStore.set(LOCALE_COOKIE, locale, {
    path: "/",
    maxAge: 60 * 60 * 24 * 365,
    sameSite: "lax",
  });
  revalidatePath("/", "layout");
}

/** Simple mode hides advanced finance screens for a shopkeeper's daily work. */
export async function setUiModeAction(formData: FormData): Promise<void> {
  const businessId = String(formData.get("businessId") ?? "");
  const mode = formData.get("uiMode") === "simple" ? "simple" : "full";
  const { user } = await requireBusinessAccess(businessId);

  const { memberships } = await collections();
  await memberships.updateOne(
    { userId: user._id, businessId },
    { $set: { uiMode: mode } },
  );
  revalidatePath(`/business/${businessId}`);
}
