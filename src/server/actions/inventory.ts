"use server";

import { revalidatePath } from "next/cache";
import { collections, newId } from "@/lib/collections";
import {
  errorMessage,
  field,
  isNextControlFlow,
  numberField,
  optionalField,
  type ActionState,
} from "@/lib/actions";
import { slugify } from "@/lib/format";
import { withTransaction } from "@/lib/db";
import { toPaisa } from "@/lib/money";
import { parseForm, productSchema } from "@/lib/validation";
import { ACCOUNT, ensureChartOfAccounts, postJournal } from "@/server/accounting";
import { canManageInventory, requireBusinessAccess } from "@/server/auth";
import { recordAudit } from "@/server/audit";
import {
  ensureBranchBalance,
  moveStock,
  transferStock,
} from "@/server/inventory";

function refresh(businessId: string) {
  revalidatePath(`/business/${businessId}`);
  revalidatePath(`/business/${businessId}/inventory`);
  revalidatePath(`/business/${businessId}/sales/new`);
  revalidatePath(`/business/${businessId}/purchases/new`);
}

async function uniqueSku(businessId: string, base: string): Promise<string> {
  const { products } = await collections();
  const root = (slugify(base) || "item").toUpperCase().slice(0, 24);
  let candidate = root;
  let counter = 2;
  while (await products.findOne({ businessId, sku: candidate })) {
    candidate = `${root}-${counter}`;
    counter += 1;
  }
  return candidate;
}

export async function createProductAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  try {
    const input = parseForm(productSchema, formData);
    const businessId = input.businessId;
    const { user, membership } = await requireBusinessAccess(businessId);
    if (!canManageInventory(membership)) {
      return { error: "You do not have permission to add products." };
    }

    const isService = input.kind === "service";
    const name = input.name;
    const sku = input.sku || (await uniqueSku(businessId, name));
    const salePrice = toPaisa(input.salePrice);
    const purchasePrice = toPaisa(input.purchasePrice);
    const wholesalePrice = toPaisa(input.wholesalePrice) || salePrice;
    const openingQty = isService ? 0 : input.openingQty;

    const { products } = await collections();
    if (await products.findOne({ businessId, sku })) {
      return { error: `SKU ${sku} is already used in this business.` };
    }

    const now = new Date();
    const productId = await newId();
    await products.insertOne({
      _id: productId,
      businessId,
      name,
      sku,
      category: input.category,
      brand: input.brand,
      barcode: input.barcode,
      unit: input.unit || "pcs",
      kind: input.kind,
      salePrice,
      purchasePrice,
      wholesalePrice,
      avgCost: 0,
      taxRate: input.taxRate,
      taxClassification: input.taxClassification,
      stockQty: 0,
      reorderLevel: input.reorderLevel,
      servicePriceType: isService ? input.servicePriceType : undefined,
      imageUrl: input.imageUrl,
      parentId: input.parentId || null,
      variantLabel: input.variantLabel,
      trackStock: !isService,
      status: "active",
      createdAt: now,
      updatedAt: now,
    });

    if (openingQty > 0) {
      const unitCost = purchasePrice || salePrice;
      await moveStock({
        businessId,
        productId,
        type: "opening",
        qty: openingQty,
        unitCost,
        referenceType: "manual",
        referenceId: null,
        note: "Opening stock",
        createdBy: user._id,
      });
      const value = Math.round(openingQty * unitCost);
      if (value > 0) {
        await ensureChartOfAccounts(businessId);
        await postJournal({
          businessId,
          date: now,
          memo: `Opening stock: ${name}`,
          sourceType: "opening",
          sourceId: productId,
          lines: [
            { code: ACCOUNT.inventory, debit: value },
            { code: ACCOUNT.equity, credit: value },
          ],
        });
      }
    }

    await recordAudit({
      actorUserId: user._id,
      actorRole: user.role,
      action: "product.create",
      targetType: "product",
      targetId: productId,
      meta: { name, sku, openingQty },
    });

    refresh(businessId);
    return { ok: true, message: `${name} added to the catalogue.` };
  } catch (error) {
    if (isNextControlFlow(error)) throw error;
    return { error: errorMessage(error) };
  }
}

