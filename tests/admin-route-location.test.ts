import test from "node:test";
import assert from "node:assert/strict";
import { bankAdminApiPath, bankOrderCompanyContext } from "../src/admin/lib/admin-route";
test("normal and Company facades use distinct route-owned API roots", () => {
 assert.equal(bankAdminApiPath(), "/admin/bank-transfers");
 assert.equal(bankAdminApiPath(false), "/admin/bank-transfers");
 assert.equal(bankAdminApiPath(true), "/admin/b2b/bank-transfers");
});

test("native order widget chooses its API facade by route, never search or editable order metadata", () => {
 assert.equal(bankOrderCompanyContext("/orders/order_a"), false);
 assert.equal(bankOrderCompanyContext("/orders/order_a?context=company"), false);
 assert.equal(bankOrderCompanyContext("/b2b/orders/order_a"), true);
 assert.equal(bankOrderCompanyContext("/b2b/orders/order_a/edit"), true);
 assert.equal(bankOrderCompanyContext("/b2b/orders-elsewhere/order_a"), false);
});
