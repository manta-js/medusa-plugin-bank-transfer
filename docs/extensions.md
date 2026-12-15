# Optional Company integration

## Optional Manta access

Container registration `bankTransferAccess`; type exported from `@mantajs/bank-transfer/lib/access`:

```ts
interface BankTransferAccess {
  assertResourceAccess(input: {
    customer_id: string;
    resource_type: "cart" | "order";
    resource_id: string;
    company_id?: string;
  }): Promise<void>;
}
```

Called on EVERY Store read/upload/download/session, including resource with absent metadata. Must resolve persisted Company attribution and current Buyer access each time; company_id is a hint, never permission. For personal resource without persisted Company attribution, validate native customer ownership. Throw on revocation/foreign ID. Omitted customer on domain helpers denotes authenticated merchant path only. Without adapter Company metadata is refused, personal owner is supported.

## Optional Manta checkout lifecycle (no second completion workflow)

Import `bankTransferExtension` from `@mantajs/bank-transfer/lib/extension` and add it to Core.options.extensions. Structural object, no Core imports, id `bank-transfer`, order100. Conforms exactly to the host checkout lifecycle contract:

```ts
prepareCheckout(input: {cart_id:string|null;customer_id:string|null;idempotency_key:string;payment_selection?:Readonly<{provider_id:string;payment_collection_id:string}>},ctx:{container:MedusaContainer}):Promise<{request_key:string;cart_id:string;generation:number}|void>
completeCheckout(input:{receipt:unknown;order_id:string;idempotency_key:string},ctx):Promise<void>
compensateCheckout(input:{receipt:unknown;idempotency_key:string},ctx):Promise<void>
```

Core supplies richer B2BPurchaseInput/credit_lines fields structurally; Bank only consumes the fields shown. Core 1.1.0-alpha.3 supplies payment_selection as a verified server tuple before provider.createSession. Bank checks the Cart’s actual native collection/Region and active configured Bank provider, revalidates resource access and prepares its durable intent before any payment session exists. Non-Bank selections have no Bank receipt. A foreign collection, disabled provider, revoked access, stale proof or completed Cart is refused before a usable receipt. The optional tuple is never accepted from a Store Bank request body. No native hooks are installed on import. Native B2C remains standalone. Core executes these callbacks under its native Cart locks, persists the initial receipts and reuses them at completion; it does not prepare all extensions again after the PSP.

prepare persists private durable BankTransferCheckout row keyed `bank-transfer:<Core idempotency_key>` with previous intent snapshot; duplicate prepare returns same receipt without overwriting original state. complete binds intent/proof to native attributed Order, replay is idempotent. compensate removes only that attempt's binding and restores its previous intent; repeated compensation is inert. A failed prepare unwinds its own writes because Core has not yet received its receipt. A rolled-back stable key can be retried with a new persisted generation; old compensation tokens cannot undo the new generation. No payment terms. Without payment_selection, native B2C and older hosts keep their active-Bank-session behavior; no session means no receipt. With a Bank selection the receipt exists pre-PSP, and its generation/Cart/tuple remain durable in BankTransferCheckout. Completion requires one matching active native session and the actual Cart→Order/payment-collection link; it attaches the native session reference to the original intent. Historical receipt/settlement reading remains available when new Bank use is disabled. Migration20261211161500BankCheckout is additive and its down preserves historical records.

Migration20261213033000BankSelection adds nullable payment_selection to the existing checkout table. Historical rows keep null and their previous lifecycle. The rollback preserves authorization evidence. The dedicated Bank payment-session API remains B2C only: Company carts, including persisted attribution with removed metadata, must use POST /store/b2b/companies/:company_id/carts/:cart_id/payment-sessions so Core authorizes every extension before the PSP. No Core import or mandatory peer is introduced.


## Merchant tracking scope bridge

The optional `bankTransferAccess` contract separates storefront ownership from
merchant commerce segmentation. Keep the existing `assertResourceAccess` Store
method, and provide both methods of `merchantScope` for a composed installation:

```ts
merchantScope: {
  submissionFilter(segment: "personal" | "company"): Record<string, unknown>,
  assertOrderScope(input: {
    order_id: string
    segment: "personal" | "company"
  }): Promise<void>
}
```

The filter must be a nonempty native ORM predicate based on current durable
attribution. Bank applies it before database count/pagination, intersecting the
requested order/status filters. The assertion must return 404 for an order
outside the selected segment, before detail, evidence or financial operations.
The server route chooses the segment; browser parameters never grant a scope.
Core's application bridge uses `bankSubmissionScopeFilter(scope, segment)` and
`assertBankOrderScope(scope, orderId, segment)` from its optional commerce layer.
An incomplete or legacy-only bridge fails closed when Core is present. No Core
package or table is required by a genuinely standalone Bank installation.
