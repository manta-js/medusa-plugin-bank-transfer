import type { MedusaContainer } from "@medusajs/framework/types";
import { ContainerRegistrationKeys, MedusaError } from "@medusajs/framework/utils";
import { isBankProvider } from "./bank-transfer";
import { assertBankAvailable } from "./capabilities";
/** Optional server contract, structurally compatible with Core. Never a browser authority. */
export type BankPaymentSelection = Readonly<{ provider_id: string; payment_collection_id: string }>;
const invalid = (message: string): never => { throw new MedusaError(MedusaError.Types.INVALID_DATA, message); };
export async function assertBankPaymentSelection(scope: MedusaContainer, cart: any, selection: BankPaymentSelection): Promise<boolean> {
  if (!selection || typeof selection.provider_id !== "string" || !selection.provider_id || typeof selection.payment_collection_id !== "string" || !selection.payment_collection_id) invalid("Invalid server payment selection");
  if (!isBankProvider(selection.provider_id)) return false;
  if (cart.completed_at) invalid("Completed Cart cannot prepare a new Bank authorization");
  if (!cart.region_id || cart.payment_collection?.id !== selection.payment_collection_id) invalid("Bank payment collection does not belong to this Cart");
  const { data } = await scope.resolve<any>(ContainerRegistrationKeys.QUERY).graph({ entity: "payment_collection", fields: ["id", "cart.id", "cart.region_id"], filters: { id: selection.payment_collection_id } });
  if (data[0]?.id !== selection.payment_collection_id || data[0]?.cart?.id !== cart.id || data[0]?.cart?.region_id !== cart.region_id) invalid("Bank payment collection does not belong to this Cart and Region");
  await assertBankAvailable(scope, cart.region_id, selection.provider_id);
  return true;
}
