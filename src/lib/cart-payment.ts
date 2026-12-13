import type { MedusaContainer } from "@medusajs/framework/types";
import { MedusaError } from "@medusajs/framework/utils";
import {
  createPaymentCollectionForCartWorkflow,
  refreshPaymentCollectionForCartWorkflow,
  createPaymentSessionsWorkflow,
} from "@medusajs/medusa/core-flows";
import { nativeCart, isBankProvider, type BankSettings } from "./bank-transfer";
import {
  assertCompanyBankLifecycle,
  assertBankAvailable,
} from "./capabilities";
import { assertBankResourceAccess } from "./access";
import { bankProviderData } from "./provider-data";
export async function createBankCartPaymentSession(
  scope: MedusaContainer,
  input: {
    cart_id: string;
    customer_id: string;
    settings?: BankSettings;
    provider_id?: string;
  },
) {
  let cart = await nativeCart(scope, input.cart_id);
  await assertBankResourceAccess(scope, "cart", cart, input.customer_id);
  // This convenience endpoint cannot acquire Core's pre-PSP authorization.
  // Persisted attribution is authoritative even when editable metadata is absent.
  if (scope.hasRegistration?.("b2b_core")) {
    const host = scope.resolve<any>("b2b_core");
    if (typeof host.listCartContexts !== "function")
      throw new MedusaError(MedusaError.Types.NOT_ALLOWED, "Company payment attribution cannot be verified; use the Core Company payment endpoint");
    const bindings = await host.listCartContexts({ cart_id: cart.id }, { take: 1 });
    if (bindings.length)
      throw new MedusaError(MedusaError.Types.NOT_ALLOWED, "Company bank payment requires the Core Company payment endpoint");
  }
  if (cart.metadata?.b2b_context)
    throw new MedusaError(MedusaError.Types.NOT_ALLOWED, "Company bank payment requires the Core Company payment endpoint");
  assertCompanyBankLifecycle(scope, cart);
  if (cart.completed_at)
    throw new MedusaError(
      MedusaError.Types.NOT_ALLOWED,
      "Cart is already completed",
    );
  const providerId = input.provider_id ?? "pp_bank-transfer_bank";
  await assertBankAvailable(scope, cart.region_id, providerId);
  if (!isBankProvider(providerId))
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      "A bank transfer provider is required",
    );
  if (!cart.payment_collection)
    await createPaymentCollectionForCartWorkflow(scope).run({
      input: { cart_id: cart.id },
    });
  else
    await refreshPaymentCollectionForCartWorkflow(scope).run({
      input: { cart_id: cart.id },
    });
  cart = await nativeCart(scope, cart.id);
  const data = await bankProviderData(scope, {
    resource_id: cart.id,
    amount: cart.total,
    currency_code: cart.currency_code,
    settings: input.settings,
  });
  const { result } = await createPaymentSessionsWorkflow(scope).run({
    input: {
      payment_collection_id: cart.payment_collection.id,
      provider_id: providerId,
      customer_id: input.customer_id,
      data,
    },
  });
  return { session: result, cart: await nativeCart(scope, cart.id) };
}
