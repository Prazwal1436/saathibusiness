import { z } from "zod";
import { FieldError } from "./actions";
import { isModuleKey, isOperatingModel } from "./modules";
import { isPermissionKey } from "./permissions";
import type { ModuleKey, OperatingModel } from "./types";

/**
 * Shared form schemas. Actions parse FormData through `parseForm` so every
 * input is validated the same way on the server, never only in the browser.
 */

export const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(3, "Enter your email address.")
  .max(120, "Email is too long.")
  .email("Enter a valid email address.");

export const passwordSchema = z
  .string()
  .min(8, "Password must be at least 8 characters.")
  .max(200, "Password is too long.");

export const loginSchema = z.object({
  email: emailSchema,
  password: z.string().min(1, "Enter your password."),
  next: z.string().optional().default(""),
});

export const registerSchema = z.object({
  name: z.string().trim().min(2, "Enter your full name.").max(80),
  email: emailSchema,
  password: passwordSchema,
  businessName: z
    .string()
    .trim()
    .min(2, "Enter your business name.")
    .max(80),
  phone: z.string().trim().max(30).optional().default(""),
  address: z.string().trim().max(160).optional().default(""),
  pan: z.string().trim().max(40).optional().default(""),
  businessType: z.string().trim().max(60).optional().default(""),
  operatingModel: z
    .string()
    .optional()
    .default("")
    .transform((value) => (isOperatingModel(value) ? value : "")),
  existingBusiness: checkboxBoolean(),
  message: z.string().trim().max(600).optional().default(""),
  planId: z.string().trim().optional().default(""),
});

export const businessProfileSchema = z.object({
  businessId: z.string().min(1),
  name: z.string().trim().min(2, "Business name is too short.").max(80),
  address: z.string().trim().max(160).optional().default(""),
  pan: z.string().trim().max(40).optional().default(""),
});

export const createBusinessSchema = z.object({
  name: z.string().trim().min(2, "Business name is too short.").max(80),
  address: z.string().trim().max(160).optional().default(""),
  pan: z.string().trim().max(40).optional().default(""),
});

export const addMemberSchema = z.object({
  businessId: z.string().min(1),
  name: z.string().trim().min(2, "Enter the member's full name.").max(80),
  email: emailSchema,
  role: z.enum(["admin", "staff", "accountant"]).default("staff"),
  password: z.string().max(200).optional().default(""),
});

export const memberAccessSchema = z.object({
  businessId: z.string().min(1),
  membershipId: z.string().min(1),
  allBranches: checkboxBoolean(),
  permissions: checkboxArray().transform((values) =>
    values.filter(isPermissionKey),
  ),
  branchIds: checkboxArray(),
});

export const branchSchema = z.object({
  businessId: z.string().min(1),
  branchId: z.string().optional().default(""),
  name: z.string().trim().min(2, "Branch name is too short.").max(60),
  kind: z.enum(["branch", "warehouse"]).catch("branch"),
  code: z
    .string()
    .trim()
    .max(8)
    .optional()
    .default("")
    .transform((value) => value.toUpperCase()),
  address: z.string().trim().max(160).optional().default(""),
  phone: z.string().trim().max(30).optional().default(""),
});

export const businessSetupSchema = z
  .object({
    businessId: z.string().min(1),
    legalName: z.string().trim().max(120).optional().default(""),
    phone: z.string().trim().max(30).optional().default(""),
    email: z.string().trim().max(120).optional().default(""),
    address: z.string().trim().max(160).optional().default(""),
    panVatStatus: z.enum(["unregistered", "pan", "vat"]).catch("unregistered"),
    vatNumber: z.string().trim().max(40).optional().default(""),
    registrationAuthority: z.string().trim().max(80).optional().default(""),
    registrationNumber: z.string().trim().max(60).optional().default(""),
    operatingModel: z
      .string()
      .refine(isOperatingModel, "Choose what your business does.")
      .transform((value) => value as OperatingModel),
    modules: checkboxArray().transform((values) =>
      values.filter(isModuleKey),
    ) as z.ZodType<ModuleKey[]>,
    fiscalYearStartMonth: z.coerce
      .number()
      .int()
      .min(1, "Choose a fiscal year start month.")
      .max(12)
      .default(7),
    invoicePrefix: z.string().trim().max(8).optional().default(""),
    invoiceFooter: z.string().trim().max(160).optional().default(""),
    existingBusiness: checkboxBoolean(),
  })
  .refine(
    (data) => data.panVatStatus !== "vat" || data.vatNumber.length > 0,
    { message: "Enter the VAT number, or choose PAN only.", path: ["vatNumber"] },
  )
  .refine(
    (data) => data.email === "" || emailSchema.safeParse(data.email).success,
    { message: "Enter a valid email address.", path: ["email"] },
  )
  .refine((data) => data.modules.length > 0, {
    message: "Choose at least one module to show in the workspace.",
    path: ["modules"],
  });

export const openingStockSchema = z.object({
  businessId: z.string().min(1),
  productId: z.string().min(1, "Choose a product."),
  qty: z.coerce
    .number()
    .positive("Enter a quantity greater than zero.")
    .max(1_000_000_000),
  salePrice: z.string().trim().max(20).optional().default(""),
  documentedCost: z.string().trim().min(1, "Enter the cost on the invoice.").max(20),
  declaredCost: z.string().trim().min(1, "Enter what you actually paid.").max(20),
  taxRate: z.coerce.number().min(0).max(100).default(0),
  supplierName: z.string().trim().max(120).optional().default(""),
  invoiceNumber: z.string().trim().max(60).optional().default(""),
  invoiceDate: z.string().trim().max(20).optional().default(""),
  evidence: z.string().trim().max(500).optional().default(""),
  documentationStatus: z
    .enum([
      "fully_documented",
      "partially_documented",
      "undocumented",
      "underbilled",
    ])
    .catch("partially_documented"),
  notes: z.string().trim().max(500).optional().default(""),
});

