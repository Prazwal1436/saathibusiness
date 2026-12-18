import type { BusinessDoc, ModuleKey, OperatingModel } from "./types";

/**
 * One shared catalogue of modules. Industries are combinations of modules,
 * not separate products, so every area reuses the same customers, suppliers,
 * accounting engine and payment records.
 */
export const MODULES: { key: ModuleKey; label: string; hint: string }[] = [
  { key: "pos", label: "POS & billing", hint: "Invoices, receipts and counter sales" },
  { key: "purchases", label: "Purchases", hint: "Supplier bills, stock-in and payables" },
  { key: "inventory", label: "Inventory", hint: "Products, stock and adjustments" },
  { key: "khata", label: "Khata & payments", hint: "Customer credit, receivables and payments" },
  { key: "orders", label: "Orders & quotes", hint: "Quotations, advances, delivery tracking" },
  { key: "services", label: "Recurring services", hint: "Contracts billed weekly to yearly" },
  { key: "repairs", label: "Repairs", hint: "Job cards, spare parts and warranties" },
  { key: "manufacturing", label: "Production", hint: "Bills of materials, work orders and output" },
  { key: "rentals", label: "Rentals", hint: "Items out, deposits and return dates" },
  { key: "projects", label: "Projects", hint: "Jobs with phases, time and costs" },
  { key: "ecommerce", label: "Online commerce", hint: "Web orders and shipping fulfilment" },
  { key: "reports", label: "Reports & books", hint: "Registers, VAT worksheet and ledgers" },
];

export const MODULE_KEYS: ModuleKey[] = MODULES.map((module) => module.key);

export const OPERATING_MODELS: {
  key: OperatingModel;
  label: string;
  hint: string;
  modules: ModuleKey[];
}[] = [
  {
    key: "retail",
    label: "Retail shop",
    hint: "Counter sales, stock and khata",
    modules: ["pos", "purchases", "inventory", "khata", "reports"],
  },
  {
    key: "wholesale",
    label: "Wholesale / distribution",
    hint: "Bulk sales, orders and supplier credit",
    modules: ["pos", "purchases", "inventory", "khata", "orders", "reports"],
  },
  {
    key: "manufacturing",
    label: "Manufacturing",
    hint: "Raw materials in, finished goods out",
    modules: ["pos", "purchases", "inventory", "manufacturing", "orders", "reports"],
  },
  {
    key: "made_to_order",
    label: "Made-to-order / custom",
    hint: "Quotes, advances and production per order",
    modules: ["pos", "inventory", "orders", "manufacturing", "reports"],
  },
  {
    key: "repairs",
    label: "Repairs",
    hint: "Job intake, parts and pickup",
    modules: ["pos", "inventory", "orders", "repairs", "reports"],
  },
  {
    key: "recurring_services",
    label: "Recurring services",
    hint: "Tuition, maintenance or subscriptions",
    modules: ["pos", "services", "khata", "reports"],
  },
  {
    key: "professional_services",
    label: "Professional services",
    hint: "Clients, projects and billed time",
    modules: ["pos", "services", "projects", "reports"],
  },
  {
    key: "project_based",
    label: "Project-based work",
    hint: "Contracts, costs and staged billing",
    modules: ["pos", "purchases", "orders", "projects", "reports"],
  },
  {
    key: "rentals",
    label: "Rentals",
    hint: "Items out with deposits and returns",
    modules: ["pos", "rentals", "inventory", "khata", "reports"],
  },
  {
    key: "online_commerce",
    label: "Online commerce",
    hint: "Web orders with stock and shipping",
    modules: ["pos", "purchases", "inventory", "orders", "ecommerce", "reports"],
  },
];

const MODEL_BY_KEY = new Map(OPERATING_MODELS.map((model) => [model.key, model]));
const MODULE_BY_KEY = new Map(MODULES.map((module) => [module.key, module]));

export function isModuleKey(value: string): value is ModuleKey {
  return MODULE_BY_KEY.has(value as ModuleKey);
}

export function isOperatingModel(value: string): value is OperatingModel {
  return MODEL_BY_KEY.has(value as OperatingModel);
}

export function modelLabel(key: OperatingModel | undefined): string {
  return (key && MODEL_BY_KEY.get(key)?.label) || "General business";
}

export function moduleLabel(key: ModuleKey): string {
  return MODULE_BY_KEY.get(key)?.label ?? key;
}

export function recommendedModules(model: OperatingModel): ModuleKey[] {
  return MODEL_BY_KEY.get(model)?.modules ?? ["pos", "purchases", "inventory", "reports"];
}

/**
 * Missing `modules` means everything is enabled (older workspaces). Once a
 * business goes through setup the list is explicit and drives navigation.
 */
export function hasModule(
  business: Pick<BusinessDoc, "modules">,
  key: ModuleKey,
): boolean {
  return !business.modules || business.modules.includes(key);
}

export function needsSetup(
  business: Pick<BusinessDoc, "onboarding">,
): boolean {
  return !business.onboarding?.completedAt;
}

/** Months labelled for the fiscal-year picker (Nepali fiscal year starts Shrawan). */
export const MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];
