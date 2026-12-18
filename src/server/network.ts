import "server-only";

import { collections, newId } from "@/lib/collections";
import type {
  NetworkLinkDoc,
  SharedInvoiceDoc,
  SharedInvoiceLine,
  UserRole,
} from "@/lib/types";
import { recordAudit } from "@/server/audit";
import { createPurchase } from "@/server/purchases";

export async function requestNetworkLink(input: {
  businessId: string;
  targetSlug: string;
  note: string;
  userId: string;
  userRole: UserRole;
}): Promise<NetworkLinkDoc> {
  const { businesses, networkLinks } = await collections();
  const requester = await businesses.findOne({ _id: input.businessId });
  if (!requester) throw new Error("Business not found.");
  const target = await businesses.findOne({
    slug: input.targetSlug.trim().toLowerCase(),
  });
  if (!target) throw new Error("No business uses that link code (slug).");
  if (target._id === requester._id) {
    throw new Error("You cannot link a business to itself.");
  }

  const existing = await networkLinks.findOne({
    $or: [
      { requestedByBusinessId: requester._id, targetBusinessId: target._id },
      { requestedByBusinessId: target._id, targetBusinessId: requester._id },
    ],
  });
  if (existing && existing.status !== "declined" && existing.status !== "revoked") {
    throw new Error("A link already exists or is waiting for a response.");
  }

  const now = new Date();
  if (existing) {
    await networkLinks.updateOne(
      { _id: existing._id },
      {
        $set: {
          requestedByBusinessId: requester._id,
          requestedByName: requester.name,
          targetBusinessId: target._id,
          targetName: target.name,
          status: "requested",
          note: input.note,
          requestedBy: input.userId,
          createdAt: now,
          respondedAt: null,
          respondedBy: "",
        },
      },
    );
    return {
      ...existing,
      requestedByBusinessId: requester._id,
      requestedByName: requester.name,
      targetBusinessId: target._id,
      targetName: target.name,
      status: "requested",
      note: input.note,
      requestedBy: input.userId,
      createdAt: now,
      respondedAt: null,
      respondedBy: "",
    };
  }

  const doc: NetworkLinkDoc = {
    _id: await newId(),
    requestedByBusinessId: requester._id,
    requestedByName: requester.name,
    targetBusinessId: target._id,
    targetName: target.name,
    status: "requested",
    note: input.note,
    requestedBy: input.userId,
    createdAt: now,
    respondedAt: null,
    respondedBy: "",
  };
  await networkLinks.insertOne(doc);

  await recordAudit({
    actorUserId: input.userId,
    actorRole: input.userRole,
    action: "network.link_request",
    targetType: "network_link",
    targetId: doc._id,
    meta: { targetBusinessId: target._id, targetSlug: target.slug },
  });

  return doc;
}

export async function respondToLink(input: {
  linkId: string;
  businessId: string;
  accept: boolean;
  userId: string;
  userRole: UserRole;
}): Promise<void> {
  const { networkLinks } = await collections();
  const link = await networkLinks.findOne({
    _id: input.linkId,
    targetBusinessId: input.businessId,
    status: "requested",
  });
  if (!link) throw new Error("Pending link request not found.");

  await networkLinks.updateOne(
    { _id: link._id, targetBusinessId: input.businessId, status: "requested" },
    {
      $set: {
        status: input.accept ? "active" : "declined",
        respondedAt: new Date(),
        respondedBy: input.userId,
      },
    },
  );

  await recordAudit({
    actorUserId: input.userId,
    actorRole: input.userRole,
    action: input.accept ? "network.link_accept" : "network.link_decline",
    targetType: "network_link",
    targetId: link._id,
  });
}

/**
 * Snapshots a finalized sale for one linked business. The snapshot is
 * immutable; a correction is a new revision with its own reference.
 */
