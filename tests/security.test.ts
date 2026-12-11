import { test } from "node:test";
import assert from "node:assert/strict";
import { storeDownload } from "../src/lib/routes";
import {
  filterNativeBankProviders,
  authorizeNativeBankSession,
} from "../src/lib/native-payment";
import { bankFulfillmentGate } from "../src/lib/fulfillment-gate";
import { getBankCapabilities } from "../src/lib/capabilities";

function fixture() {
  const resource: any = {
    id: "order_A",
    customer_id: "alice",
    currency_code: "eur",
    total: 100,
    payment_collections: [
      { payment_sessions: [{ provider_id: "pp_bank-transfer_bank" }] },
    ],
  };
  const proof: any = {
    id: "proof_A",
    resource_type: "order",
    resource_id: "order_A",
    filename: "proof.pdf",
    mime_type: "application/pdf",
    content_base64: Buffer.from("%PDF-private").toString("base64"),
  };
  let enabled = true,
    revoked = false;
  const service: any = {
    listBankTransferSettings: async () => [
      { settings: { enabled: true, instructions: "Merchant account" } },
    ],
    listBankTransferSubmissions: async () => [],
    listBankTransferCheckouts: async () => [],
    listBankTransferProofs: async (filter: any) =>
      Object.entries(filter).every(([k, v]) => proof[k] === v) ? [proof] : [],
  };
  const scope: any = {
    hasRegistration: () => false,
    resolve: (name: string) =>
      (
        ({
          bank_transfer: service,
          payment: {
            listPaymentProviders: async () => [
              { id: "pp_bank-transfer_bank", is_enabled: enabled },
            ],
          },
          query: {
            graph: async (q: any) => ({
              data:
                q.entity === "cart_payment_collection"
                  ? [{ cart_id: resource.id }]
                  : q.entity === "order_cart"
                    ? []
                    : q.entity === "region"
                      ? [{ payment_providers: [] }]
                      : [resource],
            }),
          },
          bankTransferAccess: {
            assertResourceAccess: async () => {
              if (revoked) throw new Error("Buyer revoked");
            },
          },
        }) as any
      )[name],
  };
  return {
    scope,
    resource,
    proof,
    disable: () => {
      enabled = false;
    },
    revoke: () => {
      revoked = true;
    },
  };
}
function response() {
  const values: any = { headers: {} };
  return {
    values,
    setHeader: (k: string, v: string) => {
      values.headers[k] = v;
    },
    send: (value: any) => {
      values.body = value;
    },
    json: (value: any) => {
      values.json = value;
    },
  } as any;
}

test("direct proof ID is scoped to the current resource and customer", async () => {
  const f = fixture(),
    res = response();
  const req: any = {
    scope: f.scope,
    auth_context: { actor_id: "bob" },
    params: { order_id: "order_A", proof_id: "proof_A" },
  };
  await assert.rejects(storeDownload(req, res), /owned/);
  assert.equal(res.values.body, undefined);
  req.auth_context.actor_id = "alice";
  req.params.proof_id = "foreign_proof";
  await assert.rejects(storeDownload(req, res), /not found/);
  assert.equal(res.values.body, undefined);
  req.params.proof_id = "proof_A";
  await storeDownload(req, res);
  assert.equal(res.values.body.toString(), "%PDF-private");
  assert.equal(res.values.headers["X-Content-Type-Options"], "nosniff");
});

test("proof download revalidates revoked Company membership on every request", async () => {
  const f = fixture(),
    res = response();
  f.scope.hasRegistration = (n: string) => n === "bankTransferAccess";
  const req: any = {
    scope: f.scope,
    auth_context: { actor_id: "alice" },
    params: { order_id: "order_A", proof_id: "proof_A" },
  };
  await storeDownload(req, res);
  f.revoke();
  delete res.values.body;
  await assert.rejects(storeDownload(req, res), /revoked/);
  assert.equal(res.values.body, undefined);
});

