# Manta Bank Transfer

[Coordinated Beta features and migration limits](docs/beta-1.md)

Independent offline bank transfer provider for Medusa2.23.1. Package candidate `@mantajs/bank-transfer@1.1.0-alpha.3` is local; public registry availability and final runtime qualification are unverified.

Choosing Bank transfer creates a native Bank payment authorization. Authorization means an offline payment commitment, not received funds. Customers receive merchant instructions and can upload private PDF/PNG/JPEG evidence. Merchants review evidence and record funds actually received as native payment captures. Uploading or accepting proof never captures payment. Partial receipts and retries use native amounts and durable idempotency keys.

Works without Manta Core, Documents or Company Payment Options. Optional Manta Company integration uses a structural checkout extension and a host access adapter; no Core import or mandatory peer is present. No payment terms, schedules, bank API or automatic reconciliation.

Start with the [documentation index](docs/index.md), [installation](docs/installation.md), [API](docs/api.md), [security](docs/security.md), and [compatibility](docs/compatibility.md). The compact native Order widget opens proof review and collection-linked receipt details. A host Dashboard can embed the same panel in Payments without a duplicate widget. Historical orders remain available after provider deactivation.

Development: `npm test`, `npm run typecheck`, `npm run lint`, `npm run build`. Build emits the Medusa plugin under `.medusa/server`; published files include compiled assets and public documentation only. This candidate has no registry publication receipt.

MIT. The standalone repository starts from the existing Medusa bank transfer implementation, without importing private monorepo history.
