# API

## Storefront API shared by B2C/B2B

All Store Bank endpoints require authenticated customer session/bearer and standard publishable key. Company reads/proofs use the same paths; authorization comes from the current host access adapter, never a browser-only Company ID. Company payment-session creation uses the Core Company gateway.

- GET `/store/bank-transfer-settings`: `{bank_transfer_settings,bank_transfer_capability:{registered,enabled,configured,available,provider_ids}}`. Native GET `/store/payment-providers?region_id=...` filters Bank by real current native provider/settings/region state. Checkout selects Bank only if returned for cart region.
- POST `/store/bank-transfers/carts/:cart_id/payment-session`, body `{provider_id:"pp_bank-transfer_bank"}`: B2C only, returns `{session,cart}`; validates native customer ownership, real provider enablement and Region link, and signs server receiving instructions. A persisted Company binding or Company metadata is refused, including after editable metadata is removed. Use POST `/store/b2b/companies/:company_id/carts/:cart_id/payment-sessions` for Company checkout.
- Native POST `/store/payment-collections/:id/payment-sessions` is also protected for bank IDs; bank context is generated server-side from current cart. Core 1.1.0-alpha.3 additionally fences Company native payment methods using its durable pre-PSP authorization. Other standalone personal payment providers retain native behavior.
- GET `/store/bank-transfers/carts/:cart_id` and `/orders/:order_id`: snapshots, private proof metadata and native paid/remaining state. Historical reads remain available after deactivation.
- POST same resource `/proof`, body `{filename,content_base64}`: PDF/PNG/JPEG max5MiB checked by bytes; return `{proof}` metadata. Never capture. Current active provider required. First post-order proof is allowed; replacement after commitment requires merchant rejection.
- GET same resource `/proof/:proof_id/download`: authenticated private bytes scoped to BOTH resource and proof ID, with current access revalidation and no-store/nosniff headers.

B2C completes through native POST `/store/carts/:id/complete` intercepted by standalone Bank workflow. B2B continues existing Core completion endpoint; host checkout lifecycle below is required for bank selection. Do not call the B2C completion API for a Company cart.


## Merchant collection and native widget

GET `/admin/bank-transfers?limit=20&offset=0` returns `{bank_transfers,count,limit,offset}`. Default limit is20, maximum100; offset is a nonnegative safe integer. Optional `status=pending|approved|rejected` and exact `order_id` filters are applied to committed submissions before the native count and page query. Ordering is creation date descending, then ID descending. Unknown query parameters and invalid bounds are refused. Each page projects only its orders. Existing merchant authentication and unscoped Order read permission remain required.

The Admin collection uses native pagination controls. It reloads the current page after review/receipt and returns to the last existing page when a refresh finds that page empty. List pagination never records funds or changes proof state.

## Merchant/native widget

GET `/admin/bank-transfers/orders/:order_id`; `/proof/:proof_id/download`; POST `/review` `{action:"approve"|"reject",reason?}`; POST `/receipts` `{amount:string|number,reference,idempotency_key,payment_collection_id?,capture_id?}`.

Receipt records ONLY merchant-confirmed funds by capturing the existing Bank Payment on its native collection. `payment_collection_id` is required when the choice is ambiguous and always persisted on the receipt. `capture_id` is an explicit reconciliation reference to an actual matching native capture, not permission to fabricate one. Receipt retries use a per-order idempotency key. Identical replay returns existing receipt; changed amount/reference rejects; partial receipts supported. Proof approval does not capture. Historical merchant receipt remains allowed when provider disabled. No schedules/terms.

Native widget zone `order.details.after` uses the normal Admin API for a native personal Order and the B2B API on the host’s `/b2b/orders/:id` detail. React component `OrderBankTransfer({orderId:string,companyContext?:boolean})` also exported from `src/admin/widgets/order-bank-transfer.tsx` for build-time optional host UI integration; it must not be imported by backend. Bank state null hides widget. Historical Bank state keeps it visible when disabled.

## Company-only merchant tracking

Merchant routes fix the commerce segment on the server:

- `/admin/bank-transfers` and its `/orders/:order_id` detail, review, receipt and proof-download routes expose only non-B2B Orders.
- `/admin/b2b/bank-transfers` has the same routes and operations for attributed Company Orders only. The optional native facade is `/app/b2b/bank-transfers`; the generic personal facade remains `/app/bank-transfers`.
- `context=company` and `context=all` are no longer accepted query parameters. Neither search parameters nor editable Order metadata can widen either API.

An optional `bankTransferAccess.merchantScope` supplies `submissionFilter(segment)` and `assertOrderScope({order_id,segment})`, with segment `personal` or `company`. The predicate is applied before native count/pagination and is combined with the requested status/order filters. The guard runs before detail reads, private proof access or financial actions; opposite-scope resources return 404. The deprecated `merchantSubmissionFilter()` does not authorize either new segment.

Standalone Medusa without Core needs no adapter or Core tables for normal tracking. B2B tracking refuses without the current adapter. When Core is registered, both routes refuse if the new merchant scope bridge is missing. The Core bridge excludes live contexts and durable Company placements from the personal segment; Company tracking requires actual live attribution plus the current merchant portfolio. An incomplete placement is hidden in both segments until attribution commits. Native drafts and deleted Orders are excluded in the composed bridge.

The tracking table shows review of evidence separately from actual native funds:
expected, received and remaining. Approval of a proof never makes its funds
column show received. The existing detail review and receipt actions remain the
same financial operations.

The read-only `totals` projection also exposes `captured` and `refunded` native
facts. Existing `paid` remains net received (captures minus refunds, floored at
zero); `remaining` is the outstanding Order amount after gross captures, floored at zero; a refund does not reopen collection. These additive fields do not
change receipt creation, release policies or fulfillment authorization. The
tracking table distinguishes full/partial refunds from awaiting funds and keeps
native Order cancellation separate from evidence review and received amounts.

The Admin tracking collection uses the public Medusa UI DataTable, with native
pagination and a Toolbar/FilterBar. **Add filter → Review status** opens the
native radio editor; clearing the filter restores the unfiltered server list.
Changing a page or filter clears the selected detail. No local page-only filter is used. Tracking segmentation does not change native payment creation or capture.

When reconfiguring or disabling Core on a database that retains B2B commerce,
keep an authoritative `merchantScope` bridge while those Orders and attributions
remain. Standalone qualification means an actual installation without Core,
its adapter or its data. The generic plugin does not inspect another plugin's
schema or infer durable Company attribution from editable metadata.


New native Bank sessions authorize as an offline payment commitment. Native
captures and refunds retain their normal financial records, event lifecycle and
merchant permissions. Uploading or accepting a proof never creates a capture.
New receipts return Bank provider payments, not `pp_system_default`. Historical
manual payments retain their original provider and are identified only by their
persisted Bank receipt link.

The read projection exposes native `payment_collections` and public `receipts`
with collection/payment/capture identifiers. It omits PSP data, checkout context,
receipt retry keys and merchant audit identities from the shared buyer-facing
projection. Collection ownership and currency are revalidated before mutation.
