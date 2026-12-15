import { test, mock } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fixture } from "./fixtures";
import { prepareBankSubmission, completeBankSubmission } from "../src/lib/bank-transfer";
import { recordBankReceipt } from "../src/lib/receipts";
import { linkBankReceiptCapture } from "../src/lib/receipt-capture-context";
const nativeRequire=createRequire(__filename);
const capture=nativeRequire(join(dirname(nativeRequire.resolve("@medusajs/core-flows")),"payment/workflows/capture-payment.js"));
async function setup(crash:boolean|string=false,legacy=false){
 const f=fixture();
 await prepareBankSubmission(f.scope,{order_id:"order",customer_id:"alice",providers:["pp_bank-transfer_bank"]});await completeBankSubmission(f.scope,"order");
 const payment={id:"pay_bank",provider_id:"pp_bank-transfer_bank",amount:100,captures:[] as any[],refunds:[]};
 const collection={id:"pc_bank",amount:100,currency_code:"eur",status:"authorized",payments:legacy?[]:[payment],payment_sessions:[{id:"ps_bank",status:legacy?"pending_authorization":"authorized",provider_id:"pp_bank-transfer_bank"}]};f.order.payment_collections=[collection];
 let calls=0,authorizations=0,fail=crash;const transactions:any[]=[];const resolve=f.scope.resolve;
 f.scope.resolve=(n:string)=>n==="order"?{listOrderTransactions:async(q:any)=>transactions.filter(t=>t.reference_id===q.reference_id),addOrderTransactions:async(t:any[])=>{transactions.push(...t);return t;}}:n==="payment"?{...resolve(n),listCaptures:async(q:any)=>payment.captures.filter(c=>c.id===q.id),authorizePaymentSession:async(id:string)=>{assert.equal(id,"ps_bank");authorizations++;collection.payments.push(payment);return payment;}}:resolve(n);
 mock.method(capture,"capturePaymentWorkflow",()=>({run:async({input}:any)=>{calls++;assert.equal(input.payment_id,payment.id);const c={id:`cap_${calls}`,amount:input.amount};payment.captures.push(c);await linkBankReceiptCapture(c.id);if(fail==="before-persist"){fail=false;payment.captures.splice(payment.captures.indexOf(c),1);throw Error("Native persistence failed after provider correlation");}if(fail){fail=false;throw Error("Crash after native capture/correlation before Order transaction");}return{result:payment};}}));
 return{...f,payment,collection,transactions,counts:()=>({calls,authorizations})};
}
const request={order_id:"order",actor_id:"merchant",amount:"40",reference:"statement-1",idempotency_key:"receipt-1"};
test("same collection hosts partial receipts; exact replay and crash recovery never capture twice",async()=>{const f=await setup(true);try{
 await assert.rejects(recordBankReceipt(f.scope,request),/Crash/);assert.equal(f.tables.receipts[0].status,"pending");
 const first=await recordBankReceipt(f.scope,request);assert.equal(first.receipt.capture_id,"cap_1");assert.equal(first.bank_transfer?.totals.remaining,60);assert.equal(f.transactions.length,1);
 await recordBankReceipt(f.scope,request);assert.equal(f.counts().calls,1);
 await assert.rejects(recordBankReceipt(f.scope,{...request,capture_id:"other_native_capture"}),/reused/);
 await assert.rejects(recordBankReceipt(f.scope,{...request,amount:"41"}),/reused/);
 await assert.rejects(recordBankReceipt(f.scope,{...request,idempotency_key:"too-much",amount:"61"}),/exceeds/);
 const second=await recordBankReceipt(f.scope,{...request,idempotency_key:"receipt-2",amount:"60"});assert.equal(second.bank_transfer?.totals.remaining,0);assert.equal(f.order.payment_collections.length,1);assert.equal(second.receipt.payment_collection_id,first.receipt.payment_collection_id);assert.notEqual(second.receipt.capture_id,first.receipt.capture_id);assert.equal(f.transactions.length,2);
}finally{mock.restoreAll();}});
test("legacy pending Bank is authorized in place, provider never rewritten",async()=>{const f=await setup(false,true);try{const result=await recordBankReceipt(f.scope,request);assert.deepEqual(f.counts(),{calls:1,authorizations:1});assert.equal(result.receipt.payment_id,"pay_bank");assert.equal(f.payment.provider_id,"pp_bank-transfer_bank");}finally{mock.restoreAll();}});
test("collection must belong to order and ambiguous targets require explicit selection",async()=>{const f=await setup();try{
 f.order.payment_collections.push({...f.collection,id:"pc_other",payments:[{...f.payment,id:"pay_other"}]});await assert.rejects(recordBankReceipt(f.scope,request),/Select/);await assert.rejects(recordBankReceipt(f.scope,{...request,payment_collection_id:"foreign"}),/does not belong/);assert.equal(f.counts().calls,0);await recordBankReceipt(f.scope,{...request,payment_collection_id:"pc_bank"});assert.equal(f.counts().calls,1);
}finally{mock.restoreAll();}});
test("unlinked native capture after interrupted reservation refuses uncertain recapture",async()=>{const f=await setup();try{
 await f.service.createBankTransferReceipts({...request,request_key:"order:receipt-1",status:"pending",payment_collection_id:"pc_bank",payment_id:"pay_bank",capture_baseline:{ids:[]}});f.payment.captures.push({id:"unlinked",amount:40});await assert.rejects(recordBankReceipt(f.scope,request),/reconcile/);assert.equal(f.counts().calls,0);
}finally{mock.restoreAll();}});

test("merchant explicitly reconciles an unlinked native capture once, without another capture",async()=>{const f=await setup();try{
 f.payment.captures.push({id:"already_received",amount:40});
 const result=await recordBankReceipt(f.scope,{...request,capture_id:"already_received"});assert.equal(result.receipt.capture_id,"already_received");assert.equal(result.receipt.status,"recorded");assert.equal(f.counts().calls,0);
 await assert.rejects(recordBankReceipt(f.scope,{...request,idempotency_key:"duplicate",capture_id:"already_received"}),/already linked/);
 await assert.rejects(recordBankReceipt(f.scope,{...request,idempotency_key:"foreign",capture_id:"foreign"}),/does not belong/);
}finally{mock.restoreAll();}});

test("merchant can replace a pending pointer whose native Capture never persisted, using an explicit existing matching capture",async()=>{const f=await setup("before-persist");try{
 await assert.rejects(recordBankReceipt(f.scope,request),/Native persistence failed/);assert.equal(f.tables.receipts[0].capture_id,"cap_1");assert.equal(f.payment.captures.length,0);
 await assert.rejects(recordBankReceipt(f.scope,request),/reconcile/);
 f.payment.captures.push({id:"actual_native_receipt",amount:40});
 const result=await recordBankReceipt(f.scope,{...request,capture_id:"actual_native_receipt"});assert.equal(result.receipt.capture_id,"actual_native_receipt");assert.equal(result.receipt.status,"recorded");assert.equal(f.counts().calls,1);
}finally{mock.restoreAll();}});
test("a pending pointer to a still-existing Capture cannot be replaced",async()=>{const f=await setup(true);try{
 await assert.rejects(recordBankReceipt(f.scope,request),/Crash/);f.payment.captures.push({id:"other_capture",amount:40});
 await assert.rejects(recordBankReceipt(f.scope,{...request,capture_id:"other_capture"}),/does not belong/);assert.equal(f.tables.receipts[0].capture_id,"cap_1");assert.equal(f.counts().calls,1);
}finally{mock.restoreAll();}});
