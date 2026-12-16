import { bankLabel } from "../../../i18n";
import { defineRouteConfig } from "@medusajs/admin-sdk";
export { default } from "../../bank-transfer-settings/page";
export const config = defineRouteConfig({ label: "Bank transfer", translationNs: "manta-bank-transfer" });

export const handle = { breadcrumb: () => bankLabel("Bank transfer"), seo: () => ({ title: bankLabel("Bank transfer") }) };
