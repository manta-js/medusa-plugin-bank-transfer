import { test } from "node:test";
import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import GenericBankTransfers from "../src/admin/routes/bank-transfers/page";
import CompanyBankTransfers from "../src/admin/routes/b2b/bank-transfers/page";
import { BankTransfers } from "../src/ui";
test("canonical and explicitly integrated generic Bank UI both render native tracking", () => {
 for (const component of [GenericBankTransfers, CompanyBankTransfers, BankTransfers]) {
  const html = renderToString(createElement(MemoryRouter, null, createElement(component)));
  assert.match(html, /data-bank-transfers-admin/);
  assert.match(html, /Bank transfers/);
 }
});
