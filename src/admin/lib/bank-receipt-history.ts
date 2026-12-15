import type { Row } from "./api";
/** Native capture facts are included even when no custom receipt exists. */
export function bankReceiptHistory(state: Row): Row[] {
  const receipts: Row[] = state.receipts ?? [];
  const rows: Row[] = receipts.map(item => ({ ...item, id: `receipt:${item.id}`, source: "Recorded receipt" }));
  const linked = new Set(receipts.map(item => item.capture_id).filter(Boolean));
  for (const collection of state.payment_collections ?? []) for (const payment of collection.payments ?? []) {
    if (!payment.provider_id?.startsWith("pp_bank-transfer_")) continue;
    for (const capture of payment.captures ?? []) {
      if (linked.has(capture.id)) continue;
      const legacy = receipts.filter(item => !item.capture_id && item.payment_id === payment.id);
      if (legacy.length === 1 && payment.captures.length === 1 && Number(legacy[0].amount) === Number(capture.amount)) continue;
      rows.push({ id: `capture:${capture.id}`, capture_id: capture.id, payment_id: payment.id, payment_collection_id: collection.id, amount: capture.amount, currency_code: collection.currency_code || state.totals?.currency_code, reference: null, status: "captured", created_at: capture.created_at, source: "Native capture" });
    }
  }
  return rows.sort((a, b) => String(b.created_at ?? "").localeCompare(String(a.created_at ?? "")));
}
/** Display/input bound only; the native server revalidates exact financial amounts. */
export function collectionReceiptLimit(orderRemaining: unknown, collection: Row | undefined, currency: string): string {
  const digits = new Intl.NumberFormat("en", { style: "currency", currency }).resolvedOptions().maximumFractionDigits;
  const order = Math.max(0, Number(orderRemaining) || 0);
  const capacity = collection ? Math.max(0, Number(collection.remaining_amount ?? (Number(collection.amount) - Number(collection.captured_amount ?? 0)))) : order;
  return Math.min(order, Number.isFinite(capacity) ? capacity : 0).toFixed(digits);
}
