import { strict as assert } from "node:assert";
import { test } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { BankTransferDetails } from "../src/admin/components/bank-transfer-details";

function render(proofStatus = "approved", remaining = 20, collectionStatus = "authorized", closed = false) {
  return renderToStaticMarkup(createElement(BankTransferDetails, {
    orderId: "order_1",
    resource: {
      loading: false, error: "", refresh: async () => {},
      detail: {
        order: { id: "order_1", display_id: 43, status: closed ? "canceled" : "pending", currency_code: "eur" },
        proofs: [{ id: "proof_1", filename: "proof.pdf" }],
        bank_transfer: {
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
