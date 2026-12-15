import test from "node:test";
import assert from "node:assert/strict";
import { MedusaError } from "@medusajs/framework/utils";
import { adminList, adminCompanyList, adminOrder, adminCompanyOrder, adminReview, adminCompanyReview, adminReceipt, adminCompanyReceipt, adminDownload, adminCompanyDownload } from "../src/lib/routes";
import { bankMerchantSubmissionFilter } from "../src/lib/access";
import { fixture } from "./fixtures";

test("Core present without the new host bridge fails closed for both segments", () => {
 for (const legacy of [false, true]) {
  const scope: any = { hasRegistration: (key: string) => key === "b2b_core" || (legacy && key === "bankTransferAccess"), resolve: () => ({merchantSubmissionFilter: () => ({})}) };
  for (const segment of ["personal", "company"] as const) assert.throws(() => bankMerchantSubmissionFilter(scope, segment), /scope adapter/);
 }
});
test("standalone normal tracking never resolves Core or a Company table", () => {
 const scope: any = { hasRegistration: () => false, resolve: () => { throw new Error("Unexpected integration resolution"); } };
 assert.deepEqual(bankMerchantSubmissionFilter(scope, "personal"), {});
 assert.throws(() => bankMerchantSubmissionFilter(scope, "company"), /scope adapter/);
});
test("empty trusted predicates fail closed rather than becoming an all-orders wildcard", () => {
 const scope: any = {hasRegistration:()=>true,resolve:()=>({merchantScope:{submissionFilter:()=>({}),assertOrderScope:async()=>{}}})};
 for (const segment of ["personal", "company"] as const) assert.throws(() => bankMerchantSubmissionFilter(scope,segment), /predicate is missing/);
});
test("opposite-scope detail, review, receipt and proof stop with 404 before data access or mutation", async () => {
 for (const [segment, handlers] of [["personal",[adminOrder,adminReview,adminReceipt,adminDownload]],["company",[adminCompanyOrder,adminCompanyReview,adminCompanyReceipt,adminCompanyDownload]]] as const) {
  const scope: any = {hasRegistration:(key:string)=>key === "bankTransferAccess",resolve:(key:string)=>{
   assert.equal(key,"bankTransferAccess");
   return {merchantScope:{submissionFilter:()=>({never:true}),assertOrderScope:async(input:any)=>{assert.deepEqual(input,{order_id:"opposite",segment});throw new MedusaError(MedusaError.Types.NOT_FOUND,"Bank order not found");}}};
  }};
  for (const handler of handlers) await assert.rejects(handler({scope,params:{order_id:"opposite",proof_id:"proof"},body:{}} as any,{} as any),(error:any)=>error.type === "not_found");
 }
});
test("route-owned segment reaches the predicate and never replaces an explicit order filter", async () => {
 for (const [segment,handler] of [["personal",adminList],["company",adminCompanyList]] as const) {
  const {scope,service}=fixture();const original=scope.resolve;
  scope.hasRegistration=(key:string)=>key === "bankTransferAccess";
  scope.resolve=(key:string)=>key === "bankTransferAccess"?{merchantScope:{submissionFilter:(actual:string)=>{assert.equal(actual,segment);return {order_id:{$in:["allowed"]}};},assertOrderScope:async()=>{}}}:original(key);
  service.listAndCountBankTransferSubmissions=async(filters:any)=>{assert.equal(filters.order_id,"narrow");assert.deepEqual(filters.$and,[{order_id:{$in:["allowed"]}}]);return [[],0];};
  let body:any;await handler({scope,query:{order_id:"narrow"}} as any,{json:(result:any)=>body=result} as any);assert.equal(body.count,0);
 }
});
