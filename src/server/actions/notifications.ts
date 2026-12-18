"use server";

import { revalidatePath } from "next/cache";
import {
  errorMessage,
  field,
  isNextControlFlow,
  type ActionState,
} from "@/lib/actions";
import { hasBusinessPermission, requireBusinessAccess } from "@/server/auth";
import {
  generateNotifications,
  markNotification,
  processNotificationOutbox,
  updateNotificationPrefs,
} from "@/server/notifications";

function refresh(businessId: string) {
  revalidatePath(`/business/${businessId}/notifications`);
  revalidatePath(`/business/${businessId}`);
}

export async function generateNotificationsAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  try {
    const businessId = field(formData, "businessId");
    await requireBusinessAccess(businessId);

    const result = await generateNotifications(businessId);
    refresh(businessId);
    return {
      ok: true,
      message:
        result.created === 0
          ? "No new alerts. Existing ones are not duplicated."
          : `${result.created} new alert${result.created === 1 ? "" : "s"}.`,
    };
  } catch (error) {
    if (isNextControlFlow(error)) throw error;
    return { error: errorMessage(error) };
  }
}

export async function markNotificationAction(formData: FormData): Promise<void> {
  const businessId = String(formData.get("businessId") ?? "");
  const notificationId = String(formData.get("notificationId") ?? "");
  const status = formData.get("status") === "dismissed" ? "dismissed" : "read";
  await requireBusinessAccess(businessId);
  await markNotification({ businessId, notificationId, status });
  refresh(businessId);
}

export async function updateNotificationPrefsAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  try {
    const businessId = field(formData, "businessId");
    const { user, membership } = await requireBusinessAccess(businessId);
    if (!hasBusinessPermission(membership, "settings")) {
      return { error: "You do not have permission to change notification settings." };
    }

    await updateNotificationPrefs({
      businessId,
      prefs: {
        email: formData.get("email") === "on",
        sms: formData.get("sms") === "on",
        push: formData.get("push") === "on",
      },
      userId: user._id,
      userRole: user.role,
    });

    refresh(businessId);
    return { ok: true, message: "Notification channels saved." };
  } catch (error) {
    if (isNextControlFlow(error)) throw error;
    return { error: errorMessage(error) };
  }
}

export async function processOutboxAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  try {
    const businessId = field(formData, "businessId");
    const { membership } = await requireBusinessAccess(businessId);
    if (!hasBusinessPermission(membership, "settings")) {
      return { error: "You do not have permission to process notifications." };
    }

    const result = await processNotificationOutbox(businessId);
    refresh(businessId);
    return {
      ok: true,
      message: `Processed: ${result.sent} sent, ${result.skipped} skipped (no provider), ${result.retried} retried, ${result.failed} failed.`,
    };
  } catch (error) {
    if (isNextControlFlow(error)) throw error;
    return { error: errorMessage(error) };
  }
}
