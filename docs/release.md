# Release candidate1.0.2

Standalone `@mantajs/bank-transfer`, based on the existing bank transfer provider source with a clean repository history. Native Order widget, current provider/Region/settings gating, protected native session creation, dedicated signing secret, optional current Company access adapter and durable structural checkout lifecycle. Evidence remains distinct from native receipt of funds. No CPO or payment terms dependency.

Not yet published or accepted for production. Source checks are local development evidence; runtime/browser/upgrade/archive/security and public documentation gates remain required. Do not treat this note as npm availability.


Candidate1.0.2 adds pre-PSP Bank receipts for the optional Core 1.1.0-alpha.3 verified server selection. It persists the original tuple/generation, binds the actual Order/session at completion, and refuses the dedicated Bank session path for Company carts. It preserves the1.0.1 bounded native `limit`/`offset`/`count` pagination and filtered totals to the merchant collection, with Medusa pagination controls. Receipt/proof contracts are unchanged. See [API](api.md) and [changelog](../CHANGELOG.md). The exact runtime source is recorded in [release-manifest.json](release-manifest.json); the manifest's documentation hashes do not qualify a rebuilt archive or a composed application.