export async function updateProductAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  try {
    const businessId = field(formData, "businessId");
    const productId = field(formData, "productId");
    const { user, membership } = await requireBusinessAccess(businessId);
    if (!canManageInventory(membership)) {
      return { error: "You do not have permission to edit products." };
    }

    const name = field(formData, "name", { min: 2, max: 90 });
    const category = optionalField(formData, "category").slice(0, 60);
    const unit = optionalField(formData, "unit").slice(0, 12) || "pcs";
    const salePrice = toPaisa(optionalField(formData, "salePrice"));
    const purchasePrice = toPaisa(optionalField(formData, "purchasePrice"));
    const taxRate = numberField(formData, "taxRate", "Tax rate", {
      min: 0,
      max: 100,
      fallback: 0,
    });
    const reorderLevel = numberField(formData, "reorderLevel", "Reorder level", {
      min: 0,
      fallback: 0,
    });

    const { products } = await collections();
    const result = await products.updateOne(
      { _id: productId, businessId },
      {
        $set: {
          name,
          category,
          unit,
          salePrice,
          purchasePrice,
          taxRate,
          reorderLevel,
          updatedAt: new Date(),
        },
      },
    );
    if (result.matchedCount === 0) return { error: "Product not found." };

    await recordAudit({
      actorUserId: user._id,
      actorRole: user.role,
      action: "product.update",
      targetType: "product",
      targetId: productId,
      meta: { name },
    });
    refresh(businessId);
    return { ok: true, message: "Product updated." };
  } catch (error) {
    if (isNextControlFlow(error)) throw error;
    return { error: errorMessage(error) };
  }
}

export async function toggleProductStatusAction(formData: FormData): Promise<void> {
  const businessId = String(formData.get("businessId") ?? "");
  const productId = String(formData.get("productId") ?? "");
  const { user, membership } = await requireBusinessAccess(businessId);
  if (!canManageInventory(membership)) return;

  const { products } = await collections();
  const product = await products.findOne({ _id: productId, businessId });
  if (!product) return;
  const status = product.status === "active" ? "archived" : "active";
  await products.updateOne(
    { _id: productId, businessId },
    { $set: { status, updatedAt: new Date() } },
  );
  await recordAudit({
    actorUserId: user._id,
    actorRole: user.role,
    action: `product.${status === "active" ? "activate" : "archive"}`,
    targetType: "product",
    targetId: productId,
  });
  refresh(businessId);
}

export async function adjustStockAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  try {
    const businessId = field(formData, "businessId");
    const productId = field(formData, "productId");
    const { user, membership } = await requireBusinessAccess(businessId);
    if (!canManageInventory(membership)) {
      return { error: "You do not have permission to adjust stock." };
    }
    const qty = numberField(formData, "qty", "Quantity");
    if (qty === 0) return { error: "Enter a quantity other than zero." };
    const reason = optionalField(formData, "reason").slice(0, 140) || "Manual adjustment";

    const { products } = await collections();
    const product = await products.findOne({ _id: productId, businessId });
    if (!product) return { error: "Product not found." };
    if (product.status !== "active") {
      return { error: "Reactivate this product before adjusting its stock." };
    }

    const cost = product.avgCost;
    const movedCost = await moveStock({
      businessId,
      productId,
      type: "adjustment",
      qty,
      unitCost: cost,
      referenceType: "manual",
      referenceId: null,
      note: reason,
      createdBy: user._id,
    });
    const value = qty < 0 ? movedCost : Math.round(qty * cost);
    if (value > 0) {
      await ensureChartOfAccounts(businessId);
      await postJournal({
        businessId,
        date: new Date(),
        memo: `Stock adjustment: ${product.name} (${reason})`,
        sourceType: "opening",
        sourceId: productId,
        lines:
          qty > 0
            ? [
                { code: ACCOUNT.inventory, debit: value },
                { code: ACCOUNT.expenses, credit: value },
              ]
            : [
                { code: ACCOUNT.expenses, debit: value },
                { code: ACCOUNT.inventory, credit: value },
              ],
      });
    }

    await recordAudit({
      actorUserId: user._id,
      actorRole: user.role,
      action: "stock.adjust",
      targetType: "product",
      targetId: productId,
      meta: { qty, reason },
    });
    refresh(businessId);
    return {
      ok: true,
      message: `Stock ${qty > 0 ? "increased" : "reduced"} by ${Math.abs(qty)} ${product.unit}.`,
    };
  } catch (error) {
    if (isNextControlFlow(error)) throw error;
    return { error: errorMessage(error) };
  }
}

