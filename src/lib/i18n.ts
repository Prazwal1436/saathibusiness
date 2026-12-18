export type Locale = "en" | "np";

export const LOCALE_COOKIE = "saathi_locale";

export function isLocale(value: string | undefined): value is Locale {
  return value === "en" || value === "np";
}

/**
 * Nepali labels for the shared navigation and shell. Anything not in the
 * dictionary falls back to English, so new pages are never blank.
 */
const NEPALI: Record<string, string> = {
  Overview: "अवलोकन",
  "Sales & invoices": "बिक्री र बिल",
  "Bikri Bivaran": "बिक्री विवरण",
  Purchases: "खरिद",
  "Missing bills": "बिल नभएको माल",
  "Kharid Bivaran": "खरिद विवरण",
  Inventory: "मौज्दात",
  "Opening stock": "सुरु मौज्दात",
  Khata: "खाता",
  Network: "नेटवर्क",
  Payments: "भुक्तानी",
  Expenses: "खर्च",
  "Staff & payroll": "कर्मचारी र तलब",
  Accounts: "खाताहरू",
  Orders: "अर्डर",
  Production: "उत्पादन",
  Repairs: "मर्मत",
  Services: "सेवा",
  Projects: "परियोजना",
  Rentals: "भाडा",
  Reports: "प्रतिवेदन",
  Analytics: "विश्लेषण",
  Notifications: "सूचना",
  Books: "लेखा",
  "Tax rules": "कर नियम",
  Compliance: "अनुपालन",
  "Accountant portal": "लेखापाल पोर्टल",
  "Assets & loans": "सम्पत्ति र ऋण",
  "Opening balances": "सुरु हिसाब",
  Branches: "शाखा",
  Team: "टिम",
  Website: "वेबसाइट",
  Documents: "कागजात",
  Subscription: "सदस्यता",
  Settings: "सेटिङ",
  Setup: "सेटअप",
  "All businesses": "सबै व्यवसाय",
  Manage: "व्यवस्थापन",
  Workspace: "कार्यक्षेत्र",
  "Sign out": "साइन आउट",
  Owner: "मालिक",
  Admin: "प्रशासक",
  Staff: "कर्मचारी",
  Accountant: "लेखापाल",
};

export function translate(locale: Locale, english: string): string {
  if (locale !== "np") return english;
  return NEPALI[english] ?? english;
}

export function roleLabel(locale: Locale, role: string): string {
  const english =
    role === "owner"
      ? "Owner"
      : role === "admin"
        ? "Admin"
        : role === "accountant"
          ? "Accountant"
          : "Staff";
  return translate(locale, english);
}
