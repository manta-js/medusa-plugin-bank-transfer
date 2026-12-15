import { test } from "node:test";
import assert from "node:assert/strict";
import { bankCompanyContext } from "../src/admin/lib/admin-route";
test("generic Bank defaults to native Medusa, explicit B2B adapter requires Company", () => {
 assert.equal(bankCompanyContext(new URLSearchParams()), false);
 assert.equal(bankCompanyContext(new URLSearchParams("context=company")), true);
 assert.equal(bankCompanyContext(new URLSearchParams(), true), true);
 assert.equal(bankCompanyContext(new URLSearchParams("context=all"), true), true);
});
