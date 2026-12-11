# Operations

Configure receiving instructions and proof requirement once in native Settings → Bank transfer. Native Region/provider configuration remains required. Order detail shows Bank state only for Bank history; the plugin's Bank transfers page lists commitments and exposes proof review and receipt recording.

A receipt means the merchant has independently verified actual money in the receiving bank account. Recording it creates native financial records; it does not initiate a bank transaction. Use one stable idempotency key across retries for the same amount/reference, and a new key for a distinct partial receipt. After a response loss, retry before issuing another key. Preserve the dedicated signing secret across instances.

Disable provider/plugin for new use without deleting its module or historical records. Keep authenticated history and pending reconciliation available. Back up native financial records and the six Bank tables together. Restore/replay migrations on synthetic data before production. No automated reconciliation, schedules or payment terms are included.
