import type { MedusaContainer } from "@medusajs/framework/types";
import { BigNumber, MedusaError } from "@medusajs/framework/utils";
import { assertBankAvailable } from "./capabilities";
import { getBankSettings } from "./bank-transfer";
import { signBankContext } from "./signed-context";
export { signBankContext } from "./signed-context";
export async function bankProviderData(
  scope: MedusaContainer,
  input: {
    resource_id: string;
    amount: number | string;
    currency_code: string;
    settings?: import("./bank-transfer").BankSettings;
  },
  _buyerData?: Record<string, unknown>,
) {
  await assertBankAvailable(scope);
  const settings = input.settings ?? (await getBankSettings(scope));
  if (!settings.enabled)
    throw new MedusaError(
      MedusaError.Types.NOT_ALLOWED,
      "Bank transfer is disabled",
    );
  const secret = process.env.BANK_TRANSFER_CONTEXT_SECRET ?? "";
  const signed = signBankContext(
    {
      resource_id: input.resource_id,
      amount: new BigNumber(input.amount).bigNumber!.toFixed(),
      currency_code: input.currency_code.toLowerCase(),
      instructions: settings.instructions,
    },
    secret,
  );
  return { bank_context: signed };
}
