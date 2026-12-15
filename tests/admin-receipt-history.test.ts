import assert from "node:assert/strict";
import { test } from "node:test";
import { bankReceiptHistory, collectionReceiptLimit } from "../src/admin/lib/bank-receipt-history";
import { bankTransferRow } from "../src/admin/lib/bank-transfer-row";
test("Bank history includes direct native captures once and excludes Stripe", () => {
 const state={receipts:[{id:"r1",payment_id:"bank",capture_id:"cap1",amount:30}],payment_collections:[{id:"pc",currency_code:"eur",payments:[{id:"bank",provider_id:"pp_bank-transfer_default",captures:[{id:"cap1",amount:30},{id:"cap2",amount:70}]},{id:"stripe",provider_id:"pp_stripe_stripe",captures:[{id:"stripe_cap",amount:20}]}]}]};
 const rows=bankReceiptHistory(state);assert.equal(rows.length,2);assert.equal(rows.find(row=>row.capture_id==="cap2")?.payment_collection_id,"pc");assert.equal(rows.find(row=>row.capture_id==="cap2")?.reference,null);assert.ok(!rows.some(row=>row.capture_id==="stripe_cap"));
});
test("one legacy receipt linked to a single native payment does not duplicate its capture",()=>{assert.equal(bankReceiptHistory({receipts:[{id:"r",payment_id:"p",amount:20}],payment_collections:[{id:"pc",payments:[{id:"p",provider_id:"pp_bank-transfer_default",captures:[{id:"c",amount:20}]}]}]}).length,1);});
test("Bank financial badges never count another provider's received funds",()=>{assert.equal(bankTransferRow({totals:{paid:50,remaining:50,captured:50,refunded:0},bank_totals:{paid:0,remaining:50,captured:0,refunded:0}}).funds,"Awaiting funds");});
test("receipt inputs are bounded by the selected collection and currency precision",()=>{assert.equal(collectionReceiptLimit(200,{amount:100,captured_amount:0},"eur"),"100.00");assert.equal(collectionReceiptLimit(100,{amount:100,captured_amount:30},"eur"),"70.00");assert.equal(collectionReceiptLimit(100,{amount:100.01,captured_amount:99.99},"eur"),"0.02");assert.equal(collectionReceiptLimit(50,{amount:100,captured_amount:0},"eur"),"50.00");});
