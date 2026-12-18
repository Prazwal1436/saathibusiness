"use client";

import { useMemo, useState, type KeyboardEvent } from "react";
import { formatPaisa } from "@/lib/money";

export interface ProductOption {
  id: string;
  name: string;
  sku: string;
  barcode?: string;
  salePrice: number;
  purchasePrice: number;
  taxRate: number;
  stockQty: number;
  unit: string;
}

interface Row {
  key: number;
  productId: string;
  name: string;
  qty: string;
  price: string;
  taxRate: string;
  discount: string;
}

let rowCounter = 0;

function newRow(): Row {
  rowCounter += 1;
  return {
    key: rowCounter,
    productId: "",
    name: "",
    qty: "1",
    price: "",
    taxRate: "0",
    discount: "0",
  };
}

const cellInput =
  "h-9 w-full rounded-lg border border-line bg-white px-2.5 text-[11.5px] font-semibold text-ink-950 placeholder:text-ink-300 focus:border-brand-400 focus:outline-none";

export function LineEditor({
  products,
  mode,
}: {
  products: ProductOption[];
  mode: "sale" | "purchase";
}) {
  const [rows, setRows] = useState<Row[]>([newRow()]);
  const [scan, setScan] = useState("");

  function update(key: number, patch: Partial<Row>): void {
    setRows((current) =>
      current.map((row) => (row.key === key ? { ...row, ...patch } : row)),
    );
  }

  /** Barcode scanners type the code and press Enter. */
  function handleScan(event: KeyboardEvent<HTMLInputElement>): void {
    if (event.key !== "Enter") return;
    event.preventDefault();
    const code = scan.trim().toLowerCase();
    if (!code) return;

    const product = products.find(
      (entry) =>
        entry.id === code ||
        entry.sku.toLowerCase() === code ||
        (entry.barcode ?? "").toLowerCase() === code,
    );
    if (!product) {
      setScan("");
      return;
    }

    setRows((current) => {
      const existing = current.find((row) => row.productId === product.id);
      if (existing) {
        return current.map((row) =>
          row.key === existing.key
            ? { ...row, qty: String((Number(row.qty) || 0) + 1) }
            : row,
        );
      }
      const filled: Row = {
        ...newRow(),
        productId: product.id,
        name: product.name,
        price: String(
          (mode === "sale" ? product.salePrice : product.purchasePrice) / 100,
        ),
        taxRate: String(product.taxRate),
      };
      const emptyIndex = current.findIndex((row) => !row.productId);
      if (emptyIndex >= 0) {
        const copy = [...current];
        copy[emptyIndex] = { ...filled, key: copy[emptyIndex].key };
        return copy;
      }
      return [...current, filled];
    });
    setScan("");
  }

  function pickProduct(key: number, productId: string): void {
    const product = products.find((entry) => entry.id === productId);
    if (!product) {
      update(key, { productId: "", name: "" });
      return;
    }
    update(key, {
      productId,
      name: product.name,
      price: String((mode === "sale" ? product.salePrice : product.purchasePrice) / 100),
      taxRate: String(product.taxRate),
    });
  }

  const totals = useMemo(() => {
    let subtotal = 0;
    let tax = 0;
    for (const row of rows) {
      const qty = Number(row.qty) || 0;
      const price = Math.round((Number(row.price) || 0) * 100);
      const discount = Math.round((Number(row.discount) || 0) * 100);
      const amount = Math.max(0, qty * price - discount);
      subtotal += amount;
      tax += Math.round((amount * (Number(row.taxRate) || 0)) / 100);
    }
    return { subtotal, tax, total: subtotal + tax };
  }, [rows]);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <input
          value={scan}
          onChange={(event) => setScan(event.target.value)}
          onKeyDown={handleScan}
          placeholder="Scan barcode or type SKU, then Enter"
          aria-label="Scan barcode"
          className={`${cellInput} max-w-sm`}
        />
        <span className="text-[9px] font-semibold text-ink-400">
          A scanned item is added to the bill automatically.
        </span>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[640px] border-separate border-spacing-y-1.5 text-left">
          <thead>
            <tr className="text-[8.5px] font-extrabold uppercase tracking-[0.1em] text-ink-400">
              <th className="px-1 pb-1">Item</th>
              <th className="w-16 px-1 pb-1">Qty</th>
              <th className="w-24 px-1 pb-1">Rate</th>
              <th className="w-16 px-1 pb-1">Tax %</th>
              <th className="w-24 px-1 pb-1">Discount</th>
              <th className="w-24 px-1 pb-1 text-right">Total</th>
              <th className="w-8" />
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => {
              const product = products.find((entry) => entry.id === row.productId);
              const qty = Number(row.qty) || 0;
              const price = Math.round((Number(row.price) || 0) * 100);
              const discount = Math.round((Number(row.discount) || 0) * 100);
              const amount = Math.max(0, qty * price - discount);
              const lineTax = Math.round((amount * (Number(row.taxRate) || 0)) / 100);
              const lowStock =
                mode === "sale" && product !== undefined && qty > product.stockQty;

              return (
                <tr key={row.key} className="align-top">
                  <td className="px-1">
                    <select
                      name="lineProductId"
                      value={row.productId}
                      onChange={(event) => pickProduct(row.key, event.target.value)}
                      className={cellInput}
                    >
                      <option value="">Select item…</option>
                      {products.map((entry) => (
                        <option key={entry.id} value={entry.id}>
                          {entry.name} · {entry.sku}
                        </option>
                      ))}
                    </select>
                    <input type="hidden" name="lineName" value={row.name} />
                    {product && (
                      <p className={`mt-1 px-1 text-[9px] font-semibold ${lowStock ? "text-red-500" : "text-ink-400"}`}>
                        Stock: {product.stockQty} {product.unit}
                        {lowStock ? " · not enough" : ""}
                      </p>
                    )}
                  </td>
                  <td className="px-1">
                    <input
                      name="lineQty"
                      type="number"
                      min="0.001"
                      step="0.001"
                      value={row.qty}
                      onChange={(event) => update(row.key, { qty: event.target.value })}
                      className={cellInput}
                    />
                  </td>
                  <td className="px-1">
                    <input
                      name="linePrice"
                      type="number"
                      min="0"
                      step="0.01"
                      value={row.price}
                      onChange={(event) => update(row.key, { price: event.target.value })}
                      placeholder="0.00"
                      className={cellInput}
                    />
                  </td>
                  <td className="px-1">
                    <input
                      name="lineTaxRate"
                      type="number"
                      min="0"
                      max="100"
                      step="0.01"
                      value={row.taxRate}
                      onChange={(event) => update(row.key, { taxRate: event.target.value })}
                      className={cellInput}
                    />
                  </td>
                  <td className="px-1">
                    <input
                      name="lineDiscount"
                      type="number"
                      min="0"
                      step="0.01"
                      value={row.discount}
                      onChange={(event) => update(row.key, { discount: event.target.value })}
                      className={cellInput}
                    />
                  </td>
                  <td className="px-1 pt-1.5 text-right text-[11.5px] font-extrabold text-ink-900 tabular">
                    {formatPaisa(amount + lineTax)}
                  </td>
                  <td className="px-1 pt-1">
                    <button
                      type="button"
                      aria-label="Remove line"
                      onClick={() =>
                        setRows((current) =>
                          current.length === 1
                            ? [newRow()]
                            : current.filter((entry) => entry.key !== row.key),
                        )
                      }
                      className="flex h-9 w-7 items-center justify-center rounded-lg text-ink-300 hover:bg-red-50 hover:text-red-500"
                    >
                      ×
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={() => setRows((current) => [...current, newRow()])}
          className="rounded-lg border border-line bg-white px-3 py-1.5 text-[10.5px] font-bold text-ink-600 hover:border-brand-200 hover:text-brand-700"
        >
          + Add line
        </button>
        <dl className="flex flex-wrap gap-4 text-[11px] font-bold text-ink-500">
          <div>
            <dt className="inline text-ink-400">Subtotal </dt>
            <dd className="inline text-ink-800">{formatPaisa(totals.subtotal)}</dd>
          </div>
          <div>
            <dt className="inline text-ink-400">Tax </dt>
            <dd className="inline text-ink-800">{formatPaisa(totals.tax)}</dd>
          </div>
          <div>
            <dt className="inline text-ink-400">Total </dt>
            <dd className="inline text-[13px] font-extrabold text-ink-950">{formatPaisa(totals.total)}</dd>
          </div>
        </dl>
      </div>
    </div>
  );
}
