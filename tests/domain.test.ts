import { test } from "node:test";
import assert from "node:assert/strict";
import {
  getBankSettings,
  saveBankSettings,
  uploadBankProof,
  prepareBankSubmission,
  completeBankSubmission,
  getBankTransferState,
  getBankTransferProjections,
  reviewBankTransfer,
  prepareCartBankIntent,
  bindCartBankIntent,
  compensateCartBankBinding,
  bankSettingsSchema,
  getPersonalResource,
} from "../src/lib/bank-transfer.ts";
import { bankFulfillmentGate } from "../src/lib/fulfillment-gate.ts";
import { fixture, pdf } from "./fixtures";
test("generic settings have no company policy and required evidence remains private", async () => {
  const f = fixture();
  assert.deepEqual(await getBankSettings(f.scope), {
    enabled: true,
    instructions: "Account",
    proof_required: false,
  });
  assert.equal(
    bankSettingsSchema.safeParse({ acceptance: "merchant" }).success,
    false,
  );
  await saveBankSettings(
    f.scope,
    { enabled: true, instructions: "Account", proof_required: true },
    "merchant",
  );
  await assert.rejects(
    prepareBankSubmission(f.scope, {
      order_id: "order",
      customer_id: "alice",
      providers: ["pp_bank-transfer_bank"],
    }),
    /proof is required/,
  );
  const proof = await uploadBankProof(f.scope, {
    resource_type: "order",
    resource_id: "order",
    customer_id: "alice",
    filename: "proof.pdf",
    content_base64: pdf,
  });
  assert.ok(proof?.id);
  assert.equal("content_base64" in proof!, false);
  assert.equal("company_id" in f.tables.proofs[0], false);
  await prepareBankSubmission(f.scope, {
    order_id: "order",
    customer_id: "alice",
    providers: ["pp_bank-transfer_bank"],
    policy: { acceptance: "merchant", release: "accepted" },
  });
  await completeBankSubmission(f.scope, "order");
  assert.equal((await getBankTransferState(f.scope, "order"))?.accepted, false);
  const state = await reviewBankTransfer(f.scope, {
    order_id: "order",
    actor_id: "merchant",
    action: "approve",
  });
  assert.equal(state?.accepted, true);
  assert.equal(state?.preparation_allowed, true);
  assert.equal(state?.totals.paid, 0);
});
test("native captures and refunds determine funds; explicit paid release remains strict", async () => {
  const f = fixture();
  await prepareBankSubmission(f.scope, {
    order_id: "order",
    customer_id: "alice",
    providers: ["pp_bank-transfer_bank"],
    policy: {
      acceptance: "customer",
      release: "funds",
    },
  });
  await completeBankSubmission(f.scope, "order");
  assert.equal(
    (await getBankTransferState(f.scope, "order"))?.preparation_allowed,
    false,
  );
  f.order.payment_collections = [
    { payments: [{ captures: [{ id: "cap", amount: 40 }], refunds: [] }] },
  ];
  assert.equal(
    (await getBankTransferState(f.scope, "order"))?.totals.remaining,
    60,
  );
  f.order.payment_collections[0].payments[0].captures.push({
    id: "cap2",
    amount: 60,
  });
  assert.equal(
    (await getBankTransferState(f.scope, "order"))?.preparation_allowed,
    true,
  );
  f.order.payment_collections[0].payments[0].refunds = [
    { id: "ref", amount: 10 },
  ];
  const refunded = await getBankTransferState(f.scope, "order");
  assert.equal(refunded?.totals.remaining, 0);
  assert.equal(refunded?.totals.captured, 100);
  assert.equal(refunded?.totals.refunded, 10);
  assert.equal(refunded?.totals.paid, 90);
  f.order.payment_collections[0].payments[0].refunds.push({ id: "refund-rest", amount: 90 });
  const fullyRefunded = await getBankTransferState(f.scope, "order");
  assert.equal(fullyRefunded?.totals.captured, 100);
  assert.equal(fullyRefunded?.totals.refunded, 100);
  assert.equal(fullyRefunded?.totals.paid, 0);
  assert.equal(fullyRefunded?.totals.remaining, 0);
});
test("cart proof binds to native order and compensation restores the original cart evidence", async () => {
  const f = fixture();
  await saveBankSettings(
    f.scope,
    { enabled: true, instructions: "Old", proof_required: true },
    "merchant",
  );
  const proof = await uploadBankProof(f.scope, {
    resource_type: "cart",
    resource_id: "cart",
    customer_id: "alice",
    filename: "proof.pdf",
    content_base64: pdf,
  });
  const intent = await prepareCartBankIntent(f.scope, f.cart);
  assert.ok(intent?.id);
  await saveBankSettings(
    f.scope,
    { enabled: false, instructions: "New", proof_required: false },
    "merchant",
  );
  await bindCartBankIntent(f.scope, "order", "cart");
  const state = await getBankTransferState(f.scope, "order");
  assert.equal(state?.proof?.id, proof?.id);
  assert.equal(state?.settings.instructions, "Old");
  assert.equal(state?.settings.proof_required, true);
  assert.equal(f.tables.proofs[0].resource_type, "order");
  await compensateCartBankBinding(f.scope, "order", "cart");
  assert.equal(f.tables.submissions.length, 0);
  assert.equal(f.tables.proofs[0].resource_type, "cart");
  assert.equal(f.tables.intents[0].order_id, null);
});
test("proof validation accepts the 5 MB boundary and refuses spoofed file types and changed carts", async () => {
  const f = fixture();
  const large = Buffer.alloc(5 * 1024 * 1024, 65);
  large.write("%PDF-1.4");
  const p = await uploadBankProof(f.scope, {
    resource_type: "cart",
    resource_id: "cart",
    customer_id: "alice",
    filename: "large.pdf",
    content_base64: large.toString("base64"),
  });
  assert.equal(p?.size, large.length);
  await assert.rejects(
    uploadBankProof(f.scope, {
      resource_type: "cart",
      resource_id: "cart",
      customer_id: "alice",
      filename: "bad.pdf",
      content_base64: Buffer.from("HTML").toString("base64"),
    }),
    /must be a PDF/,
  );
  f.cart.total = 101;
  await assert.rejects(
    prepareCartBankIntent(f.scope, f.cart),
    /amount changed|no longer matches/,
  );
});

