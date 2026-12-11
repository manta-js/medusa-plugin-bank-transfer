import { test, mock } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fixture } from "./fixtures";
import {
  prepareBankSubmission,
  completeBankSubmission,
} from "../src/lib/bank-transfer";
import { recordBankReceipt } from "../src/lib/receipts";
const nativeRequire = createRequire(__filename);
const flows = dirname(nativeRequire.resolve("@medusajs/core-flows"));
// Replace only native workflow boundaries; the public receipt orchestration,
// durable rows, key checks, funds projection and recovery decisions run intact.
const create = nativeRequire(
  join(flows, "order/workflows/create-order-payment-collection.js"),
);
const mark = nativeRequire(
  join(flows, "order/workflows/mark-payment-collection-as-paid.js"),
);
const capture = nativeRequire(
  join(flows, "payment/workflows/capture-payment.js"),
);
async function setup(crash = false) {
  const f = fixture();
  await prepareBankSubmission(f.scope, {
    order_id: "order",
    customer_id: "alice",
    providers: ["pp_bank-transfer_bank"],
  });
  await completeBankSubmission(f.scope, "order");
  let creates = 0,
    captures = 0,
    fail = crash;
  const collections: any[] = [];
  const nativeResolve = f.scope.resolve;
  f.scope.resolve = (name: string) =>
    name === "query"
      ? {
          graph: async (q: any) => ({
            data:
              q.entity === "payment_collection"
                ? collections.filter((c) => c.id === q.filters.id)
                : q.entity === "order_cart"
                  ? []
                  : q.entity === "order"
                    ? [f.order]
                    : [f.cart],
          }),
        }
      : nativeResolve(name);
  mock.method(create, "createOrderPaymentCollectionWorkflow", () => ({
    run: async ({ input }: any) => {
      const row = {
        id: `paycol_${++creates}`,
        amount: input.amount,
        status: "not_paid",
        payments: [],
      };
      collections.push(row);
      f.order.payment_collections.push(row);
      return { result: [row] };
    },
  }));
  mock.method(mark, "markPaymentCollectionAsPaid", () => ({
    run: async ({ input }: any) => {
      const c = collections.find((c) => c.id === input.payment_collection_id);
      c.status = "authorized";
      c.payments = [{ id: `pay_${c.id}`, captures: [], refunds: [] }];
      if (fail) {
        fail = false;
        throw new Error("Synthetic process failure after authorization");
      }
      c.payments[0].captures.push({
        id: `capture_${++captures}`,
        amount: c.amount,
      });
      c.status = "completed";
      return { result: c.payments[0] };
    },
  }));
  mock.method(capture, "capturePaymentWorkflow", () => ({
    run: async ({ input }: any) => {
      const c = collections.find((c) =>
        c.payments.some((p: any) => p.id === input.payment_id),
      );
      c.payments[0].captures.push({
        id: `capture_${++captures}`,
        amount: input.amount,
      });
      c.status = "completed";
      return { result: c.payments[0] };
    },
  }));
  return { ...f, counts: () => ({ creates, captures }) };
}
const request = {
  order_id: "order",
  actor_id: "merchant",
  amount: "100",
  reference: "statement-1",
  idempotency_key: "receipt-1",
};

test("merchant receipt recovers authorization crash and identical replay creates one native capture", async () => {
  const f = await setup(true);
  try {
    await assert.rejects(
      recordBankReceipt(f.scope, request),
      /Synthetic process failure/,
    );
    assert.equal(f.tables.receipts[0].status, "pending");
    const result = await recordBankReceipt(f.scope, request);
    assert.equal(result.receipt.status, "recorded");
    assert.equal(result.bank_transfer?.totals.paid, 100);
    const replay = await recordBankReceipt(f.scope, request);
    assert.equal(replay.receipt.id, result.receipt.id);
    assert.deepEqual(f.counts(), { creates: 1, captures: 1 });
    await assert.rejects(
      recordBankReceipt(f.scope, { ...request, amount: "99" }),
      /reused/,
    );
    assert.deepEqual(f.counts(), { creates: 1, captures: 1 });
  } finally {
    mock.restoreAll();
  }
});

test("partial receipts use native remaining funds and reject overpayment before creating a collection", async () => {
  const f = await setup();
  try {
    const first = await recordBankReceipt(f.scope, {
      ...request,
      amount: "40",
    });
    assert.equal(first.bank_transfer?.totals.remaining, 60);
    await assert.rejects(
      recordBankReceipt(f.scope, {
        ...request,
        amount: "61",
        idempotency_key: "receipt-2",
      }),
      /exceeds/,
    );
    assert.deepEqual(f.counts(), { creates: 1, captures: 1 });
    const last = await recordBankReceipt(f.scope, {
      ...request,
      amount: "60",
      idempotency_key: "receipt-2",
    });
    assert.equal(last.bank_transfer?.totals.remaining, 0);
    await recordBankReceipt(f.scope, { ...request, amount: "40" });
    assert.deepEqual(f.counts(), { creates: 2, captures: 2 });
  } finally {
    mock.restoreAll();
  }
});
