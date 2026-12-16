import { bankLabel } from "../../i18n";
import { defineRouteConfig } from "@medusajs/admin-sdk";
import { CreditCard } from "@medusajs/icons";
import { BankTransfers } from "../../components/bank-transfers";
export default function GenericBankTransfers() { return <BankTransfers/>; }
export const config = defineRouteConfig({ label: "Bank transfers", translationNs: "manta-bank-transfer", icon: CreditCard });

export const handle = { breadcrumb: () => bankLabel("Bank transfers"), seo: () => ({ title: bankLabel("Bank transfers") }) };
