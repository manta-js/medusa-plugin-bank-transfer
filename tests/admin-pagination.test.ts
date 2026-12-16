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


test("exact order-number search intersects merchant scope before count and page", async () => {
  for (const q of ["43", "#43"]) {
    const { scope, service, order } = fixture();
    const original = scope.resolve;
    scope.hasRegistration = (key: string) => key === "bankTransferAccess";
    const seen: any[] = [];
    scope.resolve = (key: string) => key === "bankTransferAccess" ? { merchantScope: { submissionFilter: () => ({ order_id: { $in: ["company_order"] } }), assertOrderScope: async () => {} } } : key === "query" ? {
      graph: async (request: any) => {
        seen.push(request);
        if (request.filters.display_id) return { data: [{ id: "foreign_order" }] };
        return { data: request.filters.id.map((id: string) => ({ ...order, id })) };
      },
    } : original(key);
    service.listAndCountBankTransferSubmissions = async (filters: any, config: any) => {
      assert.deepEqual(filters.$and, [{ order_id: { $in: ["company_order"] } }, { order_id: { $in: ["foreign_order"] } }]);
      assert.equal(filters.committed, true);
      assert.equal(filters.status, "approved");
      assert.equal(config.skip, 20);
      assert.equal(config.take, 20);
      assert.deepEqual(config.order, { status: "ASC", id: "DESC" });
      return [[], 0];
    };
    let body: any;
    await adminCompanyList({ scope, query: { q, status: "approved", order: "status", offset: "20" } } as any, { json: (data: any) => { body = data; } } as any);
    assert.equal(body.count, 0);
    assert.equal(body.bank_transfers.length, 0);
    assert.deepEqual(seen[0], { entity: "order", fields: ["id"], filters: { display_id: 43 }, pagination: { take: 2 } });
  }
});

test("order-number search preserves an explicit order filter and full count across pages", async () => {
  const { scope, service, order } = fixture();
  const original = scope.resolve;
  scope.resolve = (key: string) => key === "query" ? { graph: async (request: any) => request.filters.display_id ? { data: [{ id: "order_43" }] } : { data: request.filters.id.map((id: string) => ({ ...order, id })) } } : original(key);
  service.listAndCountBankTransferSubmissions = async (filters: any, config: any) => {
    assert.equal(filters.order_id, "order_43");
    assert.deepEqual(filters.$and, [{ order_id: { $in: ["order_43"] } }]);
    assert.deepEqual(config.order, { created_at: "ASC", id: "DESC" });
    return [config.skip ? [] : [{ order_id: "order_43", created_at: "2026-12-15T00:00:00.000Z" }], 1];
  };
  for (const offset of ["0", "20"]) {
    let body: any;
    await adminList({ scope, query: { q: "43", order_id: "order_43", order: "created_at", offset } } as any, { json: (data: any) => { body = data; } } as any);
    assert.equal(body.count, 1);
    assert.equal(body.bank_transfers.length, offset === "0" ? 1 : 0);
    if (offset === "0") assert.equal(body.bank_transfers[0].created_at, "2026-12-15T00:00:00.000Z");
  }
});

test("order-number search validates input and refuses ambiguous native numbers", async () => {
  for (const query of [{ q: "customer@example.test" }, { q: "-1" }, { q: "0" }, { q: "1.5" }, { q: "9007199254740992" }, { q: "#" }, { order: "total" }, { order: "status;drop" }]) {
    const { scope } = fixture();
    await assert.rejects(adminList({ scope, query } as any, {} as any), (error: any) => error.type === "invalid_data");
  }
  const { scope, service } = fixture();
  const original = scope.resolve;
  scope.resolve = (key: string) => key === "query" ? { graph: async () => ({ data: [{ id: "one" }, { id: "two" }] }) } : original(key);
  service.listAndCountBankTransferSubmissions = async () => { throw new Error("Count must not run for an ambiguous number"); };
  await assert.rejects(adminList({ scope, query: { q: "43" } } as any, {} as any), /ambiguous/);
});

test("Company search still fails closed before lookup without a host scope predicate", async () => {
  const { scope } = fixture();
  const original = scope.resolve;
  scope.resolve = (key: string) => { assert.notEqual(key, "query", "No native lookup before Company scope validation"); return original(key); };
  await assert.rejects(adminCompanyList({ scope, query: { q: "43" } } as any, {} as any), (error: any) => error.type === "not_allowed" || error.type === "forbidden");
});
