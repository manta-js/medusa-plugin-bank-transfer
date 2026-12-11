import {
  ContainerRegistrationKeys,
  MedusaError,
} from "@medusajs/framework/utils";
import {
  getBankCapabilities,
  assertBankAvailable,
  assertCompanyBankLifecycle,
} from "./capabilities";
import { bankProviderData } from "./provider-data";
import { getPersonalResource, isBankProvider } from "./bank-transfer";

export async function filterNativeBankProviders(req: any, res: any, next: any) {
  const capability = await getBankCapabilities(
    req.scope,
    typeof req.query.region_id === "string" ? req.query.region_id : undefined,
  );
  const json = res.json.bind(res);
  res.json = (value: any) =>
    json({
      ...value,
      payment_providers: value.payment_providers?.filter(
        (p: any) =>
          !isBankProvider(p.id) ||
          (capability.available && capability.provider_ids.includes(p.id)),
      ),
    });
  return next();
}

/** Protect direct native payment session creation, not only the convenience API. */
export async function authorizeNativeBankSession(
  req: any,
  _res: any,
  next: any,
) {
  const providerId = req.body?.provider_id;
  if (typeof providerId !== "string" || !isBankProvider(providerId))
    return next();
  if (!req.auth_context?.actor_id)
    throw new MedusaError(
      MedusaError.Types.UNAUTHORIZED,
      "Sign in before bank transfer checkout",
    );
  const { data } = await req.scope
    .resolve(ContainerRegistrationKeys.QUERY)
    .graph({
      entity: "cart_payment_collection",
      fields: ["cart_id"],
      filters: { payment_collection_id: req.params.id },
    });
  if (!data[0]?.cart_id)
    throw new MedusaError(MedusaError.Types.NOT_FOUND, "Bank cart not found");
  const cart = await getPersonalResource(
    req.scope,
    "cart",
    data[0].cart_id,
    req.auth_context.actor_id,
  );
  assertCompanyBankLifecycle(req.scope, cart);
  if (cart.completed_at)
    throw new MedusaError(
      MedusaError.Types.NOT_ALLOWED,
      "Cart is already completed",
    );
  await assertBankAvailable(req.scope, cart.region_id, providerId);
  const trusted = await bankProviderData(req.scope, {
    resource_id: cart.id,
    amount: cart.total,
    currency_code: cart.currency_code,
  });
  req.body = { ...req.body, data: { ...req.body?.data, ...trusted } };
  if (req.validatedBody)
    req.validatedBody = { ...req.validatedBody, data: req.body.data };
  return next();
}