export async function shareSale(input: {
  businessId: string;
  linkId: string;
  saleId: string;
  userId: string;
  userRole: UserRole;
}): Promise<SharedInvoiceDoc> {
  const { businesses, networkLinks, products, sales, sharedInvoices } =
    await collections();

  const link = await networkLinks.findOne({
    _id: input.linkId,
    status: "active",
    $or: [
      { requestedByBusinessId: input.businessId },
      { targetBusinessId: input.businessId },
    ],
  });
  if (!link) throw new Error("Active network link not found.");

  const sale = await sales.findOne({ _id: input.saleId, businessId: input.businessId });
  if (!sale) throw new Error("Invoice not found.");
  if (sale.status !== "posted") {
    throw new Error("Only a posted invoice can be shared.");
  }

  const partnerId =
    link.requestedByBusinessId === input.businessId
      ? link.targetBusinessId
      : link.requestedByBusinessId;
  const business = await businesses.findOne({ _id: input.businessId });

  const previous = await sharedInvoices
    .find({ linkId: link._id, saleId: sale._id })
    .sort({ revision: -1 })
    .limit(1)
    .toArray();
  const last = previous[0];
  if (last && last.status === "accepted") {
    throw new Error("The receiving business already accepted this invoice.");
  }
  const revision = (last?.revision ?? 0) + 1;

  const productIds = sale.lines.map((line) => line.productId).filter(Boolean);
  const productDocs = productIds.length
    ? await products
        .find({ _id: { $in: productIds }, businessId: input.businessId })
        .toArray()
    : [];
  const productById = new Map(productDocs.map((product) => [product._id, product]));

  const lines: SharedInvoiceLine[] = sale.lines.map((line) => {
    const product = productById.get(line.productId);
    return {
      name: line.name,
      sku: product?.sku ?? "",
      barcode: product?.barcode ?? "",
      unit: product?.unit ?? "pcs",
      qty: line.qty,
      unitPrice: line.unitPrice,
      taxRate: line.taxRate,
      discount: line.discount,
      amount: line.amount,
      taxAmount: line.taxAmount,
      total: line.total,
    };
  });

  const doc: SharedInvoiceDoc = {
    _id: await newId(),
    linkId: link._id,
    supplierBusinessId: input.businessId,
    supplierName: business?.name ?? "",
    supplierPan: business?.pan ?? "",
    retailerBusinessId: partnerId,
    saleId: sale._id,
    saleNumber: sale.invoiceNumber,
    reference: `NET-${sale.invoiceNumber}-R${revision}`,
    revision,
    invoiceDate: sale.date,
    lines,
    subtotal: sale.subtotal,
    taxAmount: sale.taxAmount,
    total: sale.total,
    status: "shared",
    retailerPurchaseId: null,
    disputeNote: "",
    createdAt: new Date(),
    createdBy: input.userId,
    respondedAt: null,
    respondedBy: "",
  };
  await sharedInvoices.insertOne(doc);

  await recordAudit({
    actorUserId: input.userId,
    actorRole: input.userRole,
    action: "network.invoice_shared",
    targetType: "shared_invoice",
    targetId: doc._id,
    meta: {
      saleId: sale._id,
      saleNumber: sale.invoiceNumber,
      retailerBusinessId: partnerId,
      revision,
    },
  });

  return doc;
}

/**
 * The receiving business accepts (creating an independent purchase record in
 * its own books) or disputes with a note. The supplier's records are untouched.
 */
