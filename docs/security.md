# Security

Store APIs authenticate a Customer and scope both resource and proof IDs. Personal resources require native customer ownership. An optional host adapter revalidates persisted Company attribution and current Buyer access on every read, upload, download and session operation; editable metadata or a browser Company ID never grants access. Native Admin routes require authenticated user/session/bearer/API key under the host's native administrative policy.

Files remain in private plugin persistence, never an externally public URL. API projections expose metadata only, not base64 content. Downloads are authenticated attachments with private/no-store caching and nosniff. Uploads accept canonical base64 up to5MiB and identify PDF/PNG/JPEG from leading bytes. Filename path/control characters are refused. File signatures constrain type; they do not prove document authenticity or perform antivirus scanning.

Server instructions are signed with a dedicated `BANK_TRANSFER_CONTEXT_SECRET` (minimum32characters), separate from JWT. Provider options may specify context_secret only with the same shared value. Native direct session APIs are also gated by current provider/Region/settings and regenerate signed data from the actual cart. Customer-supplied receiving instructions and status cannot authorize a capture.

Submitted proof and merchant proof approval never capture funds. Only the authenticated merchant receipt API records money actually received. Native provider capture/refund methods refuse to claim an external bank operation. Receipt keys reject payload reuse with different amount/reference. Native funds determine remaining balance. Fulfillment routes, including trailing slashes and B2B prefixes, refuse unconfirmed/unfunded bank orders.

Disabling new use preserves historical reading and merchant reconciliation. Rollback must preserve financial/proof records; never reset a human installation to run tests.
