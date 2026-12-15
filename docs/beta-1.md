# Bank transfer — 1.1.0-beta.1

Coordinated offline candidate for Medusa **2.23.1**. Technical package: `@mantajs/bank-transfer@1.1.0-beta.1`. This page describes source behavior, not a public npm release or a completed application qualification.

## Main features

Native payment provider plus bank instructions, proof submission, merchant review and native financial confirmation. Proof review and captured/refunded funds are separate facts. Admin uses a native DataTable with Review status filtering; canceled Order status remains separate from proof and money.

## Upgrade and limits

B2B Payments child uses /b2b/bank-transfers and the route-owned /admin/b2b/bank-transfers API. Normal /bank-transfers and /admin/bank-transfers expose only non-B2B tracking. Legacy context query parameters are refused. Server Company scope is applied before count and pagination through the host adapter, failing closed if unavailable. The generated application registers its read-only Admin access bridge independently from Store commerce policy. Generic standalone listing remains available without Core or Company tables. With Core, both segments require the current merchantScope bridge. Approval of proof alone never means funds were captured.

Back up persisted data before native migrations. Qualify fresh installation and upgrade/replay on disposable Factory data with the exact archives, frontend commit, backend build and seed recorded. Do not treat a metadata rewrite, source test, component fixture or old receipt as full application acceptance.

## Documentation and agent access

The package includes offline Markdown. The developer connection uses both Manta documentation MCP (`https://mantajs.com/docs/mcp`) and native Medusa documentation MCP (`https://docs.medusajs.com/mcp`). These are documentation services, not an operational B2B control API. Public site deployment and npm publication are separate release steps.
