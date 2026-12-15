import { test } from "node:test";
import assert from "node:assert/strict";
import { bankReviewStatus } from "../src/admin/lib/bank-table-state";

test("adding and clearing a native radio filter preserves the editor without sending null to the API", () => {
  assert.equal(bankReviewStatus({}),"all");
  assert.equal(bankReviewStatus({status:null}),"all");
  assert.equal(bankReviewStatus({status:"approved"}),"approved");
  assert.equal(bankReviewStatus({}),"all");
});
test("only native review statuses become server filters", () => {
  for(const status of ["pending","approved","rejected"])assert.equal(bankReviewStatus({status}),status);
  for(const status of ["paid","received",[],["approved"],false,undefined])assert.equal(bankReviewStatus({status}),"all");
});
