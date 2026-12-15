import { test } from "node:test";
import assert from "node:assert/strict";
import Provider from "../src/providers/bank-transfer/service.ts";
import { signBankContext } from "../src/lib/provider-data.ts";
const secret = "a".repeat(48);
test("pure provider preserves native session correlation and rejects forged receiving instructions", async () => {
  const p = new Provider(
    {},
    { instructions: "Fallback", context_secret: secret },
  );
  const input = {
    resource_id: "cart",
    amount: "100",
    currency_code: "eur",
    instructions: "Merchant account",
  };
  const signed = signBankContext(input, secret);
  const s = await p.initiatePayment({
    amount: 100,
    currency_code: "eur",
    data: {
      session_id: "payses_1",
      bank_context: signed,
      status: "paid",
      instructions: "attacker",
      canceled: true,
    },
  } as any);
  assert.equal(s.data?.session_id, "payses_1");
  assert.equal(s.data?.instructions, "Merchant account");
  assert.equal(
    (await p.authorizePayment({ data: s.data } as any)).status,
    "authorized",
  );
  await assert.rejects(
    p.initiatePayment({
      amount: 100,
      currency_code: "eur",
      data: {
        session_id: "payses_2",
        bank_context: { ...signed, instructions: "attacker" },
      },
    } as any),
    /signature/i,
  );
  assert.equal(s.data?.canceled, false);
  assert.equal(
    (await p.getPaymentStatus({ data: s.data } as any)).status,
    "authorized",
  );
  assert.equal(
    (await p.retrievePayment({ data: s.data } as any)).data?.session_id,
    "payses_1",
  );
  const updated = await p.updatePayment({
    amount: 100,
    currency_code: "eur",
    data: s.data,
  } as any);
  assert.equal(updated.data?.id, s.data?.id);
  assert.equal(updated.data?.session_id, "payses_1");
  assert.equal(updated.data?.instructions, "Merchant account");
  await assert.rejects(
    p.updatePayment({ amount: 100, currency_code: "eur", data: {} } as any),
    /persisted session data/,
  );
  await assert.rejects(
    p.initiatePayment({
      amount: 101,
      currency_code: "eur",
      data: { session_id: "payses_3", bank_context: signed },
    } as any),
    /amount or currency changed/,
  );
  const refunded = await p.refundPayment({ data: s.data, amount: 10, context: { idempotency_key: "ref_test" } } as any);
  assert.equal(refunded.data?.offline_refund_recorded, true);
  const canceled = await p.cancelPayment({ data: s.data } as any);
  assert.equal(
    (await p.getPaymentStatus({ data: canceled.data } as any)).status,
    "canceled",
  );
  const captured = await p.capturePayment({ data: s.data, context: { idempotency_key: "capt_test" } } as any);
  assert.equal(captured.data?.offline_capture_recorded, true);
  assert.notEqual((await p.getPaymentStatus({ data: captured.data } as any)).status, "captured");
  await assert.rejects(p.capturePayment({data:s.data} as any), /native capture/i);
});

test("an unconfigured provider may boot but cannot initiate an empty transfer", async () => {
  const provider = new Provider({}, { instructions: "" });
  await assert.rejects(
    provider.initiatePayment({
      amount: 100,
      currency_code: "eur",
      data: { session_id: "payses_unconfigured" },
    } as any),
    /instructions/,
  );
});
