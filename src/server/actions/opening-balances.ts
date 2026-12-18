"use server";

import { revalidatePath } from "next/cache";
import {
  errorMessage,
  isNextControlFlow,
  type ActionState,
} from "@/lib/actions";
import { formatPaisa, toPaisa } from "@/lib/money";
import { openingBalanceSchema, parseForm } from "@/lib/validation";
import { canOverride, requireBusinessAccess } from "@/server/auth";
import {
  isOpeningBalanceCategory,
  postOpeningBalances,
  type OpeningBalanceInputLine,
} from "@/server/opening-balances";

export async function postOpeningBalancesAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  try {
    const input = parseForm(openingBalanceSchema, formData);
    const { user, membership } = await requireBusinessAccess(input.businessId);
    if (!canOverride(membership)) {
      return {
        error:
          "Only a member with confidential financial access can post opening balances.",
      };
    }

    const lines: OpeningBalanceInputLine[] = [];
    for (let index = 0; index < input.lineCategory.length; index += 1) {
      const category = input.lineCategory[index] ?? "";
      if (!isOpeningBalanceCategory(category)) continue;
      const amount = toPaisa(input.lineAmount[index] ?? "");
      if (amount <= 0) continue;
      lines.push({
        category,
        label: input.lineLabel[index] ?? "",
        amount,
        side: input.lineSide[index] === "credit" ? "credit" : "debit",
        note: "",
      });
    }

    const doc = await postOpeningBalances({
      businessId: input.businessId,
      userId: user._id,
      userRole: user.role,
      lines,
      notes: input.notes,
      balanceToEquity: input.balanceToEquity,
    });

    revalidatePath(`/business/${input.businessId}`);
    revalidatePath(`/business/${input.businessId}/opening-balances`);
    revalidatePath(`/business/${input.businessId}/reports`);

    return {
      ok: true,
      message: `${doc.reference} posted. Opening trial balance: debits ${formatPaisa(
        doc.totalDebit,
      )} = credits ${formatPaisa(doc.totalCredit)}.`,
    };
  } catch (error) {
    if (isNextControlFlow(error)) throw error;
    return { error: errorMessage(error) };
  }
}
