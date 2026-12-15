import type { LoaderOptions } from "@medusajs/framework/types";
import { installBankCaptureGuard } from "../lib/capture-guard";
export default async function bankCaptureGuard({container}:LoaderOptions) {
  installBankCaptureGuard(container);
}
