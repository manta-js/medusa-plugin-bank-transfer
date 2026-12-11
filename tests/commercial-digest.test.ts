import { test } from "node:test";
import assert from "node:assert/strict";
import { commercialDigest } from "../src/lib/bank-transfer.ts";

function cart() {
  return {
    currency_code: "eur", total: 58,
    items: [{ id: "line", variant_id: "variant", quantity: 2, unit_price: 24 }],
    shipping_methods: [{ id: "shipping_before_review", shipping_option_id: "option", amount: 10 }],
    shipping_address: { address_1: "1 Factory Street", city: "Paris", country_code: "fr", postal_code: "75001" },
    billing_address: { address_1: "1 Factory Street", city: "Paris", country_code: "fr", postal_code: "75001" },
  };
}
test("proof remains bound to the same commercial shipping choice when review recreates its native row", () => {
  const before = cart(), after = cart();
  after.shipping_methods[0].id = "shipping_after_review";
  assert.equal(commercialDigest(before), commercialDigest(after));
});
test("proof is invalidated by currency, total, variant, quantity, address, option or shipping price changes", () => {
  const original = commercialDigest(cart());
  const changes = [
    (value: ReturnType<typeof cart>) => { value.currency_code = "usd"; },
    (value: ReturnType<typeof cart>) => { value.total = 59; },
    (value: ReturnType<typeof cart>) => { value.items[0].variant_id = "other_variant"; },
    (value: ReturnType<typeof cart>) => { value.items[0].quantity = 3; },
    (value: ReturnType<typeof cart>) => { value.items[0].unit_price = 25; },
    (value: ReturnType<typeof cart>) => { value.shipping_address.address_1 = "2 Factory Street"; },
    (value: ReturnType<typeof cart>) => { value.billing_address.address_1 = "2 Factory Street"; },
    (value: ReturnType<typeof cart>) => { value.shipping_methods[0].shipping_option_id = "other_option"; },
    (value: ReturnType<typeof cart>) => { value.shipping_methods[0].amount = 11; },
  ];
  for (const change of changes) {
    const changed = cart(); change(changed);
    assert.notEqual(commercialDigest(changed), original);
  }
});

test("multiple shipping choices retain their prices and multiplicity across native row recreation", () => {
  const before = cart(), after = cart();
  before.shipping_methods.push({ id: "second_before", shipping_option_id: "calculated_option", amount: 7.25 });
  after.shipping_methods = [
    { id: "second_after", shipping_option_id: "calculated_option", amount: 7.25 },
    { id: "first_after", shipping_option_id: "option", amount: 10 },
  ];
  assert.equal(commercialDigest(before), commercialDigest(after));
  after.shipping_methods[0].amount = 7.26;
  assert.notEqual(commercialDigest(before), commercialDigest(after));
  after.shipping_methods = [after.shipping_methods[1]];
  assert.notEqual(commercialDigest(before), commercialDigest(after));
});

test("identical shipping tuples retain multiplicity and null-option custom prices remain bound", () => {
  const one = cart(), two = cart();
  two.shipping_methods.push({ id: "duplicate", shipping_option_id: "option", amount: 10 });
  assert.notEqual(commercialDigest(one), commercialDigest(two));
  const recreated = cart();
  recreated.shipping_methods.push({ id: "duplicate_recreated", shipping_option_id: "option", amount: 10 });
  assert.equal(commercialDigest(two), commercialDigest(recreated));
  const custom = { ...cart(), shipping_methods: [{ id: "custom_before", shipping_option_id: null, amount: 7.25 }] };
  const customAgain = { ...cart(), shipping_methods: [{ id: "custom_after", shipping_option_id: null, amount: 7.25 }] };
  assert.equal(commercialDigest(custom), commercialDigest(customAgain));
  customAgain.shipping_methods[0].amount = 7.26;
  assert.notEqual(commercialDigest(custom), commercialDigest(customAgain));
});

test("shipping provider data ignores object key order, retains array order and binds pickup choice", () => {
  const before = { ...cart(), shipping_methods: [{ id: "before", shipping_option_id: "calculated", amount: 10, data: { pickup: { id: "relay_a", city: "Paris" }, services: ["express", "insured"] } }] };
  const reordered = { ...cart(), shipping_methods: [{ id: "after", shipping_option_id: "calculated", amount: 10, data: { services: ["express", "insured"], pickup: { city: "Paris", id: "relay_a" } } }] };
  assert.equal(commercialDigest(before), commercialDigest(reordered));
  reordered.shipping_methods[0].data.pickup.id = "relay_b";
  assert.notEqual(commercialDigest(before), commercialDigest(reordered));
  reordered.shipping_methods[0].data.pickup.id = "relay_a";
  reordered.shipping_methods[0].data.services.reverse();
  assert.notEqual(commercialDigest(before), commercialDigest(reordered));
});
test("custom shipping binds its label and normalizes absent or null option identifiers", () => {
  const absent = { ...cart(), shipping_methods: [{ id: "before", amount: 10, name: "Factory pickup" }] };
  const explicitNull = { ...cart(), shipping_methods: [{ id: "after", shipping_option_id: null, amount: 10, name: "Factory pickup" }] };
  assert.equal(commercialDigest(absent), commercialDigest(explicitNull));
  explicitNull.shipping_methods[0].name = "Home delivery";
  assert.notEqual(commercialDigest(absent), commercialDigest(explicitNull));
});