export const openingReviewSchema = z.object({
  businessId: z.string().min(1),
  openingId: z.string().min(1),
  action: z
    .enum([
      "supplier_confirm",
      "accountant_review",
      "approve",
      "reject",
      "tax_review",
      "correction",
    ])
    .catch("accountant_review"),
  taxEligibility: z
    .enum(["eligible", "ineligible", "needs_review"])
    .catch("needs_review"),
  correctedSupplierName: z.string().trim().max(120).optional().default(""),
  correctedInvoiceNumber: z.string().trim().max(60).optional().default(""),
  correctedEvidence: z.string().trim().max(500).optional().default(""),
  note: z.string().trim().max(300).optional().default(""),
});

export const missingBillSchema = z.object({
  businessId: z.string().min(1),
  productId: z.string().optional().default(""),
  productName: z.string().trim().min(2, "Describe the goods.").max(120),
  qty: z.coerce.number().positive("Enter a quantity.").max(1_000_000_000),
  estimatedCost: z.string().trim().min(1, "Enter an approximate cost.").max(20),
  periodFrom: z.string().trim().max(20).optional().default(""),
  periodTo: z.string().trim().max(20).optional().default(""),
  supplierName: z.string().trim().max(120).optional().default(""),
  supplierContact: z.string().trim().max(120).optional().default(""),
  khataReference: z.string().trim().max(200).optional().default(""),
  paymentEvidence: z.string().trim().max(300).optional().default(""),
  deliveryReceipt: z.string().trim().max(300).optional().default(""),
  otherEvidence: z.string().trim().max(500).optional().default(""),
  notes: z.string().trim().max(500).optional().default(""),
});

export const missingBillUpdateSchema = z.object({
  businessId: z.string().min(1),
  caseId: z.string().min(1),
  action: z
    .enum(["request_invoice", "supplier_response", "escalate", "resolve", "reopen"])
    .catch("request_invoice"),
  resolution: z
    .enum(["resolved", "partially_resolved", "unresolved"])
    .catch("unresolved"),
  receivedInvoiceNumber: z.string().trim().max(60).optional().default(""),
  receivedInvoiceDate: z.string().trim().max(20).optional().default(""),
  taxEligibility: z
    .enum(["eligible", "ineligible", "needs_review"])
    .catch("needs_review"),
  note: z.string().trim().max(300).optional().default(""),
});

export const openingBalanceSchema = z.object({
  businessId: z.string().min(1),
  notes: z.string().trim().max(500).optional().default(""),
  balanceToEquity: checkboxBoolean(),
  lineCategory: checkboxArray(),
  lineLabel: checkboxArray(),
  lineAmount: checkboxArray(),
  lineSide: checkboxArray(),
});

export const productSchema = z.object({
  businessId: z.string().min(1),
  name: z.string().trim().min(2, "Enter an item name.").max(90),
  sku: z.string().trim().max(40).optional().default(""),
  category: z.string().trim().max(60).optional().default(""),
  brand: z.string().trim().max(60).optional().default(""),
  barcode: z.string().trim().max(60).optional().default(""),
  unit: z.string().trim().max(12).optional().default("pcs"),
  kind: z
    .enum(["product", "service", "raw_material", "finished_good"])
    .catch("product"),
  servicePriceType: z
    .enum(["fixed", "variable", "hourly", "recurring"])
    .catch("fixed"),
  taxClassification: z.string().trim().max(60).optional().default(""),
  salePrice: z.string().trim().max(20).optional().default(""),
  purchasePrice: z.string().trim().max(20).optional().default(""),
  wholesalePrice: z.string().trim().max(20).optional().default(""),
  taxRate: z.coerce.number().min(0).max(100).default(0),
  reorderLevel: z.coerce.number().min(0).default(0),
  openingQty: z.coerce.number().min(0).default(0),
  imageUrl: z.string().trim().max(300).optional().default(""),
  parentId: z.string().trim().optional().default(""),
  variantLabel: z.string().trim().max(60).optional().default(""),
});

function checkboxArray() {
  return z.preprocess((value) => {
    if (value === undefined || value === null || value === "") return [];
    return Array.isArray(value) ? value : [value];
  }, z.array(z.string()));
}

function checkboxBoolean() {
  return z.preprocess(
    (value) => value === "on" || value === "true" || value === true,
    z.boolean(),
  );
}

/**
 * Validates FormData against a schema. Repeated fields become arrays. The
 * first issue is surfaced as a FieldError with a human-readable message.
 */
export function parseForm<Schema extends z.ZodType>(
  schema: Schema,
  formData: FormData,
): z.output<Schema> {
  const raw: Record<string, unknown> = {};
  for (const key of new Set(formData.keys())) {
    const values = formData.getAll(key);
    raw[key] = values.length > 1 ? values : values[0];
  }

  const result = schema.safeParse(raw);
  if (!result.success) {
    const issue = result.error.issues[0];
    throw new FieldError(issue?.message ?? "Check the form and try again.");
  }
  return result.data;
}
