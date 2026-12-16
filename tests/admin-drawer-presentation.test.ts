import { strict as assert } from "node:assert";
import { test } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import i18n from "i18next";
import { initReactI18next } from "react-i18next";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import ts from "typescript";
// These native public exports receive build-time constants from the real Admin host.
// Provide inert test-only values before loading them; no SDK operation is invoked.
Object.assign(globalThis, { __BACKEND_URL__: "http://127.0.0.1:1", __AUTH_TYPE__: "session", __JWT_TOKEN_STORAGE_KEY__: "bank-date-ssr" });
const nativeRequire = createRequire(resolve("tests/admin-drawer-presentation.test.ts"));
const { useDate } = nativeRequire("@medusajs/dashboard/hooks") as typeof import("@medusajs/dashboard/hooks");
const { BankTransferDetails } = nativeRequire("../src/admin/components/bank-transfer-details") as typeof import("../src/admin/components/bank-transfer-details");

i18n.use(initReactI18next).init({ lng: "en", fallbackLng: "en", initAsync: false, resources: { en: { translation: {} }, fr: { translation: {} } } });
const createdAt = "2026-12-15T14:35:00Z";
function render(proofStatus = "approved", remaining = 20, collectionStatus = "authorized", closed = false) {
  return renderToStaticMarkup(createElement(BankTransferDetails, {
    orderId: "order_1",
    resource: {
      loading: false, error: "", refresh: async () => {},
      detail: {
        order: { id: "order_1", display_id: 43, status: closed ? "canceled" : "pending", currency_code: "eur" },
        proofs: [{ id: "proof_1", filename: "proof.pdf" }],
        bank_transfer: {
          receipts: [{ id: "receipt_1", amount: 20, status: "recorded", created_at: createdAt }],
          order_id: "order_1", status: proofStatus, proof: { id: "proof_1" }, committed: true,
          totals: { total: 40, paid: 20, captured: 20, remaining, currency_code: "eur" },
          payment_collections: [{ id: "paycol_1", status: collectionStatus, amount: 40, captured_amount: 20, payments: [{ provider_id: "pp_bank-transfer_bank" }] }],
        },
      },
    },
  }));
}
function badge(html: string, label: string, color: string) {
  assert.match(html, new RegExp(`bg-ui-tag-${color}-icon[^]*?</div>${label}</span>`));
}
test("Bank detail distinguishes approved proof, partial funds and authorization with native status badges", () => {
  const html = render();
  badge(html, "Approved", "green"); badge(html, "Partially received", "orange"); badge(html, "Authorized", "orange");
  assert.doesNotMatch(html, />authorized</);
  badge(render("rejected", 0, "completed"), "Rejected", "red");
  badge(render("rejected", 0, "completed"), "Received", "green");
  badge(render("rejected", 0, "completed"), "Completed", "green");
});
test("Bank proof review groups the labeled reason and separates wrapping actions; canceled orders keep actions hidden", () => {
  const html = render();
  assert.match(html, /flex flex-col gap-4[^>]*data-bank-proof-review-form/);
  assert.match(html, /<label[^>]*for="bank-review-order_1"[^]*?<textarea[^>]*id="bank-review-order_1"[^>]*maxLength="1000"/i);
  assert.match(html, /flex flex-wrap items-center gap-2[^]*?Accept proof[^]*?Request new proof/);
  assert.match(html, /Accepting proof does not mark any payment as received/);
  const canceled = render("approved", 20, "authorized", true);
  assert.doesNotMatch(canceled, /data-bank-proof-review-form|Accept proof|Request new proof/);
});


test("Bank receipt history uses the public native locale formatter with time in English and French", async () => {
  function NativeDate() { return createElement("p", {}, useDate().getFullDate({ date: createdAt, includeTime: true })); }
  for (const language of ["en", "fr"]) {
    await i18n.changeLanguage(language);
    const expected = renderToStaticMarkup(createElement(NativeDate)).replace(/^<p>|<\/p>$/g, "");
    assert.ok(render().includes(expected), `Bank history must render exactly the native ${language} date and time`);
    assert.doesNotMatch(expected, /12\/15|15\/12/);
  }
  await i18n.changeLanguage("en");
});
test("Bank list and history both consume public useDate with their native date-only and date-time contracts", () => {
  const calls = (file: string) => {
    const source = ts.createSourceFile(file, readFileSync(resolve("tests", file), "utf8"), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
    const dates: ts.CallExpression[] = [];
    function visit(node: ts.Node) { if (ts.isCallExpression(node) && node.expression.getText(source) === "getFullDate") dates.push(node); ts.forEachChild(node, visit); }
    visit(source);
    assert.ok(source.statements.some(statement => ts.isImportDeclaration(statement) && statement.moduleSpecifier.getText(source) === '"@medusajs/dashboard/hooks"' && statement.importClause?.getText(source).includes("useDate")));
    assert.doesNotMatch(source.text, /toLocaleDateString/);
    return dates.map(call => call.arguments[0].getText(source));
  };
  assert.deepEqual(calls("../src/admin/components/bank-transfers.tsx"), ["{ date: getValue() }"]);
  assert.deepEqual(calls("../src/admin/components/bank-transfer-details.tsx"), ["{ date: item.created_at, includeTime: true }"]);
});
