# Synthetic consumer scenarios

1. Native Medusa without any Core/CPO/Documents package: install/migrate, enable the provider in a synthetic Region, configure instructions, select Bank, upload private proof, complete one Order. Native captures remain0.
2. Receive40 then60 of an Order100 with two distinct receipt keys. Replay each key after a lost response: same native captures and exact remaining balance. Reject same key with changed amount/reference, overpayment, canceled and draft Orders.
3. Fail after native receipt authorization before capture, then retry. Exactly one corresponding native capture, receipt recorded, no duplicate Order/collection. Keep both captures linked to the selected native Bank collection and payment; do not create another collection for the second receipt.
4. Disable native provider, Region link or plugin flag: new selection/session/upload/completion refused. Existing owner/merchant may read/download history; merchant may still reconcile actual funds.
5. Two customers and two Companies: foreign resource ID, foreign proof ID, removed metadata and revoked Buyer all refuse unauthorized reads/uploads/downloads. Browser-only Company IDs never grant permission.
6. Optional Company extension without CPO: duplicate prepare returns same durable receipt; complete binds native attributed Order; repeated compensation restores prior cart evidence without erasing a preexisting attempt.
7. Reject invalid base64, spoofed type, path filename and files larger than5MiB; accept the exact5MiB boundary. Changed cart invalidates stale proof. Upload/approve evidence does not capture.

Run the real applicable API/browser scenarios on disposable Factory data with exact package/archive/host/seed tuples. Source-level tests alone do not accept these runtime scenarios.
