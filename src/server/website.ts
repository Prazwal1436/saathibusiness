import "server-only";

import { collections, newId } from "@/lib/collections";
import { slugify } from "@/lib/format";
import type {
  BusinessDoc,
  BusinessWebsiteDoc,
  UserRole,
  WebsiteInquiryDoc,
  WebsiteSections,
} from "@/lib/types";
import { recordAudit } from "@/server/audit";
import { createOrder } from "@/server/orders";

export const DEFAULT_SECTIONS: WebsiteSections = {
  catalogue: true,
  services: true,
  contact: true,
  inquiry: true,
  orders: false,
};

/** One website per business, created lazily from the business profile. */
export async function getOrCreateWebsite(
  businessId: string,
): Promise<BusinessWebsiteDoc> {
  const { businesses, websites } = await collections();
  const existing = await websites.findOne({ businessId });
  if (existing) return existing;

  const business = await businesses.findOne({ _id: businessId });
  if (!business) throw new Error("Business not found.");

  let slug = business.slug;
  let counter = 2;
  while (await websites.findOne({ slug })) {
    slug = `${business.slug}-${counter}`;
    counter += 1;
  }

  const now = new Date();
  const doc: BusinessWebsiteDoc = {
    _id: await newId(),
    businessId,
    slug,
    enabled: false,
    headline: `Welcome to ${business.name}`,
    about: "",
    contactPhone: business.phone ?? "",
    contactEmail: business.email ?? "",
    address: business.address,
    themeColor: "#0f766e",
    sections: DEFAULT_SECTIONS,
    customDomain: "",
    createdAt: now,
    updatedAt: now,
  };
  await websites.insertOne(doc);
  return doc;
}

export async function updateWebsiteSettings(input: {
  businessId: string;
  userId: string;
  userRole: UserRole;
  slug: string;
  enabled: boolean;
  headline: string;
  about: string;
  contactPhone: string;
  contactEmail: string;
  address: string;
  themeColor: string;
  sections: WebsiteSections;
  customDomain: string;
}): Promise<void> {
  const { websites } = await collections();
  const slug = slugify(input.slug);
  if (!slug) throw new Error("Enter a valid website link code.");

  const duplicate = await websites.findOne({
    slug,
    businessId: { $ne: input.businessId },
  });
  if (duplicate) throw new Error("That website link code is already taken.");

  const customDomain = input.customDomain
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, "")
    .replace(/\/.*$/, "");
  if (customDomain) {
    const domainTaken = await websites.findOne({
      customDomain,
      businessId: { $ne: input.businessId },
    });
    if (domainTaken) throw new Error("That domain is connected to another business.");
  }

  const themeColor = /^#[0-9a-fA-F]{6}$/.test(input.themeColor)
    ? input.themeColor
    : "#0f766e";

  await websites.updateOne(
    { businessId: input.businessId },
    {
      $set: {
        slug,
        enabled: input.enabled,
        headline: input.headline.slice(0, 140),
        about: input.about.slice(0, 1200),
        contactPhone: input.contactPhone.slice(0, 30),
        contactEmail: input.contactEmail.slice(0, 120),
        address: input.address.slice(0, 180),
        themeColor,
        sections: input.sections,
        customDomain,
        updatedAt: new Date(),
      },
    },
  );

  await recordAudit({
    actorUserId: input.userId,
    actorRole: input.userRole,
    action: "website.update",
    targetType: "business_website",
    targetId: input.businessId,
    meta: { slug, enabled: input.enabled, customDomain },
  });
}

/**
 * Resolves the public site by link code or a connected custom domain (host).
 * Returns nothing when the site does not exist or is disabled.
 */
export async function resolveWebsite(input: {
  slug?: string;
  host?: string;
}): Promise<{ website: BusinessWebsiteDoc; business: BusinessDoc } | null> {
  const { businesses, websites } = await collections();
  let website = null;

  if (input.slug) {
    website = await websites.findOne({ slug: input.slug });
  }
  if (!website && input.host) {
    const host = input.host.split(":")[0].toLowerCase();
    website = await websites.findOne({ customDomain: host });
  }
  if (!website || !website.enabled) return null;

  const business = await businesses.findOne({ _id: website.businessId });
  if (!business) return null;
  return { website, business };
}

export async function createWebsiteInquiry(input: {
  businessId: string;
  name: string;
  phone: string;
  email: string;
  message: string;
  kind: "inquiry" | "quote";
}): Promise<WebsiteInquiryDoc> {
  const { websites } = await collections();
  const website = await websites.findOne({
    businessId: input.businessId,
    enabled: true,
  });
  if (!website) throw new Error("This website is not available.");

  const doc: WebsiteInquiryDoc = {
    _id: await newId(),
    businessId: input.businessId,
    name: input.name,
    phone: input.phone,
    email: input.email,
    message: input.message,
    kind: input.kind,
    status: "new",
    createdAt: new Date(),
  };
  const { websiteInquiries } = await collections();
  await websiteInquiries.insertOne(doc);
  return doc;
}

/**
 * Takes an online order into the same order pipeline as the counter. Creates
 * or reuses a customer record so Khata, invoices and fulfilment stay joined.
 */
export async function placeWebsiteOrder(input: {
  businessId: string;
  customerName: string;
  phone: string;
  email: string;
  address: string;
  note: string;
  items: { productId: string; qty: number }[];
}): Promise<string> {
  const { parties, products, websites } = await collections();
  const website = await websites.findOne({
    businessId: input.businessId,
    enabled: true,
  });
  if (!website || !website.sections.orders) {
    throw new Error("Online ordering is not enabled for this business.");
  }
  if (!input.customerName.trim() || !input.phone.trim()) {
    throw new Error("Enter your name and phone number.");
  }

  const items = input.items.filter((item) => item.productId && item.qty > 0);
  if (items.length === 0) throw new Error("Choose at least one item.");

  const productDocs = await products
    .find({
      _id: { $in: items.map((item) => item.productId) },
      businessId: input.businessId,
      status: "active",
    })
    .toArray();
  const byId = new Map(productDocs.map((product) => [product._id, product]));

  const rawLines = items.map((item) => {
    const product = byId.get(item.productId);
    if (!product) throw new Error("An item is no longer available.");
    return {
      productId: product._id,
      name: product.name,
      qty: item.qty,
      unitPrice: product.wholesalePrice || product.salePrice,
      taxRate: product.taxRate,
      discount: 0,
    };
  });

  let customer = await parties.findOne({
    businessId: input.businessId,
    phone: input.phone.trim(),
    roles: "customer",
  });
  if (!customer) {
    const now = new Date();
    const partyId = await newId();
    await parties.insertOne({
      _id: partyId,
      businessId: input.businessId,
      name: input.customerName.trim(),
      phone: input.phone.trim(),
      email: input.email.trim(),
      address: input.address.trim(),
      pan: "",
      roles: ["customer"],
      balance: 0,
      customerType: "regular",
      createdAt: now,
      updatedAt: now,
    });
    customer = await parties.findOne({ _id: partyId, businessId: input.businessId });
  }

  const order = await createOrder({
    businessId: input.businessId,
    userId: "system:website",
    userRole: "business_admin",
    customerId: customer?._id ?? null,
    rawLines,
    advance: 0,
    advanceMethod: "cash",
    dueDate: null,
    channel: "online",
    notes: `Online order from ${website.slug}${input.note ? ` · ${input.note}` : ""} · ${input.phone}`,
  });

  return order._id;
}
