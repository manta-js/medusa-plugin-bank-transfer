import { container as applicationContainer } from "@medusajs/framework";
import type { MedusaContainer } from "@medusajs/framework/types";
import { installBankCaptureGuard } from "../../lib/capture-guard";
/** Native plugin workflow discovery runs after modules in Medusa 2.23.1.
 * Generic plugin src/loaders is not a V2 extension point. */
export function bootstrapBankCaptureGuard(container:MedusaContainer=applicationContainer):void {
  installBankCaptureGuard(container);
}
if(applicationContainer.hasRegistration("bank_transfer"))bootstrapBankCaptureGuard();