test("business cart handling requires an explicit trusted policy; completed intent remains immutable on replay", async () => {
  const f = fixture();
  f.cart.metadata = { b2b_context: { company_id: "A" } };
  await assert.rejects(
    prepareCartBankIntent(f.scope, f.cart),
    /company-scoped/,
  );
  await prepareCartBankIntent(f.scope, f.cart, {
    acceptance: "merchant",
    release: "accepted",
  });
  f.order.metadata = { b2b_context: { company_id: "A" } };
  assert.equal(await bindCartBankIntent(f.scope, "order", "cart"), null);
  await bindCartBankIntent(f.scope, "order", "cart", true);
  const saved = structuredClone(f.tables.intents[0]);
  f.cart.completed_at = new Date();
  assert.equal(
    await prepareCartBankIntent(f.scope, f.cart, {
      acceptance: "customer",
      release: "accepted",
    }),
    null,
  );
  assert.deepEqual(f.tables.intents[0], saved);
  assert.equal((await getBankTransferState(f.scope, "order"))?.accepted, false);
});

test("batched projections preserve native funds and pinned proof isolation", async () => {
  const f = fixture();
  const settings = {
    enabled: true,
    proof_required: false,
    instructions: "Merchant",
    acceptance: "customer",
    release: "funds",
  };
  f.tables.submissions.push(
    {
      id: "s1",
      order_id: "order",
      committed: true,
      status: "approved",
      customer_id: "alice",
      settings,
      proof_id: "proof-other",
    },
    {
      id: "s2",
      order_id: "other",
      committed: true,
      status: "pending",
      customer_id: "bob",
      settings,
      proof_id: "proof-other",
    },
  );
  f.tables.proofs.push({
    id: "proof-other",
    resource_type: "order",
    resource_id: "other",
    filename: "private.pdf",
    content_base64: "PRIVATE",
  });
  const orders = [
    {
      ...f.order,
      payment_collections: [
        {
          payments: [
            {
              captures: [{ id: "cap", amount: 50 }],
              refunds: [{ id: "refund", amount: 10 }],
            },
          ],
        },
      ],
    },
    { ...f.order, id: "other", customer_id: "bob" },
  ];
  let orderReads = 0;
  const scope = {
    resolve: (name: string) =>
      name === "query"
        ? {
            graph: async () => {
              orderReads++;
              return { data: orders };
            },
          }
        : f.scope.resolve(name),
  } as any;
  const projections = await getBankTransferProjections(scope, [
    "order",
    "other",
  ]);
  assert.equal(orderReads, 1, "An Admin page uses one native order batch");
  assert.equal(projections.get("order")?.state?.totals.paid, 40);
  assert.equal(projections.get("order")?.state?.totals.remaining, 50);
  assert.equal(
    projections.get("order")?.state?.proof,
    null,
    "A pinned foreign proof is not exposed",
  );
  assert.equal(projections.get("other")?.state?.proof?.filename, "private.pdf");
  assert.ok(!JSON.stringify([...projections.values()]).includes("PRIVATE"));
});

