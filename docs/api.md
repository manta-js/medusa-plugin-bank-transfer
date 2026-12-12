# API

## Storefront API shared by B2C/B2B

All Store Bank endpoints require authenticated customer session/bearer and standard publishable key. B2B uses SAME paths; Company authorization comes from adapter, never a browser-only Company ID.

- GET `/store/bank-transfer-settings`: `{bank_transfer_settings,bank_transfer_capability:{registered,enabled,configured,available,provider_ids}}`. Native GET `/store/payment-providers?region_id=...` filters Bank by real current native provider/settings/region state. Checkout selects Bank only if returned for cart region.
- POST `/store/bank-transfers/carts/:cart_id/payment-session`, body `{provider_id:"pp_bank-transfer_bank"}`: returns `{session,cart}`; validates cart ownership/current Company access, real native provider enablement and region link, and signs server receiving instructions.
- Native POST `/store/payment-collections/:id/payment-sessions` is also protected for bank IDs; bank context is generated server-side from current cart. Other payment providers retain native behavior.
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