export async function respondToSharedInvoice(input: {
  businessId: string;
  sharedId: string;
  accept: boolean;
  note: string;
  userId: string;
  userRole: UserRole;
}): Promise<string | null> {
  const { parties, products, sharedInvoices } = await collections();
  const shared = await sharedInvoices.findOne({
    _id: input.sharedId,
    retailerBusinessId: input.businessId,
  });
  if (!shared) throw new Error("Shared invoice not found.");
  if (shared.status === "accepted") throw new Error("This invoice was already accepted.");

  const now = new Date();
  if (!input.accept) {
    await sharedInvoices.updateOne(
      { _id: shared._id, retailerBusinessId: input.businessId },
      {
        $set: {
          status: "disputed",
          disputeNote: input.note,
          respondedAt: now,
          respondedBy: input.userId,
        },
      },
    );
    await recordAudit({
      actorUserId: input.userId,
      actorRole: input.userRole,
      action: "network.invoice_disputed",
      targetType: "shared_invoice",
      targetId: shared._id,
      meta: { note: input.note },
    });
    return null;
  }

  const rawLines = [];
  for (const line of shared.lines) {
    let product = null;
    if (line.barcode) {
      product = await products.findOne({ businessId: input.businessId, barcode: line.barcode });
    }
    if (!product && line.sku) {
      product = await products.findOne({ businessId: input.businessId, sku: line.sku });
    }
    if (!product) {
      product = await products.findOne({ businessId: input.businessId, name: line.name });
    }
    if (!product) {
      const productId = await newId();
      const productNow = new Date();
      await products.insertOne({
        _id: productId,
        businessId: input.businessId,
        name: line.name,
        sku: line.sku || `NET-${productId.slice(-6).toUpperCase()}`,
        category: "Network",
        brand: "",
        barcode: line.barcode,
        unit: line.unit || "pcs",
        kind: "product",
        salePrice: line.unitPrice,
        purchasePrice: line.unitPrice,
        wholesalePrice: line.unitPrice,
        avgCost: 0,
        taxRate: line.taxRate,
        taxClassification: "",
        stockQty: 0,
        reorderLevel: 0,
        trackStock: true,
        status: "active",
        createdAt: productNow,
        updatedAt: productNow,
      });
      product = await products.findOne({ _id: productId, businessId: input.businessId });
    }
    if (!product) throw new Error("Could not match a product line.");
    rawLines.push({
      productId: product._id,
      name: line.name,
      qty: line.qty,
      unitPrice: line.unitPrice,
      taxRate: line.taxRate,
      discount: line.discount,
    });
  }

  let supplier = await parties.findOne({
    businessId: input.businessId,
    name: shared.supplierName,
  });
  if (!supplier) {
    const partyId = await newId();
    const partyNow = new Date();
    await parties.insertOne({
      _id: partyId,
      businessId: input.businessId,
      name: shared.supplierName,
      phone: "",
      email: "",
      address: "",
      pan: shared.supplierPan,
      roles: ["supplier"],
      balance: 0,
      createdAt: partyNow,
      updatedAt: partyNow,
    });
    supplier = await parties.findOne({ _id: partyId, businessId: input.businessId });
  }

  let purchaseId: string;
  try {
    const purchase = await createPurchase({
      businessId: input.businessId,
      userId: input.userId,
      userRole: input.userRole,
      supplierId: supplier?._id ?? null,
      supplierName: shared.supplierName,
      supplierPan: shared.supplierPan,
      supplierInvoiceNumber: shared.saleNumber,
      supplierInvoiceDate: shared.invoiceDate,
      rawLines,
      paymentMethod: "credit",
      paidAmount: 0,
      goodsType: "domestic",
      capitalGoods: false,
      inputVatEligible: true,
      notes: `Shared by ${shared.supplierName} via Saathi network · ${shared.reference}`,
    });
    purchaseId = purchase._id;
  } catch (error) {
    // A retry after a partial failure must not create a second purchase.
    const { purchases } = await collections();
    const existing = await purchases.findOne({
      businessId: input.businessId,
      supplierName: shared.supplierName,
      invoiceNumber: shared.saleNumber,
    });
    if (!existing) throw error;
    purchaseId = existing._id;
  }

  await sharedInvoices.updateOne(
    { _id: shared._id, retailerBusinessId: input.businessId },
    {
      $set: {
        status: "accepted",
        retailerPurchaseId: purchaseId,
        respondedAt: now,
        respondedBy: input.userId,
      },
    },
  );

  await recordAudit({
    actorUserId: input.userId,
    actorRole: input.userRole,
    action: "network.invoice_accepted",
    targetType: "shared_invoice",
    targetId: shared._id,
    meta: { purchaseId, supplierName: shared.supplierName, saleNumber: shared.saleNumber },
  });

  return purchaseId;
}
