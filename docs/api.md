# API

## Storefront API shared by B2C/B2B

All Store Bank endpoints require authenticated customer session/bearer and standard publishable key. Company reads/proofs use the same paths; authorization comes from the current host access adapter, never a browser-only Company ID. Company payment-session creation uses the Core Company gateway.

- GET `/store/bank-transfer-settings`: `{bank_transfer_settings,bank_transfer_capability:{registered,enabled,configured,available,provider_ids}}`. Native GET `/store/payment-providers?region_id=...` filters Bank by real current native provider/settings/region state. Checkout selects Bank only if returned for cart region.
- POST `/store/bank-transfers/carts/:cart_id/payment-session`, body `{provider_id:"pp_bank-transfer_bank"}`: B2C only, returns `{session,cart}`; validates native customer ownership, real provider enablement and Region link, and signs server receiving instructions. A persisted Company binding or Company metadata is refused, including after editable metadata is removed. Use POST `/store/b2b/companies/:company_id/carts/:cart_id/payment-sessions` for Company checkout.
- Native POST `/store/payment-collections/:id/payment-sessions` is also protected for bank IDs; bank context is generated server-side from current cart. Core 1.1.0-beta.1 additionally fences Company native payment methods using its durable pre-PSP authorization. Other standalone personal payment providers retain native behavior.
- GET `/store/bank-transfers/carts/:cart_id` and `/orders/:order_id`: snapshots, private proof metadata and native paid/remaining state. Historical reads remain available after deactivation.
- POST same resource `/proof`, body `{filename,content_base64}`: PDF/PNG/JPEG max5MiB checked by bytes; return `{proof}` metadata. Never capture. Current active provider required. First post-order proof is allowed; replacement after commitment requires merchant rejection.
- GET same resource `/proof/:proof_id/download`: authenticated private bytes scoped to BOTH resource and proof ID, with current access revalidation and no-store/nosniff headers.

B2C completes through native POST `/store/carts/:id/complete` intercepted by standalone Bank workflow. B2B continues existing Core completion endpoint; host checkout lifecycle below is required for bank selection. Do not call the B2C completion API for a Company cart.


## Merchant collection and native widget

GET `/admin/bank-transfers?limit=20&offset=0` returns `{bank_transfers,count,limit,offset}`. Default limit is20, maximum100; offset is a nonnegative safe integer. Optional `status=pending|approved|rejected` and exact `order_id` filters are applied to committed submissions before the native count and page query. Ordering is creation date descending, then ID descending. Unknown query parameters and invalid bounds are refused. Each page projects only its orders. Existing merchant authentication and unscoped Order read permission remain required.

The Admin collection uses native pagination controls. It reloads the current page after review/receipt and returns to the last existing page when a refresh finds that page empty. List pagination never records funds or changes proof state.

## Merchant/native widget

GET `/admin/bank-transfers/orders/:order_id`; `/proof/:proof_id/download`; POST `/review` `{action:"approve"|"reject",reason?}`; POST `/receipts` `{amount:string|number,reference,idempotency_key}`.

Receipt records ONLY actually received funds via native payment collection + capture and per-order idempotency key. Identical replay returns existing receipt; changed amount/reference rejects; partial receipts supported. Proof approval does not capture. Historical merchant receipt remains allowed when provider disabled. No schedules/terms.

Native widget zone `order.details.after` uses same native admin API on any Order, including attributed Company Order. React component `OrderBankTransfer({orderId:string})` also exported from `src/admin/widgets/order-bank-transfer.tsx` for build-time optional host UI integration; it must not be imported by backend. Bank state null hides widget. Historical Bank state keeps it visible when disabled.

## Company-only merchant tracking

The optional `context=company` query on `GET /admin/bank-transfers` restricts the
merchant table to Company Orders. The host `bankTransferAccess` adapter must
implement `merchantSubmissionFilter(): Record<string, unknown>`, returning a
trusted native ORM predicate based on persisted Company attribution and confirmed
Orders. It is combined with review filters before the native count and page.
Missing adapter support refuses this context; editable Order metadata is never
used as Company authority. The generated Manta application supplies Core's
predicate. The standalone list without `context` keeps its generic B2C/B2B
behavior and native merchant policies. The Admin URL is
`/app/bank-transfers?context=company` for this view.

The tracking table shows review of evidence separately from actual native funds:
expected, received and remaining. Approval of a proof never makes its funds
column show received. The existing detail review and receipt actions remain the
same financial operations.

The read-only `totals` projection also exposes `captured` and `refunded` native
facts. Existing `paid` remains net received (captures minus refunds, floored at
zero); `remaining` keeps its existing calculation. These additive fields do not
change receipt creation, release policies or fulfillment authorization. The
tracking table distinguishes full/partial refunds from awaiting funds and keeps
native Order cancellation separate from evidence review and received amounts.

The Admin tracking collection uses the public Medusa UI DataTable, with native
pagination and a Toolbar/FilterBar. **Add filter → Review status** opens the
native radio editor; clearing the filter restores the unfiltered server list.
Changing a page or filter clears the selected detail. No local page-only filter
or additional payment endpoint is introduced.
