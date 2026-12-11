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
prepareCheckout(input: {cart_id:string|null;customer_id:string|null;idempotency_key:string},ctx:{container:MedusaContainer}):Promise<{request_key:string;cart_id:string;generation:number}|void>
completeCheckout(input:{receipt:unknown;order_id:string;idempotency_key:string},ctx):Promise<void>
compensateCheckout(input:{receipt:unknown;idempotency_key:string},ctx):Promise<void>
```

Core supplies richer B2BPurchaseInput/credit_lines fields structurally; Bank only consumes the fields shown. No native hooks are installed on import. Native B2C remains standalone. Core executes these callbacks under its existing cart locks and uses its single native validate/orderCreated hook.

prepare persists private durable BankTransferCheckout row keyed `bank-transfer:<Core idempotency_key>` with previous intent snapshot; duplicate prepare returns same receipt without overwriting original state. complete binds intent/proof to native attributed Order, replay is idempotent. compensate removes only that attempt's binding and restores its previous intent; repeated compensation is inert. A failed prepare unwinds its own writes because Core has not yet received its receipt. A rolled-back stable key can be retried with a new persisted generation; old compensation tokens cannot undo the new generation. No payment terms, and no effect when no Bank session exists. Migration20261211161500BankCheckout is additive and its down preserves historical records.
