"use server";

import { revalidatePath } from "next/cache";
import {
  errorMessage,
  field,
  isNextControlFlow,
  optionalField,
  type ActionState,
} from "@/lib/actions";
import { hasBusinessPermission, requireBusinessAccess } from "@/server/auth";
import { limitMessage, requestKey } from "@/server/rate-limit";
import {
  createWebsiteInquiry,
  placeWebsiteOrder,
  updateWebsiteSettings,
} from "@/server/website";

export async function updateWebsiteAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  try {
    const businessId = field(formData, "businessId");
    const { user, membership } = await requireBusinessAccess(businessId);
    if (!hasBusinessPermission(membership, "settings")) {
      return { error: "You do not have permission to edit the website." };
    }

    await updateWebsiteSettings({
      businessId,
      userId: user._id,
      userRole: user.role,
      slug: field(formData, "slug", { min: 2, max: 60 }),
      enabled: formData.get("enabled") === "on",
      headline: optionalField(formData, "headline"),
      about: optionalField(formData, "about"),
      contactPhone: optionalField(formData, "contactPhone"),
      contactEmail: optionalField(formData, "contactEmail"),
      address: optionalField(formData, "address"),
      themeColor: optionalField(formData, "themeColor") || "#0f766e",
      customDomain: optionalField(formData, "customDomain"),
      sections: {
        catalogue: formData.get("catalogue") === "on",
        services: formData.get("services") === "on",
        contact: formData.get("contact") === "on",
        inquiry: formData.get("inquiry") === "on",
        orders: formData.get("orders") === "on",
      },
    });

    revalidatePath(`/business/${businessId}/website`);
    return { ok: true, message: "Website settings saved." };
  } catch (error) {
    if (isNextControlFlow(error)) throw error;
    return { error: errorMessage(error) };
  }
}

/** Public form. The honeypot field is the only abuse guard available here. */
export async function createInquiryAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  try {
    if (optionalField(formData, "company")) {
      return { error: "Could not send this form." };
    }
    const businessId = field(formData, "businessId");
    const limited = await limitMessage([
      {
        key: await requestKey(`website-inquiry:${businessId}`),
        limit: 10,
        windowSeconds: 3600,
      },
    ]);
    if (limited) return { error: limited };
    const doc = await createWebsiteInquiry({
      businessId,
      name: field(formData, "name", { min: 2, max: 90 }),
      phone: optionalField(formData, "phone").slice(0, 30),
      email: optionalField(formData, "email").slice(0, 120),
      message: field(formData, "message", { min: 3, max: 1000 }),
      kind: optionalField(formData, "kind") === "quote" ? "quote" : "inquiry",
    });

    revalidatePath(`/business/${businessId}/website`);
    return {
      ok: true,
      message: `Thank you. Your ${doc.kind === "quote" ? "quotation request" : "message"} was received.`,
    };
  } catch (error) {
    if (isNextControlFlow(error)) throw error;
    return { error: errorMessage(error) };
  }
}

export async function placeOrderAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  try {
    if (optionalField(formData, "company")) {
      return { error: "Could not place this order." };
    }
    const businessId = field(formData, "businessId");
    const limited = await limitMessage([
      {
        key: await requestKey(`website-order:${businessId}`),
        limit: 5,
        windowSeconds: 3600,
      },
    ]);
    if (limited) return { error: limited };
    const productIds = formData.getAll("orderProductId").map(String);
    const quantities = formData.getAll("orderQty").map(String);
    const items = productIds
      .map((productId, index) => ({
        productId,
        qty: Number(quantities[index] ?? 0) || 0,
      }))
      .filter((item) => item.productId && item.qty > 0);

    const orderId = await placeWebsiteOrder({
      businessId,
      customerName: field(formData, "customerName", { min: 2, max: 90 }),
      phone: field(formData, "phone", { min: 6, max: 30 }),
      email: optionalField(formData, "email").slice(0, 120),
      address: optionalField(formData, "address").slice(0, 180),
      note: optionalField(formData, "note").slice(0, 300),
      items,
    });

    revalidatePath(`/business/${businessId}/orders`);
    revalidatePath(`/business/${businessId}/website`);
    return {
      ok: true,
      message: `Order received (${orderId.slice(-6)}). The business will confirm it.`,
    };
  } catch (error) {
    if (isNextControlFlow(error)) throw error;
    return { error: errorMessage(error) };
  }
}
