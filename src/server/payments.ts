import "server-only";

import type { PaymentDoc, UserRole } from "@/lib/types";
import { postPayment, type AllocationInput } from "@/server/payment-ledger";

export interface RecordPaymentInput {
  businessId: string;
  userId: string;
  userRole: UserRole;
  partyId: string | null;
  direction: "in" | "out";
  amount: number;
  method: "cash" | "bank" | "qr" | "wallet" | "fonepay";
  referenceType?: PaymentDoc["referenceType"];
  referenceId?: string | null;
  note?: string;
  date?: Date;
}

/**
 * Records money received from a customer or paid to a supplier through the
 * shared payment ledger. One numbered payment, one balanced journal, one set
 * of allocations, and the party balance move together.
 */
export async function recordPayment(input: RecordPaymentInput): Promise<PaymentDoc> {
  const allocations: AllocationInput[] =
    input.referenceType === "sale" && input.referenceId
      ? [
          {
            targetType: "sale",
            targetId: input.referenceId,
            amount: input.amount,
          },
        ]
      : [];

  const { payment } = await postPayment({
    businessId: input.businessId,
    userId: input.userId,
    userRole: input.userRole,
    partyId: input.partyId,
    direction: input.direction,
    method: input.method,
    amount: input.amount,
    allocations,
    kind: input.direction === "in" ? "receipt" : "payment",
    referenceType: input.referenceType,
    referenceId: input.referenceId,
    note: input.note,
    date: input.date,
  });

  return payment;
}
