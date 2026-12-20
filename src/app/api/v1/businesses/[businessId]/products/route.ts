import { collections, newId } from "@/lib/collections";
import { slugify } from "@/lib/format";
import { toPaisa } from "@/lib/money";
import { ACCOUNT, ensureChartOfAccounts, postJournal } from "@/server/accounting";
import {
  ApiError,
  handle,
  json,
  likePattern,
  num,
  pagination,
  readJson,
  requireApiBusiness,
  requirePermission,
  str,
} from "@/server/api";
import { recordAudit } from "@/server/audit";
import { moveStock } from "@/server/inventory";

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

/** Searchable product catalogue. */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ businessId: string }> },
): Promise<Response> {
  return handle(async () => {
    const { businessId } = await params;
    await requireApiBusiness(businessId);
    const url = new URL(request.url);
    const { limit, offset } = pagination(url);
    const q = url.searchParams.get("q")?.trim() ?? "";
    const status = url.searchParams.get("status") ?? "";
    const kind = url.searchParams.get("kind") ?? "";

    const filter: Record<string, unknown> = { businessId };
    if (status === "active" || status === "archived") filter.status = status;
    if (kind) filter.kind = kind;
    if (q) {
      const pattern = likePattern(q);
      filter.$or = [
        { name: { $regex: pattern, $options: "i" } },
        { sku: { $regex: pattern, $options: "i" } },
        { barcode: { $regex: pattern, $options: "i" } },
        { category: { $regex: pattern, $options: "i" } },
      ];
    }

    const { products } = await collections();
    const [items, total] = await Promise.all([
      products
        .find(filter)
        .sort({ status: 1, name: 1 })
        .skip(offset)
        .limit(limit)
        .toArray(),
      products.countDocuments(filter),
    ]);
    return json({ items, total, limit, offset });
  });
}

/** Adds a catalogue item, optionally with opening stock. */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ businessId: string }> },
): Promise<Response> {
  return handle(async () => {
    const { businessId } = await params;
    const { user, membership } = await requireApiBusiness(businessId);
    requirePermission(membership, "inventory", "You do not have permission to add products.");

    const body = await readJson(request);
    const name = str(body, "name");
    if (name.length < 2) throw new ApiError(400, "Enter an item name.");
    if (name.length > 90) throw new ApiError(400, "Item name is too long.");

    const kindRaw = str(body, "kind", "product");
    const kind = (["product", "service", "raw_material", "finished_good"] as const).includes(
      kindRaw as "product",
    )
      ? (kindRaw as "product" | "service" | "raw_material" | "finished_good")
      : "product";
    const isService = kind === "service";
    const sku = str(body, "sku") || (await uniqueSku(businessId, name));
    const salePrice = toPaisa(str(body, "salePrice"));
    const purchasePrice = toPaisa(str(body, "purchasePrice"));
    const wholesalePrice = toPaisa(str(body, "wholesalePrice")) || salePrice;
    const openingQty = isService ? 0 : Math.max(0, num(body, "openingQty"));

    const { products } = await collections();
    if (await products.findOne({ businessId, sku })) {
      throw new ApiError(409, `SKU ${sku} is already used in this business.`);
    }

    const now = new Date();
    const productId = await newId();
    await products.insertOne({
      _id: productId,
      businessId,
      name,
      sku,
      category: str(body, "category").slice(0, 60),
      brand: str(body, "brand").slice(0, 60),
      barcode: str(body, "barcode").slice(0, 60),
      unit: str(body, "unit") || "pcs",
      kind,
      salePrice,
      purchasePrice,
      wholesalePrice,
      avgCost: 0,
      taxRate: Math.min(100, Math.max(0, num(body, "taxRate"))),
      taxClassification: str(body, "taxClassification").slice(0, 60),
      stockQty: 0,
      reorderLevel: Math.max(0, num(body, "reorderLevel")),
      servicePriceType: isService ? "fixed" : undefined,
      imageUrl: str(body, "imageUrl").slice(0, 300),
      parentId: null,
      variantLabel: str(body, "variantLabel").slice(0, 60),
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

    const product = await products.findOne({ _id: productId });
    return json(product, 201);
  });
}
