"use client";

import { useState } from "react";
import type { PaymentMethod } from "@/lib/types";

const METHODS: { value: PaymentMethod; label: string }[] = [
  { value: "cash", label: "Cash" },
  { value: "bank", label: "Bank transfer" },
  { value: "qr", label: "QR" },
  { value: "wallet", label: "Wallet" },
  { value: "fonepay", label: "Fonepay" },
  { value: "credit", label: "Credit (Khata)" },
];

interface Row {
  key: number;
  method: PaymentMethod;
  amount: string;
}

let rowCounter = 0;
function newRow(): Row {
  rowCounter += 1;
  return { key: rowCounter, method: "cash", amount: "" };
}

const cellInput =
  "h-8 w-full rounded-lg border border-line bg-white px-2 text-[10.5px] font-semibold text-ink-950 placeholder:text-ink-300 focus:border-brand-400 focus:outline-none";

/**
 * Mixed tender rows. Every row submits splitMethod + splitAmount; empty
 * amounts are ignored on the server. Leaving all rows empty falls back to the
 * single payment method field.
 */
export function PaymentSplitEditor() {
  const [rows, setRows] = useState<Row[]>([newRow()]);

  function update(key: number, patch: Partial<Row>): void {
    setRows((current) =>
      current.map((row) => (row.key === key ? { ...row, ...patch } : row)),
    );
  }

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <span className="text-[10px] font-bold text-ink-600">
          Payment split{" "}
          <span className="font-medium text-ink-400">
            (optional, for mixed payments)
          </span>
        </span>
        <button
          type="button"
          onClick={() => setRows((current) => [...current, newRow()])}
          className="rounded-lg border border-line bg-white px-2 py-1 text-[9.5px] font-bold text-ink-600 hover:border-brand-200 hover:text-brand-700"
        >
          + Add tender
        </button>
      </div>

      {rows.map((row) => (
        <div key={row.key} className="flex items-center gap-1.5">
          <select
            name="splitMethod"
            value={row.method}
            onChange={(event) =>
              update(row.key, { method: event.target.value as PaymentMethod })
            }
            aria-label="Tender method"
            className={cellInput}
          >
            {METHODS.map((method) => (
              <option key={method.value} value={method.value}>
                {method.label}
              </option>
            ))}
          </select>
          <input
            name="splitAmount"
            type="number"
            min="0"
            step="0.01"
            value={row.amount}
            onChange={(event) => update(row.key, { amount: event.target.value })}
            placeholder="0.00"
            aria-label="Tender amount"
            className={cellInput}
          />
          <button
            type="button"
            aria-label="Remove tender"
            onClick={() =>
              setRows((current) =>
                current.length === 1
                  ? [newRow()]
                  : current.filter((entry) => entry.key !== row.key),
              )
            }
            className="flex h-8 w-7 shrink-0 items-center justify-center rounded-lg text-ink-300 hover:bg-red-50 hover:text-red-500"
          >
            ×
          </button>
        </div>
      ))}

      <p className="text-[9px] leading-relaxed text-ink-400">
        Leave every amount blank to use the single payment method below. A
        credit row marks the part kept on Khata; the server still computes the
        exact unpaid balance.
      </p>
    </div>
  );
}
