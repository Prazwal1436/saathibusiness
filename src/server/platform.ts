import "server-only";

import { collections } from "@/lib/collections";
import type { PlatformSettingsDoc } from "@/lib/types";

const PLATFORM_ID = "platform";

const DEFAULTS: PlatformSettingsDoc = {
  _id: PLATFORM_ID,
  maintenanceMode: false,
  announcementBanner: "",
  integrations: {
    fonepay: false,
    irdCbms: false,
    email: false,
    sms: false,
    push: false,
    s3: false,
  },
  supportEmail: "",
  updatedAt: new Date(0),
  updatedBy: "",
};

export async function getPlatformSettings(): Promise<PlatformSettingsDoc> {
  const { platformSettings } = await collections();
  const existing = await platformSettings.findOne({ _id: PLATFORM_ID });
  if (existing) return existing;

  try {
    await platformSettings.insertOne({ ...DEFAULTS, updatedAt: new Date() });
  } catch {
    // Another request created it first.
  }
  return (await platformSettings.findOne({ _id: PLATFORM_ID })) ?? DEFAULTS;
}
