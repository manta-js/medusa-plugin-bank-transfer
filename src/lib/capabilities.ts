import type { MedusaContainer } from "@medusajs/framework/types";
import {
  Modules,
  ContainerRegistrationKeys,
  MedusaError,
} from "@medusajs/framework/utils";
import { getBankSettings, isBankProvider } from "./bank-transfer";

/** Loaded npm source is not proof that Medusa registered/enabled the provider. */
export async function getBankCapabilities(
  scope: MedusaContainer,
  regionId?: string,
) {
  const settings = await getBankSettings(scope);
  const providers = await scope
    .resolve(Modules.PAYMENT)
    .listPaymentProviders({}, { take: null });
  const registered = providers.filter((p) => isBankProvider(p.id));
  let active = registered.filter((p) => p.is_enabled);
  if (regionId) {
    const { data } = await scope
      .resolve<any>(ContainerRegistrationKeys.QUERY)
      .graph({
        entity: "region",
        fields: ["id", "payment_providers.id"],
        filters: { id: regionId },
      });
    const ids = new Set(
      (data[0]?.payment_providers ?? []).map((p: any) => p.id),
    );
    active = active.filter((p) => ids.has(p.id));
  }
  return {
    registered: registered.length > 0,
    enabled: settings.enabled,
    configured: !!settings.instructions.trim(),
    available:
      settings.enabled && !!settings.instructions.trim() && active.length > 0,
    provider_ids: active.map((p) => p.id),
  };
}
export async function assertBankAvailable(
  scope: MedusaContainer,
  regionId?: string,
  providerId?: string,
) {
  const capability = await getBankCapabilities(scope, regionId);
  if (
    !capability.available ||
    (providerId && !capability.provider_ids.includes(providerId))
  )
    throw new MedusaError(
      MedusaError.Types.NOT_ALLOWED,
      "Bank transfer is unavailable: enable and configure the provider for this region",
    );
  return capability;
}

/** Optional host runtime lookup only; no import/peer on a Company plugin. */
export function assertCompanyBankLifecycle(scope: MedusaContainer, cart: any) {
  if (!cart.metadata?.b2b_context) return;
  const host = scope.hasRegistration?.("b2b_core")
    ? scope.resolve<any>("b2b_core")
    : null;
  const extension = host?.extensions
    ?.list?.()
    .find((e: any) => e.id === "bank-transfer");
  if (
    !extension?.prepareCheckout ||
    !extension?.completeCheckout ||
    !extension?.compensateCheckout
  )
    throw new MedusaError(
      MedusaError.Types.NOT_ALLOWED,
      "Company Bank checkout requires the registered bank-transfer lifecycle extension",
    );
}
