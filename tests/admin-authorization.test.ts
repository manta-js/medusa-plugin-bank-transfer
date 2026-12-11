import { test, mock } from "node:test";
import assert from "node:assert/strict";
import { MedusaModule } from "@medusajs/framework/modules-sdk";
import { authorizeBankAdmin } from "../src/lib/authorize-admin";
test("Bank receipt policy needs both order update and capture create and rejects delegated scope", async () => {
  mock.method(MedusaModule, "isInstalled", () => true);
  try {
    const guard = authorizeBankAdmin([
      { resource: "order", operation: "update" },
      { resource: "capture", operation: "create" },
    ]);
    const request: any = {
      auth_context: { actor_type: "user", actor_id: "merchant" },
      rbac_context: { role_ids: ["role_a"], permissions: ["order:update"] },
    };
    await assert.rejects(
      guard(request, {} as any, () => {}),
      /Insufficient|Forbidden/,
    );
    request.rbac_context.permissions = ["order:update", "capture:create"];
    let called = false;
    await guard(request, {} as any, () => {
      called = true;
    });
    assert.equal(called, true);
    request.rbac_context.scope = { id: "delegated" };
    await assert.rejects(
      guard(request, {} as any, () => {}),
      /unscoped/,
    );
  } finally {
    mock.restoreAll();
  }
});
test("Bank admin cannot use customer authentication even when RBAC disabled", async () => {
  mock.method(MedusaModule, "isInstalled", () => false);
  try {
    await assert.rejects(
      authorizeBankAdmin({ resource: "order", operation: "read" })(
        {
          auth_context: { actor_type: "customer", actor_id: "customer" },
        } as any,
        {} as any,
        () => {},
      ),
      /Merchant/,
    );
  } finally {
    mock.restoreAll();
  }
});

test("native secret API-key merchant remains supported when RBAC is disabled", async () => {
  mock.method(MedusaModule, "isInstalled", () => false);
  try {
    let passed = false;
    await authorizeBankAdmin({ resource: "store", operation: "read" })(
      {
        auth_context: { actor_type: "api-key", actor_id: "apk_synthetic" },
      } as any,
      {} as any,
      () => {
        passed = true;
      },
    );
    assert.equal(passed, true);
  } finally {
    mock.restoreAll();
  }
});