test("disabled native provider disappears from listing while unrelated methods remain", async () => {
  const f = fixture(),
    res = response();
  f.disable();
  let next = false;
  await filterNativeBankProviders({ scope: f.scope, query: {} }, res, () => {
    next = true;
  });
  res.json({
    payment_providers: [
      { id: "pp_bank-transfer_bank" },
      { id: "pp_system_default" },
    ],
    count: 2,
  });
  assert.equal(next, true);
  assert.deepEqual(res.values.json.payment_providers, [
    { id: "pp_system_default" },
  ]);
});

test("provider availability requires the current native region link", async () => {
  const f = fixture();
  assert.equal((await getBankCapabilities(f.scope)).available, true);
  assert.equal(
    (await getBankCapabilities(f.scope, "region_other")).available,
    false,
  );
});

test("direct native session creation denies anonymous and foreign actor", async () => {
  const f = fixture();
  const req: any = {
    scope: f.scope,
    params: { id: "paycol" },
    body: { provider_id: "pp_bank-transfer_bank" },
  };
  await assert.rejects(
    authorizeNativeBankSession(req, {}, () => {}),
    /Sign in/,
  );
  req.auth_context = { actor_id: "bob" };
  await assert.rejects(
    authorizeNativeBankSession(req, {}, () => {}),
    /owned/,
  );
});

test("unbound native bank orders cannot fulfill even with a trailing slash", async () => {
  const f = fixture();
  let advanced = false;
  await assert.rejects(
    bankFulfillmentGate(
      {
        scope: f.scope,
        method: "POST",
        originalUrl: "/admin/orders/order_A/fulfillments/",
      },
      {},
      () => {
        advanced = true;
      },
    ),
    /confirmation/,
  );
  assert.equal(advanced, false);
});

test("direct native session follows the cart/payment collection link and signs only server instructions", async () => {
  const f = fixture(),
    previous = process.env.BANK_TRANSFER_CONTEXT_SECRET;
  process.env.BANK_TRANSFER_CONTEXT_SECRET = "s".repeat(48);
  const resolve = f.scope.resolve;
  const seen: any[] = [];
  f.scope.resolve = (name: string) =>
    name === "query"
      ? {
          graph: async (q: any) => {
            seen.push(q);
            if (q.entity === "cart_payment_collection")
              return { data: [{ cart_id: f.resource.id }] };
            if (q.entity === "cart") return { data: [f.resource] };
            throw new Error("Unexpected native link query");
          },
        }
      : resolve(name);
  const req: any = {
    scope: f.scope,
    auth_context: { actor_id: "alice" },
    params: { id: "paycol_expected" },
    body: {
      provider_id: "pp_bank-transfer_bank",
      data: { instructions: "untrusted" },
    },
  };
  let advanced = false;
  try {
    await authorizeNativeBankSession(req, {}, () => {
      advanced = true;
    });
    assert.equal(advanced, true);
    assert.equal(seen[0].entity, "cart_payment_collection");
    assert.deepEqual(seen[0].filters, {
      payment_collection_id: "paycol_expected",
    });
    assert.equal(req.body.data.bank_context.resource_id, f.resource.id);
    assert.equal(req.body.data.bank_context.instructions, "Merchant account");
  } finally {
    if (previous === undefined) delete process.env.BANK_TRANSFER_CONTEXT_SECRET;
    else process.env.BANK_TRANSFER_CONTEXT_SECRET = previous;
  }
});

test("Company Bank session refuses a Core without its registered lifecycle", async () => {
  const f = fixture();
  f.resource.metadata = { b2b_context: { company_id: "A" } };
  const resolve = f.scope.resolve;
  f.scope.hasRegistration = (n: string) =>
    ["bankTransferAccess", "b2b_core"].includes(n);
  f.scope.resolve = (n: string) =>
    n === "b2b_core" ? { extensions: { list: () => [] } } : resolve(n);
  const req: any = {
    scope: f.scope,
    auth_context: { actor_id: "alice" },
    params: { id: "paycol" },
    body: { provider_id: "pp_bank-transfer_bank" },
  };
  await assert.rejects(
    authorizeNativeBankSession(req, {}, () => {}),
    /requires the registered/,
  );
});
