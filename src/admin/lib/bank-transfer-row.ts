import type { Row } from "./api";
/** Proof approval is deliberately independent from native receipt of funds. */
export function bankTransferRow(row: Row) {
  const address = row.order?.billing_address || row.order?.shipping_address || {};
  const customer = address.company || [address.first_name, address.last_name].filter(Boolean).join(" ") || row.order?.email || "—";
  const proof = !row.proof ? "Not submitted" : row.status === "approved" ? "Approved" : row.status === "rejected" ? "Rejected" : "Pending review";
  const financial = row.bank_totals ?? row.totals;
  const paid = financial?.paid, remaining = financial?.remaining;
  const captured = financial?.captured, refunded = financial?.refunded;
  const funds = typeof paid !== "number" || typeof remaining !== "number" ? "Unavailable"
    : typeof refunded === "number" && refunded > 0
      ? typeof captured === "number" && captured > 0 && refunded >= captured ? "Refunded" : "Partially refunded"
      : remaining === 0 && captured === 0 ? "No funds due"
        : remaining === 0 ? "Received" : paid > 0 ? "Partially received" : "Awaiting funds";
  const orderStatus = row.order?.status === "canceled" ? "Canceled" : null;
  return { customer, proof, funds, orderStatus };
}
