import { strict as assert } from "node:assert";
import { test } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { BankReceiptFields, type BankReceiptFieldsProps } from "../src/admin/components/bank-receipt-fields";
const render = (order: BankReceiptFieldsProps["order"], remaining = 20) => renderToStaticMarkup(createElement(BankReceiptFields, { order, remaining, currency: "eur", busy: false, amount: "10", reference: "QA statement reference", setAmount: () => {}, setReference: () => {} }));
function controls(html: string) {
  const tags = [...html.matchAll(/<(?:input|button)\b[^>]*>/g)].map(match => match[0]);
  assert.equal(tags.length, 3, "the rendered amount, reference and Submit are all checked");
  return tags;
}
test("Canceled Bank order cannot expose enabled receipt controls", () => {
  const html = render({ status: "canceled" });
  assert.ok(controls(html).every(tag => /\bdisabled=/.test(tag)), "every receipt input and Submit must be disabled");
  assert.match(html, /Canceled orders cannot receive new payments/);
});
test("Draft Bank order cannot expose enabled receipt controls", () => {
  const html = render({ status: "pending", is_draft_order: true });
  assert.ok(controls(html).every(tag => /\bdisabled=/.test(tag)));
  assert.match(html, /Draft orders cannot receive payments/);
});
test("Confirmed Bank order with remaining funds preserves entry and Submit", () => {
  assert.ok(controls(render({ status: "pending", is_draft_order: false })).every(tag => !/\bdisabled=/.test(tag)));
  assert.ok(controls(render({ status: "pending" }, 0)).every(tag => /\bdisabled=/.test(tag)), "settled orders remain disabled");
});
