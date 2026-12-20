import { collections } from "@/lib/collections";
import { toPaisa } from "@/lib/money";
import {
  ApiError,
  handle,
  json,
  num,
  readJson,
  requireApiBusiness,
  requirePermission,
  str,
} from "@/server/api";
import { recordAudit } from "@/server/audit";

type Params = { params: Promise<{ businessId: string; productId: string }> };

/** One product with its latest stock movements. */
export async function GET(_request: Request, { params }: Params): Promise<Response> {
  return handle(async () => {
    const { businessId, productId } = await params;
    await requireApiBusiness(businessId);
    const { products, stockMovements } = await collections();
    const product = await products.findOne({ _id: productId, businessId });
    if (!product) throw new ApiError(404, "Product not found.");
    const movements = await stockMovements
      .find({ businessId, productId })
      .sort({ createdAt: -1 })
      .limit(30)
      .toArray();
    return json({ product, movements });
  });
}

/** Edits price, tax and other catalogue fields. */
export async function PATCH(request: Request, { params }: Params): Promise<Response> {
  return handle(async () => {
    const { businessId, productId } = await params;
    const { user, membership } = await requireApiBusiness(businessId);
    requirePermission(membership, "inventory", "You do not have permission to edit products.");

    const body = await readJson(request);
    const { products } = await collections();
    const existing = await products.findOne({ _id: productId, businessId });
    if (!existing) throw new ApiError(404, "Product not found.");

    const set: Record<string, unknown> = { updatedAt: new Date() };
    if (body.name !== undefined) {
      const name = str(body, "name");
      if (name.length < 2 || name.length > 90) throw new ApiError(400, "Enter a valid item name.");
      set.name = name;
    }
    if (body.category !== undefined) set.category = str(body, "category").slice(0, 60);
    if (body.brand !== undefined) set.brand = str(body, "brand").slice(0, 60);
    if (body.barcode !== undefined) set.barcode = str(body, "barcode").slice(0, 60);
    if (body.unit !== undefined) set.unit = str(body, "unit").slice(0, 12) || "pcs";
    if (body.salePrice !== undefined) set.salePrice = toPaisa(str(body, "salePrice"));
    if (body.purchasePrice !== undefined) set.purchasePrice = toPaisa(str(body, "purchasePrice"));
    if (body.wholesalePrice !== undefined) set.wholesalePrice = toPaisa(str(body, "wholesalePrice"));
    if (body.taxRate !== undefined) set.taxRate = Math.min(100, Math.max(0, num(body, "taxRate")));
    if (body.reorderLevel !== undefined) set.reorderLevel = Math.max(0, num(body, "reorderLevel"));
    if (body.status !== undefined) {
      const status = str(body, "status");
      if (status !== "active" && status !== "archived") throw new ApiError(400, "Unknown status.");
      set.status = status;
    }

    await products.updateOne({ _id: productId, businessId }, { $set: set });
    await recordAudit({
      actorUserId: user._id,
      actorRole: user.role,
      action: "product.update",
      targetType: "product",
      targetId: productId,
      meta: { name: set.name ?? existing.name },
    });
    return json(await products.findOne({ _id: productId }));
  });
}

/** Archives a product (keeps its history). Reactivate with PATCH status=active. */
export async function DELETE(_request: Request, { params }: Params): Promise<Response> {
  return handle(async () => {
    const { businessId, productId } = await params;
    const { user, membership } = await requireApiBusiness(businessId);
    requirePermission(membership, "inventory", "You do not have permission to archive products.");
    const { products } = await collections();
    const result = await products.updateOne(
      { _id: productId, businessId },
      { $set: { status: "archived", updatedAt: new Date() } },
    );
    if (result.matchedCount === 0) throw new ApiError(404, "Product not found.");
    await recordAudit({
      actorUserId: user._id,
      actorRole: user.role,
      action: "product.archive",
      targetType: "product",
      targetId: productId,
    });
    return json({ _id: productId, status: "archived" });
  });
}
