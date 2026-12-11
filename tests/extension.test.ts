import { test } from "node:test";
import assert from "node:assert/strict";
import { fixture, pdf } from "./fixtures";
import { bankTransferExtension as extension } from "../src/lib/extension";
import {
  uploadBankProof,
  getBankTransferState,
} from "../src/lib/bank-transfer";
const input = {
  cart_id: "cart",
  customer_id: "alice",
  idempotency_key: "manta-checkout:cart:placement_1",
};

test("Company Bank lifecycle persists one receipt across duplicate prepare and completion", async () => {
  const f = fixture(),
    ctx = { container: f.scope };
  f.cart.metadata = { b2b_context: { company_id: "A" } };
  f.scope.hasRegistration = (n: string) => n === "bankTransferAccess";
  const resolve = f.scope.resolve;
  f.scope.resolve = (n: string) =>
    n === "bankTransferAccess"
      ? { assertResourceAccess: async () => {} }
      : resolve(n);
  await uploadBankProof(f.scope, {
    resource_type: "cart",
    resource_id: "cart",
    customer_id: "alice",
    filename: "proof.pdf",
    content_base64: pdf,
  });
  const token = await extension.prepareCheckout(input, ctx);
  const again = await extension.prepareCheckout(input, ctx);
  assert.deepEqual(again, token);
  assert.equal(f.tables.checkouts.length, 1);
  assert.equal(f.tables.intents.length, 1);
  f.order.metadata = f.cart.metadata;
  await extension.completeCheckout(
    {
      receipt: token,
      order_id: "order",
      idempotency_key: input.idempotency_key,
    },
    ctx,
  );
  const paid = await getBankTransferState(f.scope, "order");
  assert.equal(paid?.committed, true);
  assert.equal(paid?.totals.paid, 0);
  assert.equal(paid?.preparation_allowed, false);
  assert.equal(f.tables.proofs[0].resource_type, "order");
  // Core calls prepare again from its orderCreated hook.
  assert.deepEqual(await extension.prepareCheckout(input, ctx), token);
  await extension.completeCheckout(
    {
      receipt: token,
      order_id: "order",
      idempotency_key: input.idempotency_key,
    },
    ctx,
  );
  assert.equal(f.tables.submissions.length, 1);
  await extension.compensateCheckout(
    { receipt: token, idempotency_key: input.idempotency_key },
    ctx,
  );
  await extension.compensateCheckout(
    { receipt: token, idempotency_key: input.idempotency_key },
    ctx,
  );
  assert.equal(f.tables.submissions.length, 0);
  assert.equal(f.tables.intents.length, 0);
  assert.equal(f.tables.proofs[0].resource_type, "cart");
  assert.equal(f.tables.checkouts[0].status, "compensated");
});

test("non-bank checkout makes no Bank durable state", async () => {
  const f = fixture();
  f.cart.payment_collection.payment_sessions = [];
  assert.equal(
    await extension.prepareCheckout(input, { container: f.scope }),
    undefined,
  );
  assert.equal(f.tables.checkouts.length, 0);
  assert.equal(f.tables.intents.length, 0);
});

test("failed prepare unwinds its own attempt before Core receives a token", async () => {
  const f = fixture();
  f.cart.payment_collection.payment_sessions[0].amount = 101;
  await assert.rejects(
    extension.prepareCheckout(input, { container: f.scope }),
    /amount changed/,
  );
  assert.equal(f.tables.intents.length, 0);
  assert.equal(f.tables.checkouts[0].status, "compensated");
});

test("a second attempt cannot replace a live cart intent and foreign token cannot bind", async () => {
  const f = fixture(),
    ctx = { container: f.scope };
  const token = await extension.prepareCheckout(input, ctx);
  await assert.rejects(
    extension.prepareCheckout({ ...input, idempotency_key: "different" }, ctx),
    /already owns/,
  );
  await assert.rejects(
    extension.completeCheckout(
      { receipt: token, order_id: "order", idempotency_key: "different" },
      ctx,
    ),
    /does not match/,
  );
  assert.equal(f.tables.submissions.length, 0);
  assert.equal(f.tables.checkouts.length, 1);
});

test("canceled Bank sessions do not affect a different payment method checkout", async () => {
  const f = fixture();
  f.cart.payment_collection.payment_sessions[0].status = "canceled";
  f.cart.payment_collection.payment_sessions.push({
    provider_id: "pp_system_default",
    status: "pending",
    amount: 100,
    currency_code: "eur",
  });
  assert.equal(
    await extension.prepareCheckout(input, { container: f.scope }),
    undefined,
  );
  assert.equal(f.tables.checkouts.length, 0);
});

test("same stable checkout key can retry after rollback and stale compensation cannot undo it", async () => {
  const f = fixture(),
    ctx = { container: f.scope };
  const old = await extension.prepareCheckout(input, ctx);
  await extension.compensateCheckout(
    { receipt: old, idempotency_key: input.idempotency_key },
    ctx,
  );
  const current = await extension.prepareCheckout(input, ctx);
  assert.notDeepEqual(current, old);
  await extension.compensateCheckout(
    { receipt: old, idempotency_key: input.idempotency_key },
    ctx,
  );
  assert.equal(f.tables.intents.length, 1);
  await extension.completeCheckout(
    {
      receipt: current,
      order_id: "order",
      idempotency_key: input.idempotency_key,
    },
    ctx,
  );
  assert.equal(f.tables.submissions.length, 1);
});
