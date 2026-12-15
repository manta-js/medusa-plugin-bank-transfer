> Unpublished candidate. Public npm availability and final archive/native/browser qualification are pending. Manual install commands below apply only after registry confirmation; authorized local archive recipes are qualification-only.

# Installation

Candidate `@mantajs/bank-transfer@1.1.0-alpha.3` is a local candidate with unverified public registry availability. Install its qualified archive in an existing Medusa2.23.1 consumer; registry installation is documented only after an actual release. No Core package is required.

```sh
npm install --strict-peer-deps @mantajs/bank-transfer@1.1.0-alpha.3
```

Keep the host database, HTTP secrets and CORS configuration. Configure a dedicated environment secret `BANK_TRANSFER_CONTEXT_SECRET` of at least32characters; API signer and provider read the SAME value. This is separate from the JWT secret. `BANK_TRANSFER_INSTRUCTIONS` contains the merchant's real receiving instructions; no fictitious account is seeded.

```ts
plugins: [{ resolve: "@mantajs/bank-transfer", options: {} }],
modules: [
  { resolve: "@mantajs/bank-transfer/modules/bank-transfer" },
  {
    resolve: "@medusajs/medusa/payment",
    options: { providers: [{
      resolve: "@mantajs/bank-transfer/providers/bank-transfer",
      id: "bank",
      options: { instructions: process.env.BANK_TRANSFER_INSTRUCTIONS },
    }] },
  },
],
```

Merge these entries into the host configuration and preserve its other providers. Run `npx medusa db:migrate`, then build/start the host using its normal commands. Enable/link native `pp_bank-transfer_bank` in every intended Region. In native Settings → Bank transfer, enter the receiving instructions and choose whether proof is required before confirmation. The Settings route is registered once; the Order widget is injected in `order.details.after`.

A loaded package alone is unavailable at checkout. Native provider enablement, Region link, plugin `enabled` and nonblank configured instructions must all permit use. Default instructions are empty. GET `/store/payment-providers?region_id=...` filters unavailable Bank providers. Customer authentication is required for Bank checkout/evidence; guest Bank checkout is not supported in this candidate.

For optional Company integration, register the host's `bankTransferAccess` adapter and `bankTransferExtension` in Core's extension options as described in [extensions](extensions.md). Native B2C needs neither. Complete the synthetic consumer scenarios in [use cases](use-cases.md) before release.
