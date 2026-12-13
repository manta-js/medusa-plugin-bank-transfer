import test from "node:test";
import assert from "node:assert/strict";
import { resolve, dirname } from "node:path";
import { createRequire } from "node:module";
import { MedusaApp, MedusaAppMigrateUp } from "@medusajs/framework/modules-sdk";
import { createMedusaContainer } from "@medusajs/framework/utils";
import { asValue } from "@medusajs/framework/awilix";
import { Client } from "pg";
import type BankService from "../src/modules/bank-transfer/service";
// Real compiled public module and PostgreSQL; native Cart/payment transport is
// deliberately controlled here. Full Core/PSP composition is a separate recipe.
test("compiled Bank module upgrades historical checkout rows and persists pre-PSP receipts through compensation/replay", async () => {
 assert.ok(process.env.BANK_TEST_DATABASE_URL);
 const require = createRequire(import.meta.url); const module = require.resolve("@mantajs/bank-transfer/modules/bank-transfer");
 const sql = new Client({ connectionString: process.env.BANK_TEST_DATABASE_URL }); await sql.connect();
 // Install historical native schema, seed a receipt, then run native migrations.
 for (const name of ["Migration20261028180000", "Migration20261028180002BankTransfer", "Migration20261211161500BankCheckout"]) { const Class = Object.values(require(resolve(dirname(module), `migrations/${name}.js`)))[0] as any; const migration = new Class({}, {}); await migration.up(); for (const query of migration.getQueries()) await sql.query(String(query)); }
 await sql.query("insert into bank_transfer_checkout(id,request_key,cart_id,generation,status) values('historical','historical','old_cart',1,'completed')");
 const sharedContainer = createMedusaContainer(); sharedContainer.register({ logger: asValue({ info: console.info, warn: console.warn, error: console.error, debug() {} }), configModule: asValue({ featureFlags: {}, projectConfig: { workerMode: "server" } }) });
 const options = { sharedContainer, cwd: resolve(import.meta.dirname, ".."), workerMode: "server" as const, sharedResourcesConfig: { database: { clientUrl: process.env.BANK_TEST_DATABASE_URL, pool: { min: 0, max: 3 } } }, modulesConfig: { bank_transfer: { resolve: module } } };
 await MedusaAppMigrateUp(options); const app = await MedusaApp(options);
 try {
  await app.onApplicationStart(); const service = app.sharedContainer!.resolve<BankService>("bank_transfer");
  const [legacy] = await service.listBankTransferCheckouts({ request_key: "historical" }); assert.equal(legacy.payment_selection, null); assert.equal(legacy.status, "completed");
  await service.createBankTransferSettings({ scope: "shop", settings: { enabled: true, instructions: "Factory synthetic account", proof_required: false } });
  const cart: any = { id: "cart", region_id: "region", customer_id: "customer", currency_code: "eur", total: 100, items: [{ id: "item", title: "Glove", quantity: 1, unit_price: 100 }], payment_collection: { id: "paycol", payment_sessions: [] } };
  const order: any = { id: "order", customer_id: "customer", currency_code: "eur", total: 100, items: cart.items, payment_collections: [] };
  const scope = createMedusaContainer(); scope.register({ bank_transfer: asValue(service), locking: asValue({ execute: async (_key: string, callback: () => Promise<unknown>) => callback() }), payment: asValue({ listPaymentProviders: async () => [{ id: "pp_bank-transfer_bank", is_enabled: true }] }), query: asValue({ graph: async ({ entity }: { entity: string }) => ({ data: entity === "cart" ? [cart] : entity === "order" ? [order] : entity === "payment_collection" ? [{ id: "paycol", cart: { id: "cart", region_id: "region" } }] : entity === "region" ? [{ id: "region", payment_providers: [{ id: "pp_bank-transfer_bank" }] }] : entity === "order_cart" ? [{ order_id: "order", cart_id: "cart" }] : [] }) }) });
  const { bankTransferExtension: extension } = require("@mantajs/bank-transfer/lib/extension") as typeof import("../src/lib/extension");
  const input = { cart_id: "cart", customer_id: "customer", idempotency_key: "native-pre-psp", payment_selection: { provider_id: "pp_bank-transfer_bank", payment_collection_id: "paycol" } };
  const token = await extension.prepareCheckout(input, { container: scope }); assert.ok(token);
  const row = (await sql.query("select payment_selection,status from bank_transfer_checkout where request_key='bank-transfer:native-pre-psp'")).rows[0]; assert.deepEqual(row.payment_selection, input.payment_selection); assert.equal(row.status, "prepared"); assert.equal(cart.payment_collection.payment_sessions.length, 0);
  assert.deepEqual(await extension.prepareCheckout(input, { container: scope }), token);
  await extension.compensateCheckout({ receipt: token, idempotency_key: input.idempotency_key }, { container: scope }); const current = await extension.prepareCheckout(input, { container: scope }); assert.ok(current); assert.equal(current.generation, token.generation + 1);
  await extension.compensateCheckout({ receipt: token, idempotency_key: input.idempotency_key }, { container: scope }); assert.equal((await service.listBankTransferIntents({ cart_id: "cart" })).length, 1);
  const session = { id: "payses", provider_id: "pp_bank-transfer_bank", status: "pending_authorization", amount: 100, currency_code: "eur", data: { instructions: "Factory synthetic account", reference: "BANK-payses" } }; cart.payment_collection.payment_sessions = [session]; order.payment_collections = [{ id: "paycol", payment_sessions: [session] }];
  await extension.completeCheckout({ receipt: current, order_id: "order", idempotency_key: input.idempotency_key }, { container: scope }); await extension.completeCheckout({ receipt: current, order_id: "order", idempotency_key: input.idempotency_key }, { container: scope });
  assert.equal((await service.listBankTransferSubmissions({ order_id: "order" })).length, 1); assert.equal((await service.listBankTransferSubmissions({ order_id: "order" }))[0].settings.reference, "BANK-payses");
  await app.runMigrations(); assert.equal((await service.listBankTransferCheckouts({ request_key: "historical" }))[0].status, "completed"); assert.equal((await service.listBankTransferCheckouts({ request_key: "bank-transfer:native-pre-psp" }))[0].status, "completed");
 } finally { await sql.end(); await app.onApplicationPrepareShutdown(); await app.onApplicationShutdown(); }
});