test("binding refuses a same-total cart mutation after intent preparation", async () => {
  const f = fixture();
  await prepareCartBankIntent(f.scope, f.cart);
  f.cart.shipping_address = {
    address_1: "Changed after validation",
    country_code: "fr",
  };
  f.order.shipping_address = f.cart.shipping_address;
  await assert.rejects(
    bindCartBankIntent(f.scope, "order", "cart"),
    /cart.*changed|no longer matches/i,
  );
  assert.equal(f.tables.submissions.length, 0);
});
test("accepted receiving instructions match the provider session after a merchant edit", async () => {
  const f = fixture();
  f.cart.payment_collection.payment_sessions[0].data = {
    instructions: "Original merchant destination",
  };
  await saveBankSettings(
    f.scope,
    {
      enabled: true,
      proof_required: false,
      instructions: "New merchant destination",
    },
    "merchant",
  );
  const intent = await prepareCartBankIntent(f.scope, f.cart);
  assert.equal(intent?.settings.instructions, "Original merchant destination");
});

test("forged order metadata never skips the bank preparation gate", async () => {
  const f = fixture();
  await prepareCartBankIntent(f.scope, f.cart);
  await bindCartBankIntent(f.scope, "order", "cart");
  assert.equal(
    (await getBankTransferState(f.scope, "order"))?.preparation_allowed,
    false,
  );
  // Admin-editable metadata claims a Company order; no Core attribution exists.
  f.order.metadata = { b2b_context: { company_id: "A", customer_id: "alice" } };
  const contexts: Record<string, any[]> = {};
  const installed = new Set<string>();
  const scope = {
    hasRegistration: (name: string) => installed.has(name),
    resolve: (name: string) =>
      name === "b2b_core"
        ? {
            listOrderContexts: async (f: any) => contexts[f.order_id] ?? [],
          }
        : f.scope.resolve(name),
  };
  const gate = async (path: string) => {
    let passed = false;
    await bankFulfillmentGate(
      { method: "POST", originalUrl: path, scope },
      {},
      () => (passed = true),
    );
    return passed;
  };
  const blocked = (path: string) =>
    assert.rejects(gate(path), /preparation|funds|awaiting|confirm/i, path);
  const paths = [
    "/admin/orders/order/fulfillments",
    "/admin/b2b/orders/order/fulfillments/ful_1/shipments",
  ];
  // Without Core, with Core alone, and with both adapters but no attribution.
  for (const names of [
    [],
    ["b2b_core"],
    ["b2b_core", "b2b_company_payment_options"],
  ]) {
    installed.clear();
    names.forEach((name) => installed.add(name));
    for (const path of paths) await blocked(path);
  }
  // A Core attribution without the Company payment adapter keeps the bank gate.
  contexts.order = [{ order_id: "order", company_id: "A" }];
  installed.delete("b2b_company_payment_options");
  for (const path of paths) await blocked(path);
  // Bank remains authoritative even if a legacy CPO adapter is installed.
  installed.add("b2b_company_payment_options");
  for (const path of paths) await blocked(path);
});

