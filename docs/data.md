# Data and migrations

Six models belong to the standalone Bank module: BankTransferSetting (merchant settings), BankTransferProof (private bytes/digest), BankTransferSubmission (Order commitment/snapshot/review), BankTransferIntent (cart-to-Order binding), BankTransferReceipt (native funds retry identity) and BankTransferCheckout (optional Company lifecycle retry/compensation).

Native Order/Cart/Payment records remain authoritative. Proofs contain immutable commercial digests and can move from cart to the resulting Order. A first post-order proof is allowed; replacement after commitment requires merchant rejection. Instruction/proof requirements are snapshotted for the accepted purchase, so later settings edits do not rewrite history.

The original Migration20261028180000 is preserved. Migration20261028180002BankTransfer replays its additive setup under a distinct name for hosts whose shared migration ledger previously collided. Migration20261211161500BankCheckout adds the sixth table; its down is non-destructive. Migration discovery tests cover the actual native model loader and the shared-ledger collision. PostgreSQL execution and upgrade acceptance remain release gates.

No new policy accepts payment terms. Historical snapshots with the legacy paid-only release flag are read as release=funds, preserving their stricter historical fulfillment rule.
