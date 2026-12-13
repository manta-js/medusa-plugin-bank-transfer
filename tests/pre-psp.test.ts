import { test } from "node:test";
import assert from "node:assert/strict";
import { fixture, pdf } from "./fixtures";
import { bankTransferExtension as extension } from "../src/lib/extension";
import { uploadBankProof } from "../src/lib/bank-transfer";
import { createBankCartPaymentSession } from "../src/lib/cart-payment";
const provider_id = "pp_bank-transfer_bank";
const input = { cart_id: "cart", customer_id: "alice", idempotency_key: "manta-checkout:cart:placement", payment_selection: { provider_id, payment_collection_id: "paycol" } };
function selectedFixture() {
 const f = fixture(); f.cart.region_id = "region"; f.cart.payment_collection.id = "paycol"; f.cart.payment_collection.payment_sessions = [];
 const original = f.scope.resolve; let enabled = true, region = true, revoked = false;
 f.scope.hasRegistration = (name: string) => name === "bankTransferAccess";
 f.scope.resolve = (name: string) => name === "bankTransferAccess" ? { assertResourceAccess: async () => { if (revoked) throw new Error("Buyer revoked"); } } : name === "payment" ? { listPaymentProviders: async () => [{ id: provider_id, is_enabled: enabled }] } : name === "query" ? { graph: async (q: any) => q.entity === "payment_collection" ? { data: [{ id: "paycol", cart: { id: "cart", region_id: "region" } }] } : q.entity === "region" ? { data: [{ id: "region", payment_providers: region ? [{ id: provider_id }] : [] }] } : q.entity === "order_cart" ? { data: [{ order_id: "order", cart_id: "cart" }] } : original("query").graph(q) } : original(name);
 return { ...f, disable: () => { enabled = false; }, removeRegion: () => { region = false; }, revoke: () => { revoked = true; } };
}
function session(f: ReturnType<typeof selectedFixture>) { const current = { id: "payses", provider_id, status: "pending_authorization", amount: 100, currency_code: "eur", data: { reference: "BANK-payses", instructions: "Account" } }; f.cart.payment_collection.payment_sessions = [current]; f.order.payment_collections = [{ id: "paycol", payment_sessions: [current] }]; }
test("server Bank selection prepares and persists the initial receipt before any PSP session exists", async () => {
 const f = selectedFixture(), context = { container: f.scope };
 const token = await extension.prepareCheckout(input, context); assert.ok(token, "Bank receipt must exist before createSession");
 assert.equal(f.tables.checkouts[0].status, "prepared"); assert.deepEqual(f.tables.checkouts[0].payment_selection, input.payment_selection); assert.equal(f.tables.intents.length, 1);
 assert.deepEqual(await extension.prepareCheckout(input, context), token); assert.equal(f.tables.checkouts.length, 1);
 await assert.rejects(extension.completeCheckout({ receipt: token, order_id: "order", idempotency_key: input.idempotency_key }, context), /session/i); assert.equal(f.tables.submissions.length, 0);
 session(f); await extension.completeCheckout({ receipt: token, order_id: "order", idempotency_key: input.idempotency_key }, context); assert.equal(f.tables.submissions.length, 1); assert.equal(f.tables.submissions[0].settings.reference, "BANK-payses");
 await extension.completeCheckout({ receipt: token, order_id: "order", idempotency_key: input.idempotency_key }, context); assert.equal(f.tables.submissions.length, 1);
});
test("foreign collection, disabled provider and Region mismatch refuse before durable Bank writes", async () => {
 for (const kind of ["foreign", "disabled", "region"]) { const f = selectedFixture(); if (kind === "disabled") f.disable(); if (kind === "region") f.removeRegion(); await assert.rejects(extension.prepareCheckout({ ...input, payment_selection: { ...input.payment_selection, payment_collection_id: kind === "foreign" ? "foreign" : "paycol" } }, { container: f.scope })); assert.equal(f.tables.checkouts.length, 0); assert.equal(f.tables.intents.length, 0); }
});
test("pre-PSP receipt cannot bind an unrelated Order or prepare a completed Cart", async () => {
 const f = selectedFixture(), context = { container: f.scope }; const token = await extension.prepareCheckout(input, context); assert.ok(token); session(f); f.order.payment_collections = [];
 await assert.rejects(extension.completeCheckout({ receipt: token, order_id: "order", idempotency_key: input.idempotency_key }, context), /Cart and Order/); assert.equal(f.tables.submissions.length, 0); assert.equal(f.tables.checkouts[0].status, "prepared");
 const done = selectedFixture(); done.cart.completed_at = new Date(); await assert.rejects(extension.prepareCheckout(input, { container: done.scope }), /Completed Cart/); assert.equal(done.tables.checkouts.length, 0);
});
test("non-Bank server selection makes no Bank receipt even if an old active Bank session remains", async () => { const f = selectedFixture(); session(f); assert.equal(await extension.prepareCheckout({ ...input, payment_selection: { ...input.payment_selection, provider_id: "pp_system_default" } }, { container: f.scope }), undefined); assert.equal(f.tables.checkouts.length, 0); });
test("pre-PSP selection preserves current access, settings and proof validation", async () => {
 const revoked = selectedFixture(); revoked.revoke(); await assert.rejects(extension.prepareCheckout(input, { container: revoked.scope }), /revoked/); assert.equal(revoked.tables.checkouts.length, 0);
 const f = selectedFixture(); f.tables.settings[0].settings.proof_required = true; await assert.rejects(extension.prepareCheckout(input, { container: f.scope }), /proof.*required/i); assert.equal(f.tables.intents.length, 0); assert.equal(f.tables.checkouts[0].status, "compensated");
 await uploadBankProof(f.scope, { resource_type: "cart", resource_id: "cart", customer_id: "alice", filename: "proof.pdf", content_base64: pdf }); const token = await extension.prepareCheckout(input, { container: f.scope }); assert.ok(token); assert.equal(f.tables.checkouts[0].generation, 2);
});
test("initial receipt replay rejects a changed payment tuple and stale compensation cannot undo a new generation", async () => {
 const f = selectedFixture(), ctx = { container: f.scope }; const old = await extension.prepareCheckout(input, ctx); assert.ok(old);
 await assert.rejects(extension.prepareCheckout({ ...input, payment_selection: { ...input.payment_selection, payment_collection_id: "foreign" } }, ctx));
 await extension.compensateCheckout({ receipt: old, idempotency_key: input.idempotency_key }, ctx); const current = await extension.prepareCheckout(input, ctx); assert.ok(current); assert.notDeepEqual(current, old); await extension.compensateCheckout({ receipt: old, idempotency_key: input.idempotency_key }, ctx); assert.equal(f.tables.intents.length, 1);
});
test("dedicated Bank session API refuses a persisted Company cart even when editable metadata is absent", async () => {
 const f = selectedFixture(); const original = f.scope.resolve; f.scope.hasRegistration = (name: string) => ["bankTransferAccess", "b2b_core"].includes(name); f.scope.resolve = (name: string) => name === "b2b_core" ? { listCartContexts: async () => [{ cart_id: "cart", company_id: "company" }] } : original(name);
 await assert.rejects(createBankCartPaymentSession(f.scope, { cart_id: "cart", customer_id: "alice" }), /Company.*payment.*Core|Core.*Company.*payment/i); assert.equal(f.tables.checkouts.length, 0);
});
