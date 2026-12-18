import "server-only";

import { createHmac, timingSafeEqual } from "node:crypto";
import { readEnv } from "@/lib/env";

export interface FonepayConfig {
  merchantCode: string;
  secret: string;
  baseUrl: string;
  callbackUrl: string;
}

/**
 * Fonepay credentials are issued by the provider after merchant approval.
 * Without them the app stays honest: payment requests are still recorded with
 * a reference, but no callback is trusted and settlement needs manual review.
 */
export function getFonepayConfig(): FonepayConfig | null {
  const merchantCode = readEnv("FONEPAY_MERCHANT_CODE");
  const secret = readEnv("FONEPAY_SECRET");
  if (!merchantCode || !secret) return null;
  return {
    merchantCode,
    secret,
    baseUrl: readEnv("FONEPAY_BASE_URL") ?? "https://fonepay.com",
    callbackUrl: readEnv("FONEPAY_CALLBACK_URL") ?? "",
  };
}

export function isFonepayConfigured(): boolean {
  return getFonepayConfig() !== null;
}

/**
 * Canonical callback string. This is a documented placeholder scheme:
 * replace it with Fonepay's official request/response specification once
 * credentials and the integration guide are issued.
 */
export function fonepayPayload(
  reference: string,
  amount: number,
  transactionId: string,
  status: string,
): string {
  return [reference, amount, transactionId, status].join("|");
}

export function verifyFonepaySignature(
  payload: string,
  signature: string,
): boolean {
  const config = getFonepayConfig();
  if (!config || !signature) return false;

  const expected = createHmac("sha256", config.secret)
    .update(payload)
    .digest("hex");
  const expectedBuffer = Buffer.from(expected, "hex");
  const givenBuffer = Buffer.from(signature, "hex");
  return (
    expectedBuffer.length === givenBuffer.length &&
    timingSafeEqual(expectedBuffer, givenBuffer)
  );
}

/** The string encoded in the dynamic QR. Amount is in paisa. */
export function buildQrPayload(input: {
  reference: string;
  amount: number;
  expiresAt: Date;
}): string {
  const config = getFonepayConfig();
  const amount = (input.amount / 100).toFixed(2);

  if (!config) {
    return `saathi://pay?reference=${encodeURIComponent(input.reference)}&amount=${amount}&expires=${encodeURIComponent(input.expiresAt.toISOString())}`;
  }

  const query = new URLSearchParams({
    merchant: config.merchantCode,
    amount,
    reference: input.reference,
    expires: input.expiresAt.toISOString(),
    ...(config.callbackUrl ? { callback: config.callbackUrl } : {}),
  });
  return `${config.baseUrl}/qr?${query.toString()}`;
}