test("current provider activation gates new bank intent but preserves historical reading", async () => {
  const f = fixture();
  await saveBankSettings(
    f.scope,
    { enabled: true, instructions: "Account" },
    "merchant",
  );
  const scope = {
    resolve: (name: string) =>
      name === "payment"
        ? {
            listPaymentProviders: async () => [
              { id: "pp_bank-transfer_bank", is_enabled: false },
            ],
          }
        : f.scope.resolve(name),
  } as any;
  await assert.rejects(prepareCartBankIntent(scope, f.cart), /unavailable/);
  assert.equal(f.tables.intents.length, 0);
});

test("host access adapter revalidates business membership even when metadata is removed", async () => {
  const f = fixture();
  let calls = 0;
  const scope = {
    hasRegistration: (name: string) => name === "bankTransferAccess",
    resolve: (name: string) =>
      name === "bankTransferAccess"
        ? {
            assertResourceAccess: async () => {
              calls++;
              throw new Error("Buyer revoked");
            },
          }
        : f.scope.resolve(name),
  } as any;
  await assert.rejects(
    getPersonalResource(scope, "order", "order", "alice"),
    /revoked/,
  );
  assert.equal(calls, 1);
});

test("foreign-customer proof uploads are denied through the domain interface", async () => {
  const f = fixture();
  await assert.rejects(
    uploadBankProof(f.scope, {
      resource_type: "order",
      resource_id: "order",
      customer_id: "bob",
      filename: "proof.pdf",
      content_base64: pdf,
    }),
    /owned|customer/,
  );
  assert.equal(f.tables.proofs.length, 0);
});

test("shared public state exposes native facts and receipt reference without payment data or audit keys",async()=>{
 const f=fixture();await saveBankSettings(f.scope,{enabled:true,instructions:"Account",proof_required:false},"merchant");
 await prepareBankSubmission(f.scope,{order_id:"order",customer_id:"alice",providers:["pp_bank-transfer_bank"]});await completeBankSubmission(f.scope,"order");
 f.order.payment_collections=[{id:"pc",amount:100,currency_code:"eur",status:"authorized",payment_sessions:[{id:"ps",provider_id:"pp_bank-transfer_bank",data:{bank_context:"SECRET"}}],payments:[{id:"pay",amount:100,provider_id:"pp_bank-transfer_bank",data:{private:"SECRET"},captures:[{id:"cap",amount:40,metadata:{secret:"PRIVATE"}}],refunds:[]}]}];
 f.tables.receipts.push({id:"receipt",order_id:"order",reference:"statement",amount:40,payment_collection_id:"pc",payment_id:"pay",capture_id:"cap",status:"recorded",request_key:"PRIVATE_KEY",recorded_by:"PRIVATE_ACTOR",capture_baseline:{ids:[]}});
 const state=await getBankTransferState(f.scope,"order");const text=JSON.stringify(state);assert(!text.includes("SECRET"));assert(!text.includes("PRIVATE"));assert.equal(state?.receipts[0].reference,"statement");assert.equal(state?.payment_collections[0].payments[0].captures[0].amount,40);
});

test("Bank funds exclude another provider; historical receipt links remain Bank-attributed without rewriting provider",async()=>{
 const f=fixture();await prepareBankSubmission(f.scope,{order_id:"order",customer_id:"alice",providers:["pp_bank-transfer_bank"]});await completeBankSubmission(f.scope,"order");
 f.order.payment_collections=[{id:"pc_bank",amount:50,currency_code:"eur",status:"authorized",payments:[{id:"bank",provider_id:"pp_bank-transfer_bank",amount:50,captures:[],refunds:[]}]},{id:"pc_other",amount:50,payments:[{id:"stripe",provider_id:"pp_stripe_stripe",amount:50,captures:[{id:"stripe_cap",amount:50}],refunds:[]}]}];
 let state=await getBankTransferState(f.scope,"order");assert.equal(state?.totals.captured,50);assert.equal(state?.bank_totals.captured,0);assert.equal(state?.bank_totals.remaining,50);
 f.order.payment_collections[1].payments[0].provider_id="pp_system_default";f.tables.receipts.push({id:"legacy",order_id:"order",payment_id:"stripe",amount:50,status:"recorded"});state=await getBankTransferState(f.scope,"order");assert.equal(state?.bank_totals.captured,50);assert.equal(state?.payment_collections[1].payments[0].provider_id,"pp_system_default");
});
