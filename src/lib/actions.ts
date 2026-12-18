export interface ActionState {
  ok?: boolean;
  error?: string;
  message?: string;
}

export function field(
  formData: FormData,
  name: string,
  options: { min?: number; max?: number } = {},
): string {
  const value = String(formData.get(name) ?? "").trim();
  if (options.min && value.length < options.min) {
    throw new FieldError(`${name} must be at least ${options.min} characters.`);
  }
  if (options.max && value.length > options.max) {
    throw new FieldError(`${name} must be at most ${options.max} characters.`);
  }
  return value;
}

export function optionalField(formData: FormData, name: string): string {
  return String(formData.get(name) ?? "").trim();
}

export function isEmail(value: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

export class FieldError extends Error {}

export function numberField(
  formData: FormData,
  name: string,
  label: string,
  options: { min?: number; max?: number; fallback?: number } = {},
): number {
  const raw = String(formData.get(name) ?? "").trim();
  if (!raw) {
    if (options.fallback !== undefined) return options.fallback;
    throw new FieldError(`${label} is required.`);
  }
  const value = Number(raw);
  if (!Number.isFinite(value)) throw new FieldError(`${label} must be a number.`);
  if (options.min !== undefined && value < options.min) {
    throw new FieldError(`${label} cannot be less than ${options.min}.`);
  }
  if (options.max !== undefined && value > options.max) {
    throw new FieldError(`${label} cannot be more than ${options.max}.`);
  }
  return value;
}

export function isRedirectError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "digest" in error &&
    typeof (error as { digest?: unknown }).digest === "string" &&
    (error as { digest: string }).digest.startsWith("NEXT_REDIRECT")
  );
}

export function errorMessage(error: unknown): string {
  if (error instanceof FieldError) return error.message;
  if (error instanceof Error) return error.message;
  return "Something went wrong. Please try again.";
}

/**
 * True for Next.js control-flow errors (redirect / notFound). These must be
 * re-thrown from a try/catch instead of being turned into a form error.
 */
export function isNextControlFlow(error: unknown): boolean {
  if (typeof error !== "object" || error === null || !("digest" in error)) {
    return false;
  }
  const digest = (error as { digest?: unknown }).digest;
  return (
    typeof digest === "string" &&
    (digest.startsWith("NEXT_REDIRECT") || digest.startsWith("NEXT_NOT_FOUND"))
  );
}
