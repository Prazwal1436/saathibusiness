import { NextResponse } from "next/server";
import { toPaisa } from "@/lib/money";
import { handleFonepayCallback } from "@/server/payment-intents";
import { limitMessage, requestKey } from "@/server/rate-limit";

/**
 * Fonepay callback. Field names and the signature scheme are adapters around
 * the official Fonepay specification, which is only available after merchant
 * approval. Nothing here trusts an unsigned request.
 */
export async function POST(request: Request): Promise<NextResponse> {
  const limited = await limitMessage([
    { key: await requestKey("fonepay-callback"), limit: 120, windowSeconds: 60 },
  ]);
  if (limited) {
    return NextResponse.json({ ok: false, error: limited }, { status: 429 });
  }

  let payload: Record<string, unknown>;
  const contentType = request.headers.get("content-type") ?? "";

  try {
    if (contentType.includes("application/json")) {
      payload = (await request.json()) as Record<string, unknown>;
    } else {
      const form = await request.formData();
      payload = Object.fromEntries(form.entries());
    }
  } catch {
    return NextResponse.json({ ok: false, error: "Invalid payload." }, { status: 400 });
  }

  const reference = String(payload.reference ?? payload.PRD ?? "").trim();
  const transactionId = String(
    payload.transactionId ?? payload.PID ?? "",
  ).trim();
  const status = String(payload.status ?? payload.PS ?? "").toLowerCase();
  const signature = String(payload.signature ?? payload.SIGNATURE ?? "");

  if (!reference || !transactionId || !status || !signature) {
    return NextResponse.json(
      { ok: false, error: "Missing reference, transaction, status or signature." },
      { status: 400 },
    );
  }

  let amount: number;
  try {
    amount = toPaisa(String(payload.amount ?? payload.AMT ?? ""));
  } catch {
    return NextResponse.json({ ok: false, error: "Invalid amount." }, { status: 400 });
  }
  if (amount <= 0) {
    return NextResponse.json({ ok: false, error: "Invalid amount." }, { status: 400 });
  }

  const result = await handleFonepayCallback({
    reference,
    amount,
    transactionId,
    status,
    signature,
  });

  if (result.outcome === "rejected") {
    return NextResponse.json(
      { ok: false, outcome: result.outcome, message: result.message },
      { status: 400 },
    );
  }

  return NextResponse.json({
    ok: true,
    outcome: result.outcome,
    message: result.message,
  });
}
