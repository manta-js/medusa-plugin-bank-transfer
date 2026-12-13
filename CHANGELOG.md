# Changelog

## 1.0.2 — candidate

- Prepare durable Bank receipts before native payment sessions when Core supplies its verified server selection; preserve native B2C/older-host active-session behavior.
- Bind the original receipt to its actual native Cart, Order, collection and Bank session; persist the nullable tuple through migration and preserve replay/compensation generations.
- Refuse Company carts on the dedicated Bank session API, including persisted Company attribution with removed metadata; use the Core Company pre-PSP gateway.
- Preserve1.0.1 merchant pagination and historical receipt settlement. Local candidate only; no npm publication or complete composed acceptance is claimed.

## 1.0.1 — candidate

- Paginate merchant transfer records with native limit, offset and count, preserving filtered totals and correcting empty pages after updates.

## 1.0.0

Initial independent bank-transfer provider, private payment evidence and merchant receipt tracking.
