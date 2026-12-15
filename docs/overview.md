# Overview

Independent offline bank transfer provider for Medusa2.23.1. Package candidate `@mantajs/bank-transfer@1.1.0-alpha.3` is local; public registry availability and final runtime qualification are unverified.

Choosing Bank transfer creates a native Bank payment authorization. Authorization means an offline payment commitment, not received funds. Customers receive merchant instructions and can upload private PDF/PNG/JPEG evidence. Merchants review evidence and record funds actually received as native payment captures. Uploading or accepting proof never captures payment. Partial receipts and retries use native amounts and durable idempotency keys.

Works without Manta Core, Documents or Company Payment Options. Optional Manta Company integration uses a structural checkout extension and a host access adapter; no Core import or mandatory peer is present. No payment terms, schedules, bank API or automatic reconciliation.


Native authority owns payment collections, captures, refunds and Order totals. Bank owns receiving instruction snapshots, private proof, review and receipt retry records. Historical evidence is not erased when new checkout use is disabled.
