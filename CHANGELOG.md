# Changelog

## Unreleased — native collection-linked Bank payments

- Authorize Bank payments natively at checkout; record received funds through partial captures on the selected existing collection. Preserve historical manual-provider receipts.
- Separate proof review from financial state; support explicit capture reconciliation and prevent collection above the Order gross-capture balance, including split and legacy receipts.
- Use native Admin session/JWT transport for lists, details and private files. Fix row selection, replace the empty selection panel with a native detail drawer, and expose a reusable compact Payments panel.
- Add capture identity and baseline through a non-destructive additive migration. This local candidate does not announce npm publication.

## 1.0.2 — candidate

- Prepare durable Bank receipts before native payment sessions when Core supplies its verified server selection; preserve native B2C/older-host active-session behavior.
- Bind the original receipt to its actual native Cart, Order, collection and Bank session; persist the nullable tuple through migration and preserve replay/compensation generations.
- Refuse Company carts on the dedicated Bank session API, including persisted Company attribution with removed metadata; use the Core Company pre-PSP gateway.
- Preserve1.0.1 merchant pagination and historical receipt settlement. Local candidate only; no npm publication or complete composed acceptance is claimed.

## 1.0.1 — candidate

- Paginate merchant transfer records with native limit, offset and count, preserving filtered totals and correcting empty pages after updates.

## 1.0.0

Initial independent bank-transfer provider, private payment evidence and merchant receipt tracking.
