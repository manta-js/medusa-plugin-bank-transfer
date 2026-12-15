import { test } from "node:test";
import assert from "node:assert/strict";
import { bankTransferRow } from "../src/admin/lib/bank-transfer-row";
test("an order settled by another method does not invent received Bank funds", () => {
 assert.equal(bankTransferRow({totals:{captured:100,paid:100,remaining:0},bank_totals:{captured:0,refunded:0,paid:0,remaining:0}}).funds,"No funds due");
});
test("approved proof does not present unpaid funds as received", () => {
 const display=bankTransferRow({proof:{id:"proof"},status:"approved",totals:{paid:0,remaining:100},order:{email:"buyer@example.test"}});
 assert.equal(display.proof,"Approved");assert.equal(display.funds,"Awaiting funds");assert.equal(display.customer,"buyer@example.test");
});
test("native partial/full amounts and missing totals remain distinct", () => {
 assert.equal(bankTransferRow({totals:{paid:40,remaining:60}}).funds,"Partially received");
 assert.equal(bankTransferRow({totals:{paid:100,remaining:0}}).funds,"Received");
 assert.equal(bankTransferRow({totals:{}}).funds,"Unavailable");
 assert.equal(bankTransferRow({status:"approved"}).proof,"Not submitted");
});
test("canceled native order remains visible separately from proof and real funds", () => {
 const display=bankTransferRow({order:{status:"canceled"},proof:{id:"proof"},status:"approved",totals:{paid:40,remaining:60}});
 assert.equal(display.orderStatus,"Canceled");
 assert.equal(display.proof,"Approved");assert.equal(display.funds,"Partially received");
 assert.equal(bankTransferRow({order:{status:"pending"},totals:{paid:0,remaining:100}}).orderStatus,null);
});
test("refunded native funds are not presented as awaiting a new transfer", () => {
 assert.equal(bankTransferRow({totals:{captured:100,refunded:100,paid:0,remaining:100}}).funds,"Refunded");
 assert.equal(bankTransferRow({totals:{captured:100,refunded:30,paid:70,remaining:30}}).funds,"Partially refunded");
});
