"use server";

import { revalidatePath } from "next/cache";
import { collections, newId } from "@/lib/collections";
import {
  errorMessage,
  field,
  isNextControlFlow,
  optionalField,
  type ActionState,
} from "@/lib/actions";
import { requireMasterAdmin } from "@/server/auth";
import { recordAudit } from "@/server/audit";
import { runMigrations } from "@/server/migrations";
import { getPlatformSettings } from "@/server/platform";

function parseDate(raw: string): Date | null {
  if (!raw) return null;
  const date = new Date(`${raw}T00:00:00.000Z`);
  if (Number.isNaN(date.getTime())) throw new Error("Enter a valid date.");
  return date;
}

export async function createAnnouncementAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  try {
    const actor = await requireMasterAdmin();
    const levelRaw = optionalField(formData, "level");
    const level = (["info", "warning", "critical"] as const).includes(
      levelRaw as "info",
    )
      ? (levelRaw as "info" | "warning" | "critical")
      : "info";

    const { announcements } = await collections();
    await announcements.insertOne({
      _id: await newId(),
      title: field(formData, "title", { min: 2, max: 120 }),
      body: field(formData, "body", { min: 2, max: 1000 }),
      level,
      active: true,
      startsAt: parseDate(optionalField(formData, "startsAt")),
      endsAt: parseDate(optionalField(formData, "endsAt")),
      createdAt: new Date(),
      createdBy: actor._id,
    });

    await recordAudit({
      actorUserId: actor._id,
      actorRole: actor.role,
      action: "platform.announcement_create",
      targetType: "announcement",
      targetId: "new",
      meta: { level },
    });

    revalidatePath("/master-admin/platform");
    return { ok: true, message: "Announcement published to businesses." };
  } catch (error) {
    if (isNextControlFlow(error)) throw error;
    return { error: errorMessage(error) };
  }
}

export async function toggleAnnouncementAction(formData: FormData): Promise<void> {
  const actor = await requireMasterAdmin();
  const announcementId = String(formData.get("announcementId") ?? "");
  const { announcements } = await collections();
  const doc = await announcements.findOne({ _id: announcementId });
  if (!doc) return;

  await announcements.updateOne(
    { _id: doc._id },
    { $set: { active: !doc.active } },
  );
  await recordAudit({
    actorUserId: actor._id,
    actorRole: actor.role,
    action: doc.active ? "platform.announcement_hide" : "platform.announcement_show",
    targetType: "announcement",
    targetId: doc._id,
  });
  revalidatePath("/master-admin/platform");
}

export async function updatePlatformSettingsAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  try {
    const actor = await requireMasterAdmin();
    await getPlatformSettings();

    const { platformSettings } = await collections();
    await platformSettings.updateOne(
      { _id: "platform" },
      {
        $set: {
          maintenanceMode: formData.get("maintenanceMode") === "on",
          announcementBanner: optionalField(formData, "announcementBanner").slice(0, 300),
          integrations: {
            fonepay: formData.get("fonepay") === "on",
            irdCbms: formData.get("irdCbms") === "on",
            email: formData.get("email") === "on",
            sms: formData.get("sms") === "on",
            push: formData.get("push") === "on",
            s3: formData.get("s3") === "on",
          },
          supportEmail: optionalField(formData, "supportEmail").slice(0, 120),
          updatedAt: new Date(),
          updatedBy: actor._id,
        },
      },
    );

    await recordAudit({
      actorUserId: actor._id,
      actorRole: actor.role,
      action: "platform.settings_update",
      targetType: "platform_settings",
      targetId: "platform",
    });

    revalidatePath("/master-admin/platform");
    revalidatePath("/business", "layout");
    return { ok: true, message: "Platform settings saved." };
  } catch (error) {
    if (isNextControlFlow(error)) throw error;
    return { error: errorMessage(error) };
  }
}

export async function respondSupportRequestAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  try {
    const actor = await requireMasterAdmin();
    const requestId = field(formData, "requestId");
    const statusRaw = optionalField(formData, "status");
    const status = (["open", "in_progress", "resolved"] as const).includes(
      statusRaw as "open",
    )
      ? (statusRaw as "open" | "in_progress" | "resolved")
      : "in_progress";

    const { supportRequests } = await collections();
    const result = await supportRequests.updateOne(
      { _id: requestId },
      {
        $set: {
          response: optionalField(formData, "response").slice(0, 1000),
          status,
          respondedBy: actor._id,
          respondedAt: new Date(),
          updatedAt: new Date(),
        },
      },
    );
    if (result.matchedCount === 0) return { error: "Support request not found." };

    await recordAudit({
      actorUserId: actor._id,
      actorRole: actor.role,
      action: "platform.support_response",
      targetType: "support_request",
      targetId: requestId,
      meta: { status },
    });

    revalidatePath("/master-admin/platform");
    return { ok: true, message: "Support request updated." };
  } catch (error) {
    if (isNextControlFlow(error)) throw error;
    return { error: errorMessage(error) };
  }
}

export async function runMigrationsAction(): Promise<ActionState> {
  try {
    const actor = await requireMasterAdmin();
    const results = await runMigrations();
    const applied = results.filter((result) => result.status === "applied").length;
    const failed = results.filter((result) => result.status === "failed");

    await recordAudit({
      actorUserId: actor._id,
      actorRole: actor.role,
      action: "platform.migrations",
      targetType: "database",
      targetId: "schema_migrations",
      meta: { applied, failed: failed.map((entry) => entry.id) },
    });

    revalidatePath("/master-admin/platform");
    if (failed.length > 0) {
      return {
        error: `${failed.length} migration(s) failed: ${failed.map((entry) => entry.id).join(", ")}.`,
      };
    }
    return { ok: true, message: `${applied} migration(s) applied.` };
  } catch (error) {
    if (isNextControlFlow(error)) throw error;
    return { error: errorMessage(error) };
  }
}
