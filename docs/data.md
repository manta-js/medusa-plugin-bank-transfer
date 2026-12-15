# Data and migrations

Six models belong to the standalone Bank module: BankTransferSetting (merchant settings), BankTransferProof (private bytes/digest), BankTransferSubmission (Order commitment/snapshot/review), BankTransferIntent (cart-to-Order binding), BankTransferReceipt (native funds retry identity) and BankTransferCheckout (optional Company lifecycle retry/compensation).

Native Order/Cart/Payment records remain authoritative. Proofs contain immutable commercial digests and can move from cart to the resulting Order. A first post-order proof is allowed; replacement after commitment requires merchant rejection. Instruction/proof requirements are snapshotted for the accepted purchase, so later settings edits do not rewrite history.

The original Migration20261028180000 is preserved. Migration20261028180002BankTransfer replays its additive setup under a distinct name for hosts whose shared migration ledger previously collided. Migration20261211161500BankCheckout adds the sixth table; its down is non-destructive. Migration20261213033000BankSelection adds nullable server payment_selection to BankTransferCheckout; old receipts keep null. The tuple is persisted before session creation and is not browser authority. Migration discovery tests cover the actual native model loader and the shared-ledger collision. PostgreSQL execution and upgrade acceptance remain release gates.

No new policy accepts payment terms. Historical snapshots with the legacy paid-only release flag are read as release=funds, preserving their stricter historical fulfillment rule.

The unpublished candidate now fingerprints shipping option/price/provider-data tuples rather than transient native shipping-row IDs. Repeating Review with the same options and fees preserves a newly uploaded proof; changing currency, total, product quantities/prices, addresses, shipping choices or fees invalidates it. Provider payloads retain every JSON field: object keys are canonicalized recursively, array order is preserved, and any payload change invalidates the proof conservatively. Custom methods without an option also bind their name; absent and null option IDs normalize to null. Multiple shipping tuples retain their multiplicity and individual prices. No stored proof hash is silently rewritten. Proofs pending from an earlier internal candidate can require a new upload after this fingerprint change; committed historical Order snapshots and authorized reads remain preserved. This is not a published upgrade or migration contract.


## Native collection-linked receipts

New receipts retain `payment_collection_id`, `payment_id` and `capture_id`.
Several receipts can therefore reference one collection and payment while each
identifies its own native partial capture. The Order remains a navigation and
ownership link, not a replacement for the collection reference.

`Migration20261215163000BankReceiptCapture` adds nullable capture identity and
capture-baseline fields, with an active-capture uniqueness constraint. Existing
manual-provider receipts and their native financial records remain unchanged;
no provider IDs or captured amounts are rewritten. The migration's down path is
non-destructive. Upgrade and reconciliation checks use an isolated native host.
