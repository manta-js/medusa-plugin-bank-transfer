# Bank Transfer 1.1.0-alpha.3 — launch candidate

Unpublished candidate. Final archive, dependency graph, native/browser acceptance and npm availability are pending final reseal. Historical receipts do not qualify these bytes.

Independent offline payment provider, private proof and merchant receipt tracking. Uploading or approving proof is not receipt of funds. Availability also requires active native provider and Region link.

Register plugin, Bank module and payment provider; use native provider pp_bank-transfer_bank. Company integration additionally registers bankTransferExtension and the application access adapter. Configure real merchant instructions; none are seeded. With Core1.2, Company checkout prepares the Bank receipt before payment-session creation and reuses that initial receipt to bind the native Order/session. Use the Core Company payment-session endpoint; the dedicated Bank session endpoint supports personal carts only. Historical receipts and merchant pagination from1.0.1 remain supported.

Use Medusa2.23.1, Node24.14.1 and npm11.21.3. On an existing host, merge the three dependency policies below into the installation-root package.json, preserve other deliberate policies, regenerate the lock with strict peers and run production and full audits separately. Leaf package overrides do not affect the host. A zero production audit only describes its exact lock and audit date, not future advisories or the development graph.

```json
{
  "overrides": {
    "@medusajs/cloud": {
      "dompurify": "3.5.0"
    },
    "@rushstack/node-core-library": {
      "ajv": "8.20.0"
    },
    "glob@14.0.2": "14.0.6"
  }
}
```

After registry confirmation only, use the matching npm version. No website tarball installation is offered.

`npm install --strict-peer-deps @mantajs/bank-transfer@1.1.0-alpha.3`

[Installation](../../installation.md) · [API](../../api.md) · [Security](../../security.md) · [Compatibility](../../compatibility.md)