export async function transferStockAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  try {
    const businessId = field(formData, "businessId");
    const { user, membership } = await requireBusinessAccess(businessId);
    if (!canManageInventory(membership)) {
      return { error: "You do not have permission to transfer stock." };
    }

    const fromBranchId = field(formData, "fromBranchId");
    const toBranchId = field(formData, "toBranchId");
    const productId = field(formData, "productId");
    const qty = numberField(formData, "qty", "Quantity", { min: 0.001 });
    const note = optionalField(formData, "note").slice(0, 140);

    await withTransaction((session) =>
      transferStock(
        {
          businessId,
          fromBranchId,
          toBranchId,
          productId,
          qty,
          note,
          createdBy: user._id,
        },
        session,
      ),
    );

    await recordAudit({
      actorUserId: user._id,
      actorRole: user.role,
      action: "stock.transfer",
      targetType: "product",
      targetId: productId,
      meta: { fromBranchId, toBranchId, qty },
    });

    refresh(businessId);
    return { ok: true, message: "Stock transferred between locations." };
  } catch (error) {
    if (isNextControlFlow(error)) throw error;
    return { error: errorMessage(error) };
  }
}

export async function postStockCountAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  try {
    const businessId = field(formData, "businessId");
    const { user, membership } = await requireBusinessAccess(businessId);
    if (!canManageInventory(membership)) {
      return { error: "You do not have permission to post a stock count." };
    }

    const branchId = field(formData, "branchId");
    const productId = field(formData, "productId");
    const countedQty = numberField(formData, "countedQty", "Counted quantity", {
      min: 0,
    });
    const note = optionalField(formData, "note").slice(0, 140) || "Physical stock count";

    const message = await withTransaction(async (session) => {
      const { products, stockBalances } = await collections();
      const product = await products.findOne(
        { _id: productId, businessId },
        { session },
      );
      if (!product) return "Product not found.";

      await ensureBranchBalance(businessId, branchId, product, session);
      const balance = await stockBalances.findOne(
        { businessId, branchId, productId },
        { session },
      );
      const systemQty = balance?.qty ?? product.stockQty;
      const variance = countedQty - systemQty;

      if (variance !== 0) {
        await moveStock(
          {
            businessId,
            branchId,
            productId,
            type: "adjustment",
            qty: variance,
            unitCost: product.avgCost,
            referenceType: "manual",
            referenceId: null,
            note: `${note} (system ${systemQty} → counted ${countedQty})`,
            createdBy: user._id,
          },
          session,
        );
      }

      await stockBalances.updateOne(
        { businessId, branchId, productId },
        { $set: { qty: countedQty, updatedAt: new Date() } },
        { session },
      );

      await recordAudit({
        actorUserId: user._id,
        actorRole: user.role,
        action: "stock.count",
        targetType: "product",
        targetId: productId,
        meta: { branchId, systemQty, countedQty, variance },
      });

      return variance === 0
        ? "Stock matches the count. Nothing adjusted."
        : `Count posted: adjusted by ${variance} ${product.unit}.`;
    });

    refresh(businessId);
    return { ok: true, message };
  } catch (error) {
    if (isNextControlFlow(error)) throw error;
    return { error: errorMessage(error) };
  }
}
