import { test } from "node:test";
import assert from "node:assert/strict";
import { adminList, adminCompanyList } from "../src/lib/routes";
import { fixture } from "./fixtures";

test("merchant list pages committed submissions with filters applied before count", async () => {
  const { scope, service, tables, order } = fixture();
  tables.submissions.push(...Array.from({ length: 125 }, (_, i) => ({
    id: `submission_${i}`, order_id: `order_${i}`, customer_id: "alice",
    committed: i !== 124, status: i < 110 ? "pending" : "approved",
    settings: { enabled: true, instructions: "Synthetic", proof_required: false },
  })));
  service.listAndCountBankTransferSubmissions = async (filters: any, config: any) => {
    const matching = tables.submissions.filter((row) => Object.entries(filters).every(([key, value]) => row[key] === value)).reverse();
    return [matching.slice(config.skip, config.skip + config.take), matching.length];
  };
  const originalResolve = scope.resolve;
  scope.resolve = (key: string) => key === "query" ? {
    graph: async ({ filters }: any) => ({ data: filters.id.map((id: string) => ({ ...order, id })) }),
  } : originalResolve(key);
  let response: any;
  await adminList({ scope, query: { limit: "20", offset: "100", status: "pending" } } as any, { json: (body: any) => { response = body; } } as any);
  assert.equal(response.count, 110);
  assert.equal(response.limit, 20);
  assert.equal(response.offset, 100);
  assert.equal(response.bank_transfers.length, 10);
  assert.equal(response.bank_transfers[0].order.id, "order_9");
  assert.equal(response.bank_transfers[9].order.id, "order_0");
});

test("merchant pagination rejects invalid bounds and unknown filters", async () => {
  for (const query of [{ limit: "0" }, { limit: "101" }, { offset: "-1" }, { offset: "1.5" }, { status: "paid" }, { committed: "false" }, { context: "company" }, { context: "all" }]) {
    const { scope } = fixture();
    await assert.rejects(adminList({ scope, query } as any, {} as any), (error: any) => error.type === "invalid_data");
  }
});

test("merchant list defaults to a bounded page and returns the full committed count", async () => {
  const { scope, service, tables, order } = fixture();
  tables.submissions.push(...Array.from({ length: 125 }, (_, i) => ({
    id: `submission_${i}`, order_id: `order_${i}`, customer_id: "alice",
    committed: true, status: "pending",
    settings: { enabled: true, instructions: "Synthetic", proof_required: false },
  })));
  service.listAndCountBankTransferSubmissions = async (_filters: any, config: any) => [tables.submissions.slice(config.skip, config.skip + config.take), tables.submissions.length];
  const originalResolve = scope.resolve;
  scope.resolve = (key: string) => key === "query" ? {
    graph: async ({ filters }: any) => ({ data: filters.id.map((id: string) => ({ ...order, id })) }),
  } : originalResolve(key);
  let response: any;
  await adminList({ scope, query: {} } as any, { json: (body: any) => { response = body; } } as any);
  assert.equal(response.count, 125);
  assert.equal(response.limit, 20);
  assert.equal(response.offset, 0);
  assert.equal(response.bank_transfers.length, 20);
});

test("Company tracking fails closed without a host predicate before native list execution", async () => {
  const { scope } = fixture();
  await assert.rejects(adminCompanyList({ scope, query: {} } as any, {} as any), (error: any) => error.type === "not_allowed" || error.type === "forbidden");
});
test("Company predicate is passed into native count and page, never a post-page filter", async () => {
  const { scope, service } = fixture();
  const original = scope.resolve;
  scope.hasRegistration = (key: string) => key === "bankTransferAccess";
  scope.resolve = (key: string) => key === "bankTransferAccess" ? {merchantScope:{submissionFilter:()=>({order_id:{ $in: ["company_order"] }}),assertOrderScope:async()=>{}}} : original(key);
  let filters: any, config: any;
  service.listAndCountBankTransferSubmissions = async (f: any,c: any) => {filters=f;config=c;return [[],0];};
  let response: any;
  await adminCompanyList({scope,query:{status:"approved",limit:"20",offset:"40"}} as any,{json:(body:any)=>{response=body;}} as any);
  assert.deepEqual(filters.$and,[{order_id:{ $in:["company_order"] }}]);assert.equal(filters.status,"approved");assert.equal(config.skip,40);assert.equal(config.take,20);assert.equal(response.count,0);
});
