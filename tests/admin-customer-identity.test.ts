import test from "node:test";
import assert from "node:assert/strict";
import { bankCustomerIdentity } from "../src/admin/lib/customer-identity";
const customer = { id: "customer_1", first_name: "Camille", last_name: "Durand", email: "buyer@example.test" };
const missing = Object.assign(new Error("Not found"), { status: 404 });
const forbidden = Object.assign(new Error("Forbidden"), { status: 403 });

test("B2B identity uses the Buyer namespace only after native 404; generic Bank never probes Core", async () => {
  const calls: string[] = [];
  const read = async (path: string) => { calls.push(path); if (path.startsWith("/admin/customers/")) throw missing; return { customer }; };
  assert.deepEqual(await bankCustomerIdentity(customer.id, true, read), { name: "Camille Durand", email: customer.email });
  assert.deepEqual(calls, ["/admin/customers/customer_1?fields=id,first_name,last_name,email", "/admin/b2b/buyers/customer_1?fields=id,first_name,last_name,email"]);
  calls.length = 0;
  await assert.rejects(bankCustomerIdentity(customer.id, false, read), error => error === missing);
  assert.equal(calls.length, 1);
});

test("403 and transport failures never trigger another namespace or invent a Buyer identity", async () => {
  for (const error of [forbidden, new Error("Transport unavailable")]) {
    const calls: string[] = [];
    await assert.rejects(bankCustomerIdentity(customer.id, true, async path => { calls.push(path); throw error; }), actual => actual === error);
    assert.equal(calls.length, 1);
  }
  const calls: string[] = [];
  await assert.rejects(bankCustomerIdentity(customer.id, true, async path => { calls.push(path); if (calls.length === 1) throw missing; throw forbidden; }), error => error === forbidden);
  assert.equal(calls.length, 2);
  assert.equal(await bankCustomerIdentity(customer.id, true, async () => ({ customer: { ...customer, id: "foreign_customer" } })), null);
});
