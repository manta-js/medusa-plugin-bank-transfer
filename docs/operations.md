# Operations

Configure receiving instructions and proof requirement once in native Settings → Bank transfer. Native Region/provider configuration remains required. Order detail shows Bank state only for Bank history; the plugin's Bank transfers page lists commitments and exposes proof review and receipt recording.

New receipts capture the existing native Bank Payment in the selected payment collection; they do not create a System Default payment or a new collection for each received transfer. If an Order has several eligible collections, choose the intended one. Distinct partial receipts create distinct native captures on that same payment. A normal native capture action also records offline receipt confirmation; it never sends or receives money through a bank API.

A receipt means the merchant has independently verified actual money in the receiving bank account. Recording it creates native financial records; it does not initiate a bank transaction. Use one stable idempotency key across retries for the same amount/reference, and a new key for a distinct partial receipt. After a response loss, retry before issuing another key. Preserve the dedicated signing secret across instances.

Disable provider/plugin for new use without deleting its module or historical records. Keep authenticated history and pending reconciliation available. Back up native financial records and the six Bank tables together. Restore/replay migrations on synthetic data before production. No automated reconciliation, schedules or payment terms are included.


### Commerce reconfiguration

If B2B Orders and durable attributions remain in the database, retain the
current authoritative merchant scope bridge when disabling or reconfiguring
Core. The standalone fallback is qualified for a genuinely Core-free
installation, not removal of attribution authority from existing B2B data.
Neither metadata inference nor cross-plugin schema introspection replaces that
bridge. No migration, reset or ledger rewrite is part of Admin segmentation.


## Proof and receipt actions

Open a transfer from the tracking table to inspect its details in a drawer.
View or download the private proof, then accept it or request a replacement.
These decisions do not capture funds. Use **Record received funds** only after
checking the bank account, with the amount, bank reference and target payment
collection. Full receipt hides the entry form; history remains visible.

Refunds are offline confirmations too: send the money back through the bank,
then record the native refund. Medusa does not initiate a bank transfer. Gross
captures bound further collection, so a refund does not ask the customer to pay
again. Bank totals and whole-Order totals remain distinct for mixed methods.

The capture guard also bounds direct native captures across an Order's payment
collections. It preserves the native Payment limit and prevents a legacy manual
receipt plus a new Bank capture from collecting the Order twice. Other Orders
without Bank history retain their native path.

For an interrupted receipt, retry the same idempotency key before creating a new
one. A persisted Capture is linked through `capture_id`; recovery repairs a
missing native Order transaction from the actual capture amount. Uncorrelated
captures require explicit merchant reconciliation, never an inferred recapture.
Preserve the receipt, collection, payment and capture identifiers for diagnosis.
